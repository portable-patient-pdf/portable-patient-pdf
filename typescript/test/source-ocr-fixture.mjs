import { createCanvas } from "@napi-rs/canvas";
import fontkit from "@pdf-lib/fontkit";
import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import { createWorker, OEM } from "tesseract.js";
import { createPDFSourceOCR } from "portable-patient-pdf";
import { createRequire } from "node:module";
import { dirname, join, sep } from "node:path";

export const secondPageText = "No fever. Pulse was 72 bpm.";
export const retained = "No chest pain. Glucose was 96 mg/dL.";
export const sourceName = "Leona Valecrest";
export const sourceMRN = "R-986124";
export const hiddenText = "HIDDEN-CANARY";

export async function sourcePDF(kind, fontBytes, name = sourceName) {
    const lines = [name, kind === "split-scan" ? "MRN: R - 986124" : "MRN: " + sourceMRN, retained];
    const pdf = await PDFDocument.create({ updateMetadata: false });
    const page = pdf.addPage([540, 450]);
    if (kind === "blank") return pdf.save();
    if (["scan", "split-scan", "faint-negation", "oversize-image", "unusable-layer"].includes(kind)) {
        const canvas = kind === "oversize-image" ? createCanvas(4100, 4000) : createCanvas(1620, 1350);
        const context = canvas.getContext("2d");
        context.fillStyle = "white";
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.fillStyle = "black";
        context.font = "66px sans-serif";
        lines.forEach((line, index) => {
            const y = 180 + 99 * index;
            if (kind === "faint-negation" && index === 2) {
                context.fillStyle = "#969696";
                context.fillText("No", 135, y);
                context.fillStyle = "black";
                context.fillText(line.slice(3), 135 + context.measureText("No ").width, y);
            } else {
                context.fillText(line, 135, y);
            }
        });
        if (kind === "unusable-layer") {
            pdf.registerFontkit(fontkit);
            const font = await pdf.embedFont(fontBytes);
            page.drawText("    ", { x: 45, y: 390, size: 22, font });
        }
        const image = await pdf.embedPng(canvas.toBuffer("image/png"));
        page.drawImage(image, { x: 0, y: 0, width: 540, height: 450 });
        return pdf.save();
    }
    pdf.registerFontkit(fontkit);
    const font = await pdf.embedFont(kind === "standard-font" ? StandardFonts.Helvetica : fontBytes);
    lines.forEach((line, index) => page.drawText(line, { x: 45, y: 390 - 33 * index, size: 22, font }));
    if (kind === "blank-second-page" || kind === "two-pages") {
        const second = pdf.addPage([540, 450]);
        if (kind === "two-pages") second.drawText(secondPageText, { x: 45, y: 390, size: 22, font });
    }
    if (kind === "columns") {
        page.drawText("Patient", { x: 45, y: 270, size: 22, font });
        page.drawText("2026", { x: 390, y: 270, size: 22, font });
    }
    if (kind === "hidden") {
        page.drawText(hiddenText, { x: 45, y: 270, size: 22, font });
        page.drawRectangle({ x: 42, y: 260, width: 240, height: 45, color: rgb(1, 1, 1) });
    }
    return pdf.save();
}

export async function localSourceOCR(langPath) {
    const worker = await createWorker("eng", OEM.LSTM_ONLY, { langPath, gzip: false, cacheMethod: "none" });
    const require = createRequire(import.meta.url);
    const pdfjs = dirname(dirname(require.resolve("pdfjs-dist")));
    return {
        recognizeSourcePDF: createPDFSourceOCR({
            createCanvas,
            pdfAssets: { standardFontDataUrl: join(pdfjs, "standard_fonts") + sep },
            tesseract: {
                recognize: (canvas, options, output) => worker.recognize(canvas.toBuffer("image/png"), options, output),
            },
        }),
        close: () => worker.terminate(),
    };
}
