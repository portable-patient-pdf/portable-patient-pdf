import { getDocument } from "#pdfjs";
import type { PDFWorker } from "pdfjs-dist";
import { SaxesParser } from "saxes";

import { extractBounded } from "./bounded-pdf.js";
import type { QPDFModule } from "./assemble.js";
import { DATA, FORMAT_MAJOR, MANIFEST, NAMESPACE, REDACTION } from "./format.js";

export { FORMAT_MAJOR };
const SECURITY_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-ObservationValue";

export type DigestStatus = "match" | "mismatch" | "malformed" | "unchecked";
export type JsonObject = Record<string, unknown>;
export interface Limits {
    pdfBytes: number;
    attachmentCount: number;
    jsonBytes: number;
    jsonDepth: number;
    xmpCharacters: number;
}

const defaults: Limits = {
    pdfBytes: 64 * 1024 * 1024,
    attachmentCount: 128,
    jsonBytes: 8 * 1024 * 1024,
    jsonDepth: 64,
    xmpCharacters: 256 * 1024,
};

export interface ReadOptions {
    limits?: Partial<Limits>;
    worker?: PDFWorker;
    /** Provide the pinned qpdf module for bounded stream decompression. */
    qpdf?: QPDFModule;
    /** Explicit opt-in for trusted PDFs when the bounded backend is unavailable. */
    trustedPDFJS?: true;
}

export interface PatientPDF {
    major: number;
    manifest: JsonObject;
    bundle: JsonObject;
    dataBytes: Uint8Array<ArrayBuffer>;
    redaction: JsonObject | null;
    redacted: boolean;
    dataDigest: DigestStatus;
    redactionDigest: DigestStatus | "missing" | "not-applicable";
    attachmentCount: number;
}

export class PPPError extends Error {
    override name = "PPPError";
}

/** A readable PDF with no recognizable PPP marker or attachment. */
export class NotPatientPDFError extends PPPError {
    override name = "NotPatientPDFError";

    constructor() { super("No PPP marker found."); }
}

function object(value: unknown): JsonObject | undefined {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? value as JsonObject : undefined;
}

// Input has already passed JSON.parse. Read just structural tokens and
// decode property names, so a name escaped in one occurrence still matches.
function rejectDuplicateKeys(text: string): void {
    const token = /"(?:[^"\\]|\\[\s\S])*"|[{}\[\]]/g;
    const frames: (Set<string> | null)[] = [];
    for (const match of text.matchAll(token)) {
        const raw = match[0];
        if (raw === "{") frames.push(new Set());
        else if (raw === "[") frames.push(null);
        else if (raw === "}" || raw === "]") frames.pop();
        else {
            const keys = frames.at(-1);
            if (!keys) continue;
            let after = match.index + raw.length;
            while (/\s/u.test(text[after] ?? "")) after++;
            if (text[after] !== ":") continue;
            const key: string = JSON.parse(raw);
            if (keys.has(key)) throw new PPPError("JSON contains a duplicate key.");
            keys.add(key);
        }
    }
}

function jsonObject(bytes: Uint8Array, limits: Limits): JsonObject {
    if (bytes.byteLength > limits.jsonBytes) throw new PPPError("JSON attachment is too large.");
    let depth = 0;
    let quoted = false;
    let escaped = false;
    for (const byte of bytes) {
        if (quoted) {
            if (escaped) escaped = false;
            else if (byte === 92) escaped = true;
            else if (byte === 34) quoted = false;
        } else if (byte === 34) quoted = true;
        else if (byte === 91 || byte === 123) {
            if (++depth > limits.jsonDepth) throw new PPPError("JSON attachment exceeds its nesting limit.");
        } else if (byte === 93 || byte === 125) {
            if (--depth < 0) throw new PPPError("Invalid JSON attachment.");
        }
    }

    try {
        const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        const result = object(JSON.parse(text));
        if (result) {
            rejectDuplicateKeys(text);
            return result;
        }
    } catch (error) {
        if (error instanceof PPPError) throw error;
        throw new PPPError("Invalid JSON attachment.");
    }
    throw new PPPError("Expected an object in the JSON attachment.");
}

