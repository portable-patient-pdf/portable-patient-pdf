import assert from "node:assert/strict";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import { assemblePreparedPDF } from "../dist/assemble.js";
import { auditRedactedPDF } from "../dist/audit-pdf.js";
import { createTextRedactor } from "../dist/redact-text.js";
import { buildXMP } from "../dist/xmp.js";

const [factory, profile] = process.argv.slice(2);
if (!profile) throw new Error("Usage: node audit-smoke.mjs <qpdf.mjs> <sRGB.icc>");
const { default: make } = await import(pathToFileURL(resolve(factory)));
const qpdf = await make();
const iccProfile = new Uint8Array(await readFile(profile));
const encode = new TextEncoder();
const secret = "Synthetic Canarian";
const known = [secret];

function prepared(text, annotation) {
    const literal = text.replace(/[\\()]/g, "\\$&").replace(/[^\x20-\x7e]/g,
        value => "\\" + value.charCodeAt(0).toString(8).padStart(3, "0"));
    const stream = `BT /F1 12 Tf 72 720 Td (${literal}) Tj ET\n`;
    const objects = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
        "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
        `<< /Length ${stream.length} >>\nstream\n${stream}endstream`,
    ];
    if (annotation) {
        objects[2] = objects[2].replace(" /Contents", " /Annots [6 0 R] /Contents");
        objects.push(`<< /Type /Annot /Subtype /Link /Rect [72 700 200 720] /F 4 /Contents (${annotation}) /A << /S /URI /URI (https://portable-patient-pdf.github.io/about/) >> >>`);
    }
    let body = "%PDF-1.7\n";
    const offsets = objects.map((object, i) => {
        const offset = body.length;
        body += `${i + 1} 0 obj\n${object}\nendobj\n`;
        return String(offset).padStart(10, "0") + " 00000 n \n";
    });
    return encode.encode(body + `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.join("")}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${body.length}\n%%EOF\n`);
}

async function digest(bytes) {
    return Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
}
async function fixture(style, leak) {
    const safe = createTextRedactor(style, [{ text: secret, category: "patient_name", alias: "Taylor Gray" }])(secret);
    const metadata = {
        title: leak === "metadata" ? secret : "Synthetic audit fixture",
        creator: "PPP smoke", producer: "PPP smoke", level: "B",
        includesRedaction: true, generatedAt: "2026-12-11T12:00:00Z",
    };
    const json = value => encode.encode(JSON.stringify(value));
    const data = json({ resourceType: "Bundle", type: "document", title: leak === "data" ? secret : safe });
    const redaction = json({ version: "1", style });
    const manifest = json({
        schemaVersion: 1, audience: { description: leak === "manifest" ? secret : "Synthetic canary" },
        data: { sha256: await digest(data) }, redaction: { style, sha256: await digest(redaction) },
    });
    const entry = (name, bytes, relationship, contentType) => ({ name, bytes, relationship, contentType, description: name });
    return assemblePreparedPDF(qpdf, {
        ...metadata, xmp: buildXMP(metadata), pdfDate: "D:20261211120000Z", iccProfile,
        pages: prepared(leak === "page" ? secret : safe, leak === "annotation" ? secret : undefined),
        attachments: [
            entry("ppp-data.fhir.json", data, "Data", "application/fhir+json"),
            entry("ppp-manifest.json", manifest, "Supplement", "application/json"),
            entry("ppp-redaction.json", redaction, "Supplement", "application/json"),
        ],
    });
}

for (const style of ["blocked", "labeled", "aliased"]) {
    assert.deepEqual(await auditRedactedPDF(await fixture(style), known, qpdf), []);
}
for (const [surface, expected] of [
    ["page", ["pages"]], ["annotation", ["pages"]], ["metadata", ["info", "xmp"]], ["data", ["data"]], ["manifest", ["manifest"]],
]) {
    assert.deepEqual(await auditRedactedPDF(await fixture("blocked", surface), known, qpdf), expected);
}
console.log("PASS — final-byte audit accepts known-value replacements and catches page, metadata and JSON canaries");

const { writeRedactedPPP } = await import("portable-patient-pdf");
const groupIDs = ["health-story", "labs", "vitals", "conditions", "medications", "allergies",
    "immunizations", "procedures", "care-team", "source-documents", "document-list", "visits", "actions"];
const base = {
    fhir: encode.encode(JSON.stringify({
        resourceType: "Bundle", type: "document",
        entry: [
            { fullUrl: "urn:uuid:composition", resource: {
                resourceType: "Composition", title: "Synthetic Canarian health summary",
                subject: { reference: "urn:uuid:patient" },
            } },
            { fullUrl: "urn:uuid:patient", resource: {
                resourceType: "Patient", name: [{ given: ["Synthetic"], family: "Canarian" }],
            } },
        ],
    })),
    iccProfile, generatedAt: "2026-12-11T12:00:00Z", title: "Synthetic Canarian health summary",
    generator: { app: "PPP test", platform: "node", appVersion: "1", rendererVersion: "1" },
    audience: { id: "clinician", displayName: "Clinician", description: "Test" },
    composition: { label: "this-share", groups: groupIDs.map(id => ({ id, state: "omitted" })) },
    aliases: { Synthetic: "Alex", Canarian: "Gray" },
    async render({ title, notice }) { return prepared(notice + " " + title); },
};
let validated = 0;
const runtime = { qpdf, async validateOutput() { validated++; } };
const exportTimes = new Set();
for (const style of ["blocked", "labeled", "aliased"]) {
    const output = await writeRedactedPPP({ ...base, style }, runtime);
    const record = await (await import("../dist/index.js")).readPPP(output, { qpdf });
    assert.equal(record.redacted, true);
    assert.equal(record.manifest.redaction.style, style);
    assert.equal(record.redactionDigest, "match");
    assert.equal(record.redaction.timestamp, record.manifest.generatedAt);
    exportTimes.add(record.manifest.generatedAt);
}
assert.equal(exportTimes.size, 3);
assert.equal(validated, 3);
await assert.rejects(writeRedactedPPP({
    ...base, style: "blocked",
    async render() { return prepared("Synthetic Canarian"); },
}, runtime), /Redaction audit failed on: pages/);
assert.equal(validated, 3);
console.log("PASS — all three experimental redacted outputs pass the audit; a renderer leak blocks output");
