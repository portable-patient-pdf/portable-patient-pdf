import { getDocument, OPS } from "#pdfjs";
import type { PDFWorker } from "pdfjs-dist";
import { SaxesParser } from "saxes";

import type { QPDFModule } from "./assemble.js";
import { auditDecodedSurfaces, auditScannedNameText } from "./audit-text.js";
import { readPPP } from "./index.js";

const textOperators = new Set<number>([
    OPS.dependency, OPS.save, OPS.restore, OPS.transform,
    OPS.beginText, OPS.endText, OPS.setCharSpacing, OPS.setWordSpacing,
    OPS.setHScale, OPS.setLeading, OPS.setFont, OPS.setTextRenderingMode,
    OPS.setTextRise, OPS.moveText, OPS.setLeadingMoveText, OPS.setTextMatrix,
    OPS.nextLine, OPS.showText, OPS.showSpacedText, OPS.nextLineShowText,
    OPS.nextLineSetSpacingShowText, OPS.setFillRGBColor, OPS.setStrokeRGBColor,
]);

// The audit errs toward coverage. Skip only specific machine fields.
const machine = new Set(["id", "resourceType", "fullUrl", "reference", "code", "system", "unit",
    "url", "valueCode", "profile", "profileVersion", "sha256", "attachmentName", "manifestFileName"]);
const digest = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i;

function decodedJSON(value: unknown, surfaces: string[], key = "", humanParent = false): void {
    if (typeof value === "string") {
        if (humanParent || !machine.has(key) || digest.test(value)) surfaces.push(value);
        if (key === "div") {
            const parser = new SaxesParser({ xmlns: true });
            const parts: string[] = [];
            parser.on("doctype", () => { throw new Error("Unsupported document declaration in FHIR narrative."); });
            parser.on("text", text => parts.push(text));
            parser.on("cdata", text => parts.push(text));
            parser.on("opentag", tag => {
                for (const attribute of Object.values(tag.attributes)) surfaces.push(attribute.value);
            });
            parser.write(value).close();
            surfaces.push(parts.join(""), parts.join(" "));
        }
        // A base64-bearing payload could contain additional document data.
        // The release path currently has no supported opaque attachments.
        if (key === "data" || key === "valueBase64Binary") throw new Error("Opaque data is unsupported in a redacted share.");
        return;
    }
    if (Array.isArray(value)) {
        for (const element of value) decodedJSON(element, surfaces, key, humanParent);
    } else if (value !== null && typeof value === "object") {
        for (const [name, element] of Object.entries(value)) {
            decodedJSON(element, surfaces, name, humanParent || key === "note" && name !== "reference");
        }
    }
}

function strings(value: unknown): string[] {
    if (typeof value === "string") return [value];
    if (Array.isArray(value)) return value.flatMap(strings);
    if (value && typeof value === "object") return Object.values(value).flatMap(strings);
    return [];
}