function readXMP(raw: string, limit: number): { marked: boolean; major: string | undefined } {
    if (raw.length > limit) throw new PPPError("XMP exceeds its size limit.");
    const types = new Set<string>();
    const majors = new Set<string>();
    let current: { depth: number; values: Set<string>; text: string } | undefined;
    let depth = 0;
    const property = (uri: string, name: string) => {
        if (uri !== NAMESPACE) return undefined;
        if (name === "DocumentType") return types;
        if (name === "SchemaVersion") return majors;
        return undefined;
    };
    const parser = new SaxesParser({ xmlns: true });
    parser.on("doctype", () => { throw new PPPError("XMP document type declarations are unsupported."); });
    parser.on("opentag", tag => {
        depth += 1;
        const values = property(tag.uri, tag.local);
        if (values) {
            if (current) throw new PPPError("Nested PPP XMP properties.");
            current = { depth, values, text: "" };
        }
        for (const attr of Object.values(tag.attributes)) {
            property(attr.uri, attr.local)?.add(attr.value.trim());
        }
    });
    const appendText = (text: string) => { if (current) current.text += text; };
    parser.on("text", appendText);
    parser.on("cdata", appendText);
    parser.on("closetag", () => {
        if (current?.depth === depth) {
            current.values.add(current.text.trim());
            current = undefined;
        }
        depth -= 1;
    });
    try {
        parser.write(raw).close();
    } catch (error) {
        if (error instanceof PPPError) throw error;
        throw new PPPError("Invalid XMP metadata.", { cause: error });
    }
    if (types.size > 1 || majors.size > 1) throw new PPPError("Conflicting PPP XMP properties.");
    return { marked: types.has("PATIENT-DOCUMENT"), major: majors.values().next().value };
}

async function digest(entry: JsonObject | undefined, bytes: Uint8Array<ArrayBuffer>): Promise<DigestStatus> {
    if (!entry || !Object.hasOwn(entry, "sha256")) return "unchecked";
    const expected = entry.sha256;
    if (typeof expected !== "string" || !/^[a-f0-9]{64}$/.test(expected)) return "malformed";
    const actual = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const hex = Array.from(actual, byte => byte.toString(16).padStart(2, "0")).join("");
    return hex === expected ? "match" : "mismatch";
}

function hasRedactionLabel(bundle: JsonObject): boolean {
    const security = object(bundle.meta)?.security;
    return Array.isArray(security) && security.some(value => {
        const code = object(value);
        return code?.system === SECURITY_SYSTEM && (code.code === "REDACTED" || code.code === "PSEUDED");
    });
}

async function readRecord(
    count: number,
    xmp: ReturnType<typeof readXMP> | undefined,
    attachment: (name: string) => Promise<Uint8Array | undefined>,
    limits: Limits,
): Promise<PatientPDF> {
    if (count > limits.attachmentCount) throw new PPPError("PDF exceeds its attachment count limit.");
    const manifestBytes = await attachment(MANIFEST);
    if (!manifestBytes) {
        if (xmp?.marked || await attachment(DATA) || await attachment(REDACTION)) {
            throw new PPPError("Missing PPP manifest.");
        }
        throw new NotPatientPDFError();
    }
    const manifest = jsonObject(manifestBytes, limits);
    const major = manifest.schemaVersion;
    if (typeof major !== "number" || !Number.isSafeInteger(major) || major < 1) {
        throw new PPPError("Invalid PPP format major.");
    }
    if (xmp?.major !== undefined && xmp.major !== String(major)) {
        throw new PPPError("PPP manifest and XMP majors disagree.");
    }
    if (major !== FORMAT_MAJOR) throw new PPPError(`Unsupported PPP format major: ${major}.`);

    const content = await attachment(DATA);
    if (!content) throw new PPPError("Missing PPP data attachment.");
    const bundle = jsonObject(content, limits);
    const dataBytes = new Uint8Array(content);
    if (bundle.resourceType !== "Bundle") throw new PPPError("The data attachment is not a FHIR Bundle.");
    const redactionInfo = object(manifest.redaction);
    const redactionBytes = await attachment(REDACTION);
    const redacted = redactionInfo?.style !== "original" || hasRedactionLabel(bundle) || !!redactionBytes;
    const redaction = redactionBytes ? jsonObject(redactionBytes, limits) : null;
    return {
        major, manifest, bundle, dataBytes, redaction, redacted, attachmentCount: count,
        dataDigest: await digest(object(manifest.data), dataBytes),
        redactionDigest: redactionBytes ? await digest(redactionInfo, new Uint8Array(redactionBytes))
            : redacted ? "missing" : "not-applicable",
    };
}

