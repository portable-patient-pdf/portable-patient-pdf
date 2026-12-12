import { getDocument, OPS, Util, type PDFWorker } from "#pdfjs";
import type { TextItem, TextStyle } from "pdfjs-dist/types/src/display/api.js";
import type { SourcePageEvidence, SourceWord } from "./source-text.js";

interface OCRWord {
    text: string;
    confidence: number;
    bbox: { x0: number; y0: number; x1: number; y1: number };
}

export interface PDFSourceOCROptions {
    /** A caller-owned Tesseract.js worker configured with local assets. */
    tesseract: {
        recognize(canvas: HTMLCanvasElement, options: Record<string, never>, output: { blocks: true }): Promise<{
            data: { blocks: readonly { paragraphs: readonly { lines: readonly { words: readonly OCRWord[] }[] }[] }[] | null };
        }>;
    };
    /** Override for runtimes that supply their own canvas. */
    createCanvas?: (width: number, height: number) => HTMLCanvasElement;
    pdfWorker?: PDFWorker;
    /** Optional locally served PDF.js assets. Directory URLs need trailing slashes. */
    pdfAssets?: { standardFontDataUrl?: string; cMapUrl?: string; wasmUrl?: string };
}

export type SourcePDFRecognizer = (
    bytes: Uint8Array<ArrayBuffer>, pageCount: number,
) => Promise<readonly SourcePageEvidence[] | undefined>;

const maxPixels = 5_000_000;
const maxPages = 32;
const maxBytes = 32 * 1024 * 1024;

function browserCanvas(width: number, height: number): HTMLCanvasElement {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    return canvas;
}

function box(x: number, y: number, width: number, height: number, pageWidth: number, pageHeight: number): SourceWord["box"] {
    return { x: x / pageWidth, y: y / pageHeight, width: width / pageWidth, height: height / pageHeight };
}

/** Map horizontal PDF.js text runs to the rendered viewport. Unhandled layouts fail closed. */
function layerWords(items: readonly (TextItem | { type: string })[], styles: Record<string, TextStyle>,
    transform: number[], width: number, height: number): SourceWord[] | undefined {
    const words: SourceWord[] = [];
    for (const item of items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const [a, b, c, d, x, y] = Util.transform(transform, item.transform);
        const style = styles[item.fontName];
        if (item.dir !== "ltr" || style?.vertical || a <= 0 || d >= 0 || Math.abs(b) > 0.01 || Math.abs(c) > 0.01) return undefined;
        const ascent = style?.ascent ?? 0.8;
        const descent = style?.descent ?? -0.2;
        const fontHeight = -d;
        const runWidth = item.width / item.transform[0] * a;
        // PDF.js exposes a run advance, without individual glyph advances.
        // Use relative offsets only for corroboration, never as redaction rectangles.
        for (const match of item.str.matchAll(/\S+/gu)) {
            const offset = match.index / item.str.length;
            const fraction = match[0].length / item.str.length;
            words.push({ text: match[0], box: box(x + offset * runWidth, y - ascent * fontHeight,
                fraction * runWidth, (ascent - descent) * fontHeight, width, height) });
        }
        if (words.length > 2000) return undefined;
    }
    return words;
}

async function recognizeWords(recognize: PDFSourceOCROptions["tesseract"]["recognize"],
    canvas: HTMLCanvasElement): Promise<(OCRWord & { lineBreakAfter: boolean })[] | undefined> {
    const { data } = await recognize(canvas, {}, { blocks: true });
    const words = data.blocks?.flatMap(block => block.paragraphs).flatMap(paragraph => paragraph.lines)
        .flatMap(line => line.words.map((word, index) => ({
            ...word, lineBreakAfter: index === line.words.length - 1,
        })));
    if (!words?.length || words.length > 2000
        || words.some(word => !Number.isFinite(word.confidence) || word.confidence < 70)) return undefined;
    return words;
}

/** Accept a single left-to-right flow. Gaps and overlapping rows can be columns or tables. */
function hasSimpleReadingOrder(words: readonly (OCRWord & { lineBreakAfter: boolean })[], width: number): boolean {
    let previous: OCRWord | undefined;
    let lineTop = Infinity;
    let lineBottom = -Infinity;
    let lastLineBottom = -Infinity;
    for (const word of words) {
        const { x0, y0, y1 } = word.bbox;
        if (previous && (x0 < previous.bbox.x0 || x0 - previous.bbox.x1 > Math.max(width * 0.07, 3 * (y1 - y0)))) return false;
        lineTop = Math.min(lineTop, y0);
        lineBottom = Math.max(lineBottom, y1);
        previous = word;
        if (word.lineBreakAfter) {
            if (lineTop < lastLineBottom - 0.15 * (lineBottom - lineTop)) return false;
            lastLineBottom = lineBottom;
            lineTop = Infinity;
            lineBottom = -Infinity;
            previous = undefined;
        }
    }
    return true;
}

