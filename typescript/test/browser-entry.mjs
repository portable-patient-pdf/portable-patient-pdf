import { readPPP } from "portable-patient-pdf";
import { PDFWorker } from "pdfjs-dist";

window.runPPPTest = async () => {
    const worker = new PDFWorker({
        port: new Worker("/pdf.worker.mjs", { type: "module" }),
    });
    try {
        const bytes = new Uint8Array(await (await fetch("/original.pdf")).arrayBuffer());
        const record = await readPPP(bytes, { worker, trustedPDFJS: true });
        return [record.major, record.dataDigest, record.bundle.resourceType];
    } finally {
        worker.destroy();
    }
};