/** Extract the defined PPP 1 JSON attachments. Does not validate PDF/A or FHIR. */
export async function readPPP(bytes: Uint8Array, options: ReadOptions = {}): Promise<PatientPDF> {
    const limits = { ...defaults, ...options.limits };
    if (Object.values(limits).some(value => !Number.isSafeInteger(value) || value <= 0)) {
        throw new PPPError("Read limits must be positive integers.");
    }
    if (bytes.byteLength > limits.pdfBytes) throw new PPPError("PDF exceeds its file size limit.");

    if (options.qpdf) {
        try {
            const container = await extractBounded(options.qpdf, bytes, limits.attachmentCount,
                limits.jsonBytes, limits.xmpCharacters);
            const raw = container.xmp && new TextDecoder("utf-8", { fatal: true }).decode(container.xmp);
            const xmp = typeof raw === "string" ? readXMP(raw, limits.xmpCharacters) : undefined;
            return await readRecord(container.count, xmp, async name => container.attachments.get(name), limits);
        } catch (error) {
            if (error instanceof PPPError) throw error;
            throw new PPPError("Could not read bounded PDF.", { cause: error });
        }
    }

    if (options.trustedPDFJS !== true) {
        throw new PPPError("Supply the bounded qpdf reader, or explicitly opt in to PDF.js for a trusted PDF.");
    }

    // PDF.js can transfer the backing buffer to its worker. Keep the caller's bytes intact.
    const task = getDocument({
        data: new Uint8Array(bytes),
        stopAtErrors: true,
        useSystemFonts: false,
        worker: options.worker,
        password: "",
    });
    try {
        const pdf = await task.promise;
        const metadata = await pdf.getMetadata();
        const raw = metadata.metadata?.getRaw();
        const xmp = typeof raw === "string" ? readXMP(raw, limits.xmpCharacters) : undefined;
        const attachments = await pdf.getAttachments();
        const count = attachments?.size ?? 0;
        return await readRecord(count, xmp,
            async name => attachments?.has(name) ? (await pdf.getAttachmentContent(name)) ?? undefined : undefined, limits);
    } catch (error) {
        if (error instanceof PPPError) throw error;
        throw new PPPError("Could not read the PDF.", { cause: error });
    } finally {
        await task.destroy();
    }
}

export { writeOriginalPPP, type OriginalShare, type WriterRuntime } from "./writer.js";
export type { QPDFModule } from "./assemble.js";

export { SHARING_REASON_URL, sharingReason, withSharingReason } from "./sharing-reason.js";
export { HandlingReviewRequired } from "./redact-record.js";
export { writeRedactedPPP, type RedactedShare, type RedactedWriterRuntime } from "./redacted-writer.js";
export { type IdentifyingCategory, type RedactionStyle } from "./redact-text.js";
export { type SourcePageEvidence, type SourceWord } from "./source-text.js";
export { createPDFSourceOCR, type PDFSourceOCROptions, type SourcePDFRecognizer } from "./source-ocr.js";
