// Install pdf-lib and @pdf-lib/fontkit in the test project before running.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { PDFArray, PDFDocument, PDFName, PDFString } from "pdf-lib";
import fontkit from "@pdf-lib/fontkit";
import { readPPP } from "portable-patient-pdf";
import { writeRedactedPPP } from "../dist/redacted-writer.js";

const [factory, profile, fontFile] = process.argv.slice(2);
if (!fontFile) throw new Error("Usage: node redacted-release-smoke.mjs <qpdf.mjs> <sRGB.icc> <NotoSans-Regular.ttf>");
const { default: makeQPDF } = await import(pathToFileURL(resolve(factory)));
const qpdf = await makeQPDF();
const iccProfile = new Uint8Array(await readFile(profile));
const fontBytes = new Uint8Array(await readFile(fontFile));
const groups = ["health-story", "labs", "vitals", "conditions", "medications", "allergies",
    "immunizations", "procedures", "care-team", "source-documents", "document-list", "visits", "actions"]
    .map(id => ({ id, state: id === "source-documents" ? "printed" : "omitted" }));
const encode = new TextEncoder();
const patient = "urn:uuid:00000000-0000-0000-0000-000000000001";
const source = "urn:uuid:00000000-0000-0000-0000-000000000002";
const fhir = encode.encode(JSON.stringify({
    resourceType: "Bundle", type: "document", entry: [
        { fullUrl: "urn:uuid:00000000-0000-0000-0000-000000000003", resource: {
            resourceType: "Composition", title: "Leona Valecrest summary", subject: { reference: patient },
        } },
        { fullUrl: patient, resource: { resourceType: "Patient", name: [{ given: ["Leona"], family: "Valecrest" }] } },
        { fullUrl: source, resource: { resourceType: "DocumentReference",
            content: [{ attachment: { title: "original-leona.pdf", hash: "fixture-original-digest" } }] } },
    ],
}));
const base = {
    fhir, iccProfile, title: "Leona Valecrest summary", generatedAt: "2026-12-11T12:00:00Z",
    generator: { app: "PPP release smoke", platform: "node", appVersion: "0.1.0", rendererVersion: "0.1.0" },
    audience: { id: "clinician", displayName: "Clinician", description: "Synthetic health summary" },
    composition: { label: "this-share", groups },
    sources: [{ resource: source, pageCount: 1, filename: "original-leona.pdf", digests: ["fixture-original-digest"], carriage: "not-shown" }],
    provenance: [{ resource: patient, sourceDocumentIndex: 0, pageNumber: 1 }],
    aliases: { Leona: "Arden", Valecrest: "Fox", "original-leona.pdf": "Withheld source", "fixture-original-digest": "Withheld digest" },
    async render({ title, notice, sources }) {
        const pdf = await PDFDocument.create({ updateMetadata: false });
        pdf.registerFontkit(fontkit);
        const font = await pdf.embedFont(fontBytes);
        const page = pdf.addPage();
        for (const [index, line] of [title, notice, "About this document", "The FHIR record and manifest accompany these pages.",
            sources[0].label, "Pages unavailable for safe source-text redaction."].entries()) {
            page.drawText(line, { x: 55, y: 730 - index * 18, font, size: 9 });
        }
        const baseURL = "https://portable-patient-pdf.github.io/";
        const annotations = PDFArray.withContext(pdf.context);
        const link = (text, url, x, y) => {
            const width = font.widthOfTextAtSize(text, 9);
            page.drawText(text, { x, y, size: 9, font });
            annotations.push(pdf.context.register(pdf.context.obj({
                Type: "Annot", Subtype: "Link", Rect: [x, y - 2, x + width, y + 10],
                F: 4, Border: [0, 0, 0], A: { S: "URI", URI: PDFString.of(url) },
            })));
            return x + width;
        };
        ["spec/1/", "about/", "read/"].forEach((path, i) => link(baseURL + path, baseURL + path, 55, 600 - i * 15));
        const opening = "This is a Portable Patient PDF. ";
        page.drawText(opening, { x: 55, y: 30, size: 9, font });
        const end = link("About the format", baseURL + "about/", 55 + font.widthOfTextAtSize(opening, 9), 30);
        page.drawText(" · ", { x: end, y: 30, size: 9, font });
        link("How to read this file", baseURL + "read/", end + font.widthOfTextAtSize(" · ", 9), 30);
        page.node.set(PDFName.of("Annots"), annotations);
        return { pages: await pdf.save(), sourceNotices: { [sources[0].resource]: { firstPage: 1, lastPage: 1 } } };
    },
};
const dir = await mkdtemp(join(tmpdir(), "ppp-redacted-release-"));
const file = join(dir, "candidate.pdf");
try {
    for (const style of ["blocked", "labeled", "aliased"]) {
        const result = await writeRedactedPPP({ ...base, style }, {
            qpdf,
            async validateOutput(bytes) {
                await writeFile(file, bytes);
                execFileSync("qpdf", ["--check", file]);
                assert.match(execFileSync("verapdf", ["--format", "text", "--flavour", "3b", file], { encoding: "utf8" }), /^PASS\b/m);
            },
        });
        const read = await readPPP(result, { qpdf });
        assert.equal(read.manifest.sourceDocuments[0].carriage, "not-shown");
        assert.equal(read.attachmentCount, 3);
        assert.equal(read.manifest.provenance[0].resource, read.bundle.entry[1].fullUrl);
        assert.equal(read.redactionDigest, "match");
        assert.equal(read.dataDigest, "match");
        assert.equal(read.redaction.style, style);
        console.log(`PASS — ${style} redaction passed PDF/A and final-byte audit`);
    }
} finally {
    await rm(dir, { recursive: true, force: true });
}
