import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import { readPPP, writeOriginalPPP } from "portable-patient-pdf";
import { collectProtectedEntries } from "../dist/protected-values.js";
import { createPDFSourceOCR, writeRedactedPPP } from "portable-patient-pdf";
import { fixtureRenderer } from "./fixture-renderer.mjs";
import makeQpdf from "ppp-test-qpdf";

GlobalWorkerOptions.workerSrc = "/pdf.worker.mjs";
const load = async path => new Uint8Array(await (await fetch(path)).arrayBuffer());

window.runWriter = async (withOCR) => {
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
    if (withOCR) {
        const { createWorker, OEM } = (await import("tesseract.js")).default;
        const worker = await createWorker("eng", OEM.LSTM_ONLY, {
            workerPath: "/ocr/worker.min.js", corePath: "/ocr/tesseract-core-lstm.wasm.js",
            langPath: "/ocr", gzip: false, cacheMethod: "none", workerBlobURL: false,
        });
        try {
            const bundle = JSON.parse(new TextDecoder().decode(fhir));
            const resource = "urn:uuid:00000000-0000-0000-0000-000000000002";
            bundle.entry.push({ fullUrl: resource, resource: { resourceType: "DocumentReference",
                content: [{ attachment: { title: "original.pdf" } }],
            } });
            const scanned = await load("/scanned.pdf");
            const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", scanned)),
                byte => byte.toString(16).padStart(2, "0")).join("");
            const pdf = await writeRedactedPPP({
                ...template, fhir: new TextEncoder().encode(JSON.stringify(bundle)), style: "labeled",
                sources: [{ resource, pageCount: 1, filename: "original.pdf", digests: [digest],
                    carriage: "text-only", pdf: scanned }],
                async render(context) {
                    const item = context.sources[0];
                    if (item.carriage !== "text-only" || !item.text[0].includes("No chest pain. Glucose was 96 mg/dL.")
                        || /R-986124|Casey|Example/.test(item.text[0])) throw new Error("Incorrect browser OCR redaction.");
                    return render(context);
                },
            }, { ...runtime, recognizeSourcePDF: createPDFSourceOCR({ tesseract: worker }) });
            const share = await readPPP(pdf, { qpdf });
            if (share.manifest.sourceDocuments[0].carriage !== "text-only" || share.redactionDigest !== "match"
                || share.attachmentCount !== 3) throw new Error("Incorrect OCR share manifest.");
            const task = getDocument({ data: new Uint8Array(pdf) });
            try {
                const output = await task.promise;
                const page = await output.getPage(1);
                const words = (await page.getTextContent()).items.map(item => item.str).join(" ");
                if (!words.includes("No chest pain. Glucose was 96 mg/dL.")
                    || /986124|Casey|Example/.test(words)) throw new Error("Incorrect browser OCR PDF text.");
            } finally {
                await task.destroy();
            }
            files["scan-labeled"] = Array.from(pdf);
        } finally {
            await worker.terminate();
        }
    }
    return { validations, files };
};