/** Check the actual bytes from a prepared, untagged, text-only redaction pipeline. */
export async function auditRedactedPDF(
    bytes: Uint8Array,
    known: readonly string[],
    qpdf: QPDFModule,
    worker?: PDFWorker,
    sourceDigests: readonly string[] = [],
    scannedNameParts: readonly string[] = [],
): Promise<string[]> {
    if (!known.some(value => value.trim())) throw new Error("An independent list of identifying values is required.");
    const document = await readPPP(bytes, { qpdf });
    if (!document.redacted || document.attachmentCount !== 3 || !document.redaction
        || document.dataDigest !== "match" || document.redactionDigest !== "match") {
        throw new Error("The redacted file does not have the expected verified attachments.");
    }
    const data: string[] = [];
    const manifest: string[] = [];
    decodedJSON(document.bundle, data);
    decodedJSON(document.redaction, manifest);
    decodedJSON(document.manifest, manifest);

    const task = getDocument({ data: new Uint8Array(bytes), worker, password: "", stopAtErrors: true });
    try {
        const pdf = await task.promise;
        if (pdf.numPages < 1 || pdf.numPages > 256) throw new Error("PDF outside the audited page limit.");
        if ((await pdf.getOutline())?.length) throw new Error("Outlines are unsupported in a redacted share.");
        const metadata = await pdf.getMetadata();
        const infoFields = ["Title", "Author", "Subject", "Keywords", "Creator", "Producer"];
        const info = Object.entries(metadata.info).flatMap(([key, value]) =>
            infoFields.includes(key) && typeof value === "string" ? [value] : []);
        const rawXMP = metadata.metadata?.getRaw();
        if (typeof rawXMP !== "string") throw new Error("Missing XMP during redaction audit.");
        const xmp: string[] = [];
        const humanXMP = new Set(["title", "creator", "description", "subject", "CreatorTool", "Producer"]);
        const parser = new SaxesParser({ xmlns: true });
        let depth = 0;
        let captureDepth = 0;
        let text = "";
        parser.on("doctype", () => { throw new Error("Unsupported XMP declaration."); });
        parser.on("opentag", tag => {
            depth++;
            if (!captureDepth && humanXMP.has(tag.local)) captureDepth = depth;
            for (const attribute of Object.values(tag.attributes)) {
                if (humanXMP.has(attribute.local)) xmp.push(attribute.value);
            }
        });
        const collect = (value: string) => { if (captureDepth) text += value; };
        parser.on("text", collect);
        parser.on("cdata", collect);
        parser.on("closetag", () => {
            if (depth-- === captureDepth) {
                xmp.push(text);
                text = "";
                captureDepth = 0;
            }
        });
        parser.write(rawXMP).close();
        const pages: string[] = [];
        for (let number = 1; number <= pdf.numPages; number++) {
            const page = await pdf.getPage(number);
            if (await page.getStructTree()) throw new Error("Tagged pages are unsupported in this audit profile.");
            for (const annotation of await page.getAnnotations()) {
                if (annotation.subtype !== "Link") throw new Error("Unexpected annotation in a redacted share.");
                for (const key of ["titleObj", "contentsObj"]) {
                    const decoded = annotation[key]?.str;
                    if (typeof decoded === "string") pages.push(decoded);
                }
                for (const key of ["title", "contents", "url", "unsafeUrl"]) {
                    const value = annotation[key];
                    if (typeof value !== "string") continue;
                    if ((key === "url" || key === "unsafeUrl") &&
                        ["https://portable-patient-pdf.github.io/about/",
                            "https://portable-patient-pdf.github.io/read/",
                            "https://portable-patient-pdf.github.io/spec/1/"].includes(value)) continue;
                    pages.push(value);
                }
            }
            const operators = await page.getOperatorList();
            // Only audit pages drawn by the supported text renderer. Vector
            // outlines can encode visible lettering without any text operators.
            if (operators.fnArray.some(op => !textOperators.has(op))) {
                throw new Error("A page uses graphics outside the text-only audit profile.");
            }
            const content = await page.getTextContent();
            const parts = content.items.flatMap(item => "str" in item ? [item.str] : []);
            if (!parts.some(value => value.trim())) throw new Error("A redacted page contains no readable text.");
            pages.push(parts.join(""), parts.join(" "));
        }
        const hits = auditDecodedSurfaces({ pages, info, xmp, data, manifest }, known);
        const digests = sourceDigests.map(value => value.trim().toLowerCase()).filter(Boolean);
        const hasDigest = (value: unknown) => strings(value).some(text =>
            digests.some(digest => text.toLowerCase().includes(digest)));
        if (scannedNameParts.length && pages.some(page => auditScannedNameText(page, scannedNameParts))
            && !hits.includes("pages")) hits.push("pages");
        if (hasDigest(document.bundle) && !hits.includes("data")) hits.push("data");
        if ((hasDigest(document.manifest) || hasDigest(document.redaction)) && !hits.includes("manifest")) {
            hits.push("manifest");
        }
        return hits;
    } finally {
        await task.destroy();
    }
}
