// Install pdf-lib and @pdf-lib/fontkit in the test project before running.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fixtureRenderer } from "./fixture-renderer.mjs";
import { readPPP, SHARING_REASON_URL, sharingReason } from "portable-patient-pdf";
import { writeRedactedPPP } from "portable-patient-pdf";

const structuralOnly = process.env.PPP_STRUCTURAL_SMOKE_ONLY === "1";
const [factory, profile, fontFile, ocrModelDirectory] = process.argv.slice(2);
if (!fontFile) throw new Error("Usage: node redacted-release-smoke.mjs <qpdf.mjs> <sRGB.icc> <NotoSans-Regular.ttf> [tessdata-directory]");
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
const security = "http://terminology.hl7.org/CodeSystem/v3-ObservationValue";
const clinicalCase = "SYNTH-CASE-304812";
const memberNumber = "SYNTH-MEMBER-781549";
const restricted = { system: "http://terminology.hl7.org/CodeSystem/v3-Confidentiality", code: "R" };
const noReuse = { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "NOREUSE" };
const fhir = encode.encode(JSON.stringify({
    meta: { security: [restricted] },
    resourceType: "Bundle", type: "document", entry: [
        { fullUrl: "urn:uuid:00000000-0000-0000-0000-000000000003", resource: {
            resourceType: "Composition", title: "Leona Valecrest summary", subject: { reference: patient },
            extension: [{ url: SHARING_REASON_URL, valueString: "I am Leona. Only this copy." }],
        } },
        { fullUrl: patient, resource: { resourceType: "Patient", name: [{ given: ["Leona"], family: "Valecrest" }],
            identifier: [{ value: memberNumber }],
        } },
        { fullUrl: source, resource: { resourceType: "DocumentReference",
            content: [{ attachment: { title: "original-leona.pdf", hash: "fixture-original-digest" } }] } },
        { fullUrl: "urn:uuid:00000000-0000-0000-0000-000000000004", resource: {
            resourceType: "Observation",
            subject: { reference: patient },
            meta: { security: [{ system: security, code: "AIAST", display: "Leona" }] },
            valueQuantity: { value: 5.4, unit: "mmol/L" },
            note: [{ text: `Local case ${clinicalCase}` }],
        } },
        { fullUrl: "urn:uuid:00000000-0000-0000-0000-000000000005", resource: {
            resourceType: "QuestionnaireResponse", status: "completed",
            source: { reference: patient }, subject: { reference: patient },
            meta: { source: "private", lastUpdated: "2000-01-01T00:00:00Z", security: [
                { system: security, code: "PATAST", display: "Leona" },
                restricted, { ...noReuse, display: "Leona" },
            ] },
        } },
    ],
}));
const base = {
    fhir, iccProfile, title: "Leona Valecrest summary", generatedAt: "2026-12-11T12:00:00Z",
    generator: { app: "PPP release smoke", platform: "node", appVersion: "0.1.0", rendererVersion: "0.1.0" },
    audience: { id: "clinician", displayName: "Clinician", description: "Synthetic health summary" },
    composition: { label: "this-share", groups },
    sources: [{ resource: source, pageCount: 1, filename: "original-leona.pdf", digests: ["fixture-original-digest"], carriage: "not-shown" }],
    provenance: [{ resource: patient, sourceDocumentIndex: 0, pageNumber: 1 }],
    additionalProtectedValues: [
        { text: clinicalCase, category: "account_number" },
        { text: "Leona", category: "custom" },
    ],
    aliases: { [clinicalCase]: "Demo case", [memberNumber]: "Demo member", Leona: "Arden", Valecrest: "Fox", "original-leona.pdf": "Withheld source", "fixture-original-digest": "Withheld digest" },
    render: fixtureRenderer(fontBytes),
};
const dir = await mkdtemp(join(tmpdir(), "ppp-redacted-release-"));
const file = join(dir, "candidate.pdf");
try {
    const unknown = JSON.parse(new TextDecoder().decode(fhir));
    unknown.meta.security.push({ system: "https://example.org/private", code: "OTHER" });
    await assert.rejects(writeRedactedPPP({
        ...base, style: "blocked", fhir: encode.encode(JSON.stringify(unknown)),
        render: () => assert.fail("An unsupported label reached page rendering"),
    }, { qpdf, validateOutput: async () => assert.fail("Unexpected output") }),
    { name: "HandlingReviewRequired" });
    const previouslyExported = new Set();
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
        assert.equal(sharingReason(read.bundle), "I am " + {
            blocked: "[redacted]", labeled: "[Patient name]", aliased: "«Arden»",
        }[style] + ". Only this copy.");
        const [, patientEntry, sourceEntry, observation] = read.bundle.entry;
        const story = read.bundle.entry[4].resource;
        assert.deepEqual(story.meta, { security: [{ system: security, code: "PATAST" }, restricted, noReuse] });
        assert.deepEqual(read.bundle.meta.security.slice(1), [restricted]);
        assert.deepEqual(observation.resource.meta, { security: [{ system: security, code: "AIAST" }] });
        assert.equal(story.source.reference, patientEntry.fullUrl);
        assert.equal(read.bundle.meta.security[0].code, style === "aliased" ? "PSEUDED" : "REDACTED");
        assert.equal(patientEntry.resource.identifier, undefined);
        if (style === "labeled") assert.equal(patientEntry.resource.name[0].given[0], "[Patient name]");
        assert.equal(sourceEntry.resource.content[0].attachment.hash, undefined);
        assert.equal(observation.resource.subject.reference, patientEntry.fullUrl);
        assert.deepEqual(observation.resource.valueQuantity, { value: 5.4, unit: "mmol/L" });
        assert.equal(observation.resource.note[0].text, {
            blocked: "Local case [redacted]",
            labeled: "Local case [Account number]",
            aliased: "Local case «Demo case»",
        }[style]);
        for (const address of read.bundle.entry.map(entry => entry.fullUrl)) {
            assert.ok(!previouslyExported.has(address));
            previouslyExported.add(address);
        }
        await assert.rejects(writeRedactedPPP({
            ...base, style,
            render: context => base.render({ ...context, title: clinicalCase }),
        }, {
            qpdf,
            async validateOutput() { assert.fail("A leak reached the output validator."); },
        }), /Redaction audit failed on: pages/);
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
    if (ocrModelDirectory) {
        const { sourcePDF, localSourceOCR, retained, secondPageText, sourceName, sourceMRN, hiddenText } = await import("./source-ocr-fixture.mjs");
        const ocr = await localSourceOCR(ocrModelDirectory);
        try {
            const otherPDF = await sourcePDF("text", fontBytes, "Irwin Ridgefield");
            const otherDigest = Buffer.from(await crypto.subtle.digest("SHA-256", otherPDF)).toString("hex");
            const regressionPDF = await sourcePDF("text", fontBytes);
            const sha256Bytes = await crypto.subtle.digest("SHA-256", regressionPDF);
            const expectedDigest = Buffer.from(sha256Bytes).toString("hex");
            const unlistedDigest = Buffer.from(sha256Bytes).toString("base64");
            const regressionBundle = JSON.parse(new TextDecoder().decode(fhir));
            delete regressionBundle.entry[2].resource.content[0].attachment.hash;
            const rawSource = {
                ...base,
                fhir: encode.encode(JSON.stringify(regressionBundle)),
                sources: [{ ...base.sources[0], carriage: "text-only", pdf: regressionPDF, digests: [expectedDigest] }],
            };
            const aliases = { ...base.aliases, "R-986124": "Record Z-13297" };
            const aliased = await writeRedactedPPP({
                ...rawSource, style: "aliased", aliases,
                async render(context) {
                    assert.match(context.sources[0].text[0], /Record Z-13297/);
                    return base.render(context);
                },
            }, {
                qpdf, async validateOutput() {},
                async recognizeSourcePDF(...args) {
                    aliases["R-986124"] = "Changed during OCR";
                    return ocr.recognizeSourcePDF(...args);
                },
            });
            assert.equal((await readPPP(aliased, { qpdf })).manifest.sourceDocuments[0].carriage, "text-only");
            await assert.rejects(writeRedactedPPP({
                ...rawSource, style: "labeled",
                render: context => base.render({ ...context, title: unlistedDigest }),
            }, { qpdf, recognizeSourcePDF: ocr.recognizeSourcePDF, async validateOutput() {} }), /Redaction audit failed on: pages/);

            console.log("PASS — OCR exports snapshot aliases and reject an undeclared original fingerprint");
            for (const kind of ["text", "standard-font", "scan", "split-scan", "hidden", "blank", "two-pages", "blank-second-page", "columns", "oversize-image", "unusable-layer",
                "faint-negation", "page-count-mismatch", "digest-mismatch", "missing-digest", "fhir-hash"]) {
                const pdf = await sourcePDF(kind, fontBytes);
                const digest = Buffer.from(await crypto.subtle.digest("SHA-256", pdf)).toString("hex");
                let expected = ["text", "standard-font", "scan", "split-scan", "two-pages", "fhir-hash"].includes(kind) ? "text-only" : "not-shown";
                const bundle = JSON.parse(new TextDecoder().decode(fhir));
                const attachment = bundle.entry[2].resource.content[0].attachment;
                delete attachment.hash;
                if (kind === "fhir-hash") {
                    attachment.hash = Buffer.from(await crypto.subtle.digest("SHA-1", pdf)).toString("base64");
                }
                const result = await writeRedactedPPP({
                    ...base, style: "labeled", fhir: encode.encode(JSON.stringify(bundle)),
                    sources: [{ ...base.sources[0],
                        pageCount: ["page-count-mismatch", "two-pages", "blank-second-page"].includes(kind) ? 2 : 1, carriage: "text-only", pdf,
                        digests: ["missing-digest", "fhir-hash"].includes(kind) ? []
                            : [kind === "digest-mismatch" ? otherDigest : digest],
                    }],
                    async render(context) {
                        if (kind === "faint-negation" && context.sources[0].carriage === "text-only") expected = "text-only";
                        assert.equal(context.sources[0].carriage, expected, kind);
                        assert.equal(Object.hasOwn(context.sources[0], "pdf"), false);
                        if (expected === "text-only") assert.ok(context.sources[0].text[0].includes(retained), kind);
                        if (kind === "two-pages") assert.equal(context.sources[0].text[1], secondPageText);
                        return base.render(context);
                    },
                }, {
                    qpdf, recognizeSourcePDF: ocr.recognizeSourcePDF,
                    async validateOutput(bytes) {
                        await writeFile(file, bytes);
                        execFileSync("qpdf", ["--check", file]);
                        if (!structuralOnly) assert.match(execFileSync("verapdf", ["--format", "text", "--flavour", "3b", file], { encoding: "utf8" }), /^PASS\b/m);
                    },
                });
                const read = await readPPP(result, { qpdf });
                assert.equal(read.manifest.sourceDocuments[0].carriage, expected);
                assert.equal(read.attachmentCount, 3);
                assert.equal(read.redactionDigest, "match");
                assert.equal(read.dataDigest, "match");
                const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
                const task = getDocument({ data: new Uint8Array(result) });
                try {
                    const doc = await task.promise;
                    const page = await doc.getPage(1);
                    const visible = (await page.getTextContent()).items.map(item => item.str).join(" ");
                    for (const secret of [...sourceName.split(" "), sourceMRN, "986124", hiddenText]) assert.ok(!visible.includes(secret), kind);
                    assert.ok(visible.includes(expected === "text-only" ? retained : "Pages unavailable for safe source-text redaction."), kind);
                    if (kind === "two-pages") assert.ok(visible.includes(secondPageText));
                } finally {
                    await task.destroy();
                }
                console.log(`PASS — PDF-to-redacted-PDF OCR ${kind}: ${expected}`);
            }
        } finally {
            await ocr.close();
        }
    }
} finally {
    await rm(dir, { recursive: true, force: true });
}