function boostContrast(context: CanvasRenderingContext2D, width: number, height: number): void {
    const pixels = context.getImageData(0, 0, width, height);
    for (let offset = 0; offset < pixels.data.length; offset += 4) {
        const brightness = 0.2126 * pixels.data[offset] + 0.7152 * pixels.data[offset + 1] + 0.0722 * pixels.data[offset + 2];
        const value = brightness < 225 ? 0 : 255;
        pixels.data.fill(value, offset, offset + 3);
    }
    context.putImageData(pixels, 0, 0);
}

/** Render and recognize source pages locally. Unusable evidence returns undefined. */
export function createPDFSourceOCR(options: PDFSourceOCROptions): SourcePDFRecognizer {
    const createCanvas = options.createCanvas ?? browserCanvas;
    const recognize = options.tesseract.recognize.bind(options.tesseract);
    const { pdfWorker } = options;
    const { standardFontDataUrl, cMapUrl, wasmUrl } = options.pdfAssets ?? {};
    // Tesseract.js workers are single-job. A recognizer can serve concurrent writers.
    let pending = Promise.resolve();
    return (bytes, pageCount) => {
        const run = pending.then(async (): Promise<SourcePageEvidence[] | undefined> => {
            if (!bytes.length || bytes.length > maxBytes || !Number.isInteger(pageCount)
                || pageCount < 1 || pageCount > maxPages) return undefined;
            const task = getDocument({
                data: new Uint8Array(bytes), worker: pdfWorker, password: "",
                standardFontDataUrl, cMapUrl, wasmUrl,
                stopAtErrors: true, useSystemFonts: false, enableXfa: false,
                maxImageSize: 16_000_000,
            });
            try {
                const pdf = await task.promise;
                if (pdf.numPages !== pageCount) return undefined;
                const evidence: SourcePageEvidence[] = [];
                for (let number = 1; number <= pageCount; number++) {
                    const page = await pdf.getPage(number);
                    const viewport = page.getViewport({ scale: 2.5 });
                    const width = Math.ceil(viewport.width);
                    const height = Math.ceil(viewport.height);
                    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height)
                        || width <= 0 || height <= 0 || width * height > maxPixels) return undefined;
                    const canvas = createCanvas(width, height);
                    try {
                        const context = canvas.getContext("2d");
                        if (!context || canvas.width !== width || canvas.height !== height) return undefined;
                        const { items, styles } = await page.getTextContent();
                        const layer = layerWords(items, styles, viewport.transform, width, height);
                        if (!layer) return undefined;
                        if (!layer.length) {
                            const { fnArray } = await page.getOperatorList();
                            if (fnArray.some(op => op === OPS.showText || op === OPS.showSpacedText || op === OPS.beginText)
                                || !fnArray.some(op => op === OPS.paintImageXObject || op === OPS.paintInlineImageXObject
                                    || op === OPS.paintImageXObjectRepeat || op === OPS.paintInlineImageXObjectGroup)) return undefined;
                        }
                        await page.render({ canvas, canvasContext: context, viewport, background: "#fff" }).promise;
                        const recognized = await recognizeWords(recognize, canvas);
                        if (!recognized || !hasSimpleReadingOrder(recognized, width)) return undefined;
                        if (!layer.length) {
                            // Missing words never receive confidence scores. Demand agreement
                            // with a contrast-boosted pass before using an image-only page.
                            boostContrast(context, width, height);
                            const contrast = await recognizeWords(recognize, canvas);
                            if (contrast?.length !== recognized.length || contrast.some((word, i) =>
                                word.text !== recognized[i].text || word.lineBreakAfter !== recognized[i].lineBreakAfter)) return undefined;
                        }
                        const visible = recognized.map(({ text, bbox, lineBreakAfter }) => ({
                            text, lineBreakAfter, box: box(bbox.x0, bbox.y0, bbox.x1 - bbox.x0, bbox.y1 - bbox.y0, width, height),
                        }));
                        evidence.push(layer.length ? { visible, layer } : { visible });
                    } finally {
                        page.cleanup();
                        canvas.width = canvas.height = 0;
                    }
                }
                return evidence;
            } catch {
                return undefined;
            } finally {
                await task.destroy();
            }
        });
        pending = run.then(() => undefined, () => undefined);
        return run;
    };
}
