/** Generate four synthetic examples and reusable prepared pages. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readPPP, writeOriginalPPP, writeRedactedPPP } from "portable-patient-pdf";
import createQPDF from "portable-patient-pdf/qpdf";
import { fixtureRenderer } from "./fixture-renderer.mjs";
import { collectProtectedEntries } from "../dist/protected-values.js";

const [dir, icc, font] = process.argv.slice(2);
if (!font) throw new Error("Usage: node example-shares.mjs <output-dir> <sRGB.icc> <NotoSans-Regular.ttf>");
await mkdir(dir, { recursive: true });
const fhir = new Uint8Array(await readFile(new URL("./fixtures/minimal-ips.fhir.json", import.meta.url)));
const iccProfile = new Uint8Array(await readFile(icc));
const renderPage = fixtureRenderer(new Uint8Array(await readFile(font)));
const originalBundle = JSON.parse(new TextDecoder().decode(fhir));
const render = async ({ title, notice, sources, bundle }) => {
    const patient = bundle.entry.find(row => row.resource.resourceType === "Patient").resource;
    return renderPage({ title, notice, sources, details: [
        "Synthetic fixture. This limited summary contains a patient record.",
        "ppp-data.fhir.json contains the clinical record.",
        "ppp-manifest.json describes the attachments and their checksums.",
        ...(notice.includes("without redaction") ? [] : ["ppp-redaction.json describes the redaction applied."]),
        "The structured record includes name, date of birth, and gender fields where carried.",
        ...(patient.birthDate ? [`${patient.birthDate.length === 4 ? "Year of birth" : "Date of birth"}: ${patient.birthDate}`] : []),
        ...(patient.gender ? [`Gender: ${patient.gender}`] : []),
    ] });
};
const input = {
    fhir, iccProfile, title: "Health summary for Casey Example", generatedAt: "2026-12-11T12:00:00Z",
    generator: { app: "PPP examples", platform: "node", appVersion: "0.1.0", rendererVersion: "0.1.0" },
    audience: { id: "clinician", displayName: "Clinician", description: "Synthetic example" },
    composition: { label: "this-share",
        groups: ["health-story", "labs", "vitals", "conditions", "medications", "allergies", "immunizations",
            "procedures", "care-team", "source-documents", "document-list", "visits", "actions"]
            .map(id => ({ id, state: "omitted" })) },
};
const qpdf = await createQPDF();
const aliases = Object.fromEntries(collectProtectedEntries(originalBundle)
    .map(({ text }, index) => [text, `Stand-in ${index + 1}`]));
const prepared = await render({ title: input.title, bundle: originalBundle,
    notice: "This share was prepared without redaction." });
await writeFile(join(dir, "prepared.pdf"), prepared.pages);
for (const style of ["original", "blocked", "labeled", "aliased"]) {
    const filename = join(dir, `ppp1-${style}.pdf`);
    const runtime = { qpdf, async validateOutput(bytes) {
        await writeFile(filename, bytes);
        execFileSync("qpdf", ["--check", filename]);
        assert.match(execFileSync("verapdf", ["--format", "text", "--flavour", "3b", filename],
            { encoding: "utf8" }), /^PASS\b/m);
    } };
    const bytes = style === "original" ? await writeOriginalPPP({ ...input, pages: prepared.pages }, runtime)
        : await writeRedactedPPP({ ...input, style, aliases, render: context => render({
            ...context, notice: `This share was prepared with redaction (${style}).
Some ordinary words may also be marked if they match identifying text.`,
        }) }, runtime);
    const result = await readPPP(bytes, { qpdf });
    assert.equal(result.dataDigest, "match");
    assert.equal(result.redactionDigest, style === "original" ? "not-applicable" : "match");
    console.log(`PASS — validated synthetic ${style} example`);
}
