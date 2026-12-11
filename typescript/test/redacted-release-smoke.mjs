// Install pdf-lib and @pdf-lib/fontkit in the test project before running.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fixtureRenderer } from "./fixture-renderer.mjs";
import { readPPP } from "portable-patient-pdf";
import { writeRedactedPPP } from "portable-patient-pdf";

const structuralOnly = process.env.PPP_STRUCTURAL_SMOKE_ONLY === "1";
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
    render: fixtureRenderer(fontBytes),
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
                if (!structuralOnly) assert.match(execFileSync("verapdf", ["--format", "text", "--flavour", "3b", file], { encoding: "utf8" }), /^PASS\b/m);
            },
        });
        const read = await readPPP(result, { qpdf });
        assert.equal(read.manifest.sourceDocuments[0].carriage, "not-shown");
        assert.equal(read.attachmentCount, 3);
        assert.equal(read.manifest.provenance[0].resource, read.bundle.entry[1].fullUrl);
        assert.equal(read.redactionDigest, "match");
        assert.equal(read.dataDigest, "match");
        assert.equal(read.redaction.style, style);
        console.log(`PASS — ${style} redaction passed ${structuralOnly ? "qpdf structural checks" : "PDF/A"} and final-byte audit`);
        const word = (text, x) => ({ text, box: { x, y: 0.2, width: 0.09, height: 0.08 } });
        const visible = [word("MRN:", 0.1), word("R-986124", 0.2), word("Glucose", 0.4)];
        const verified = await writeRedactedPPP({
            ...base, style, aliases: { ...base.aliases, "R-986124": "Record Z-13297" },
            sources: [{ ...base.sources[0], carriage: "text-only",
                evidence: [{ visible, layer: [...visible, word("invisible canary", 0.6)] }] }],
            render: async context => {
                assert.equal(context.sources[0].carriage, "text-only");
                assert.match(context.sources[0].text[0], /Glucose/);
                assert.doesNotMatch(context.sources[0].text[0], /R-986124|invisible canary/);
                return base.render(context);
            },
        }, {
            qpdf,
            async validateOutput(bytes) {
                await writeFile(file, bytes);
                if (!structuralOnly) assert.match(execFileSync("verapdf", ["--format", "text", "--flavour", "3b", file], { encoding: "utf8" }), /^PASS\b/m);
            },
        });
        assert.equal((await readPPP(verified, { qpdf })).manifest.sourceDocuments[0].carriage, "text-only");
        await assert.rejects(writeRedactedPPP({
            ...base, style,
            async render(context) {
                const output = await base.render(context);
                return { ...output, sourceNotices: {
                    [context.sources[0].resource]: { firstPage: 2, lastPage: 2 },
                } };
            },
        }, { qpdf, async validateOutput() {} }), /does not contain the declared pages/);
        const unverified = await writeRedactedPPP({
            ...base, style,
            sources: [{ ...base.sources[0], carriage: "text-only", evidence: [{ visible, layer: [] }] }],
        }, { qpdf, async validateOutput() {} });
        assert.equal((await readPPP(unverified, { qpdf })).manifest.sourceDocuments[0].carriage, "not-shown");
    }
} finally {
    await rm(dir, { recursive: true, force: true });
}
