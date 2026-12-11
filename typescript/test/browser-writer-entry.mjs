import { GlobalWorkerOptions } from "pdfjs-dist";
import { readPPP, writeOriginalPPP } from "portable-patient-pdf";
import { collectProtectedEntries } from "../dist/protected-values.js";
import { writeRedactedPPP } from "../dist/redacted-writer.js";
import { fixtureRenderer } from "./fixture-renderer.mjs";
import makeQpdf from "ppp-test-qpdf";

GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
const load = async path => new Uint8Array(await (await fetch(path)).arrayBuffer());

window.runWriter = async () => {
    const qpdf = await makeQpdf({ locateFile: () => "/qpdf.wasm" });
    const [fhir, iccProfile, font] = await Promise.all([
        load("/fixture.fhir.json"), load("/srgb.icc"), load("/font.ttf"),
    ]);
    const render = fixtureRenderer(font);
    const groups = ["health-story", "labs", "vitals", "conditions", "medications", "allergies",
        "immunizations", "procedures", "care-team", "source-documents", "document-list", "visits", "actions"]
        .map(id => ({ id, state: "omitted" }));
    const template = {
        fhir, iccProfile, title: "Health summary for Casey Example", generatedAt: "2026-12-11T12:00:00Z",
        generator: { app: "Browser test", platform: "browser", appVersion: "1", rendererVersion: "1" },
        audience: { id: "clinician", displayName: "Clinician", description: "Test fixture" },
        composition: { label: "this-share", groups },
    };
    const fakeSource = { resource: "fixture", label: "No source documents" };
    let validations = 0;
    const runtime = {
        qpdf,
        async validateOutput(bytes) {
            const parsed = await readPPP(bytes, { qpdf });
            if (parsed.dataDigest !== "match") throw new Error("Missing data digest match.");
            validations++;
        },
    };
    const originalPages = await render({ title: template.title, notice: "Original share", sources: [fakeSource] });
    const original = await writeOriginalPPP({ ...template, pages: originalPages.pages }, runtime);
    const aliases = Object.fromEntries(collectProtectedEntries(JSON.parse(new TextDecoder().decode(fhir)))
        .map(({ text }, index) => [text, `Stand-in ${index + 1}`]));
    const files = { original: Array.from(original) };
    for (const style of ["blocked", "labeled", "aliased"]) {
        const pdf = await writeRedactedPPP({
            ...template, style, aliases,
            async render(context) { return (await render({ ...context, sources: [fakeSource] })).pages; },
        }, runtime);
        files[style] = Array.from(pdf);
    }
    return { validations, files };
};
