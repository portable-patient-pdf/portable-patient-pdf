/** Build the pinned backend first, then supply a prepared synthetic PDF and sRGB profile. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readPPP, writeOriginalPPP } from "portable-patient-pdf";

const [factory, prepared, profile, output] = process.argv.slice(2);
if (!output) throw new Error("Usage: node writer-smoke.mjs <qpdf.mjs> <prepared.pdf> <sRGB.icc> <output.pdf>");
const { default: makeQPDF } = await import(pathToFileURL(resolve(factory)));
const qpdf = await makeQPDF();
const pages = new Uint8Array(await readFile(prepared));
const iccProfile = new Uint8Array(await readFile(profile));
const resource = "urn:uuid:00000000-0000-0000-0000-000000000002";
const sample = {
    resourceType: "Bundle", type: "document",
    entry: [
        { fullUrl: "urn:uuid:00000000-0000-0000-0000-000000000001", resource: { resourceType: "Composition" } },
        { fullUrl: resource, resource: { resourceType: "DocumentReference", content: [{ attachment: {
            url: "source-1.pdf", contentType: "application/pdf",
            hash: Buffer.from(await crypto.subtle.digest("SHA-1", pages)).toString("base64"),
        } }] } },
    ],
};
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const fhir = encode(sample);
const groups = [
    "health-story", "labs", "vitals", "conditions", "medications", "allergies",
    "immunizations", "procedures", "care-team", "source-documents", "document-list", "visits", "actions",
].map(id => ({ id, state: id === "source-documents" ? "embedded" : "omitted" }));
const input = {
    pages, fhir, iccProfile, title: "Synthetic health summary",
    generatedAt: "2026-12-11T12:00:00Z",
    generator: { app: "Test writer", platform: "node", appVersion: "0.1.0", rendererVersion: "0.1.0" },
    audience: { id: "clinician", displayName: "Clinician", description: "Synthetic test" },
    composition: { label: "this-share", groups },
    sources: [{ resource, pageCount: 1, attachment: { extension: "pdf", bytes: pages } }],
};
const dir = await mkdtemp(join(tmpdir(), "ppp-writer-test-"));
const candidate = join(dir, "candidate.pdf");
let validations = 0;
const runtime = {
    qpdf,
    async validateOutput(bytes) {
        await writeFile(candidate, bytes);
        execFileSync("qpdf", ["--check", candidate]);
        assert.match(execFileSync("verapdf", ["--format", "text", "--flavour", "3b", candidate], { encoding: "utf8" }), /^PASS\b/m);
        validations += 1;
    },
};
try {
    const pdf = await writeOriginalPPP(input, runtime);
    assert.deepEqual(await writeOriginalPPP(input, runtime), pdf);
    assert.equal(validations, 2);
    const result = await readPPP(pdf, { qpdf });
    assert.deepEqual(result.dataBytes, fhir);
    assert.equal(result.dataDigest, "match");
    assert.equal(result.redacted, false);
    assert.deepEqual(result.manifest.sourceDocuments, [{
        index: 0, resource, pageCount: 1, carriage: "attachment-only", attachmentName: "source-1.pdf",
    }]);
    assert.deepEqual(execFileSync("qpdf", ["--show-attachment=source-1.pdf", candidate]), Buffer.from(pages));
    await assert.rejects(writeOriginalPPP({ ...input, composition: { ...input.composition, groups: [] } }, runtime), /manifest schema/);
    await assert.rejects(writeOriginalPPP({ ...input, sources: [{
        ...input.sources[0], pages: { firstPage: 2, lastPage: 2 },
    }] }, runtime), /does not contain the declared pages/);
    await assert.rejects(writeOriginalPPP(input, { qpdf, async validateOutput() { throw new Error("validation refused"); } }), /validation refused/);
    await writeFile(output, pdf, { flag: "wx" });
    console.log("PASS — the original writer validates and preserves exact FHIR and source bytes");
} finally {
    await rm(dir, { recursive: true, force: true });
}
