import validateManifest from "./generated/manifest.mjs";
import { assemblePreparedPDF } from "./assemble.js";
import { auditRedactedPDF } from "./audit-pdf.js";
import { DATA, FORMAT_MAJOR, MANIFEST, REDACTION, SPEC_URL } from "./format.js";
import type { JsonObject } from "./index.js";
import { collectProtectedEntries, collectProtectedValues } from "./protected-values.js";
import { redactStructuredRecord } from "./redact-record.js";
import { createTextRedactor, type IdentifyingCategory, type RedactionStyle } from "./redact-text.js";
import { stableJSON, type OriginalShare, type WriterRuntime } from "./writer.js";
import { verifiedSourceText, type SourcePageEvidence } from "./source-text.js";
import type { SourcePDFRecognizer } from "./source-ocr.js";
import { buildXMP } from "./xmp.js";

type UnattachedShare = Omit<OriginalShare, "pages" | "sources" | "generatedAt">;

export interface RedactedShare extends UnattachedShare {
    style: RedactionStyle;
    aliases?: Readonly<Record<string, string>>;
    /** Additional identifying text to transform and check for in the final PDF. */
    additionalProtectedValues?: readonly { text: string; category: IdentifyingCategory }[];
    sources?: readonly {
        resource: string;
        pageCount: number;
        filename: string;
        digests: readonly string[];
        carriage: "cited-only" | "not-shown" | "text-only";
        evidence?: readonly SourcePageEvidence[];
        /** Original bytes for local OCR. Supply either this or precomputed evidence. */
        pdf?: Uint8Array<ArrayBuffer>;
    }[];
    /** Receives only regenerated data, safe source labels, and redacted text inputs. */
    render(input: {
        title: string; bundle: JsonObject; style: RedactionStyle; notice: string;
        sources: readonly { resource: string; label: string; carriage: "cited-only" | "not-shown" | "text-only"; text?: readonly string[] }[];
    }): Promise<Uint8Array | { pages: Uint8Array; sourceNotices: Record<string, { firstPage: number; lastPage: number }> }>;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        byte => byte.toString(16).padStart(2, "0")).join("");
}

interface SourceFingerprints {
    sha1: string;
    sha256: string;
    forms: string[];
}

async function fingerprints(bytes: Uint8Array<ArrayBuffer>): Promise<SourceFingerprints> {
    const [sha1Bytes, sha256Bytes] = await Promise.all([
        crypto.subtle.digest("SHA-1", bytes), crypto.subtle.digest("SHA-256", bytes),
    ]);
    const hex = (bytes: ArrayBuffer) => Array.from(new Uint8Array(bytes),
        byte => byte.toString(16).padStart(2, "0")).join("");
    const base64 = (bytes: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(bytes)));
    const sha1 = base64(sha1Bytes);
    const sha256 = hex(sha256Bytes);
    return { sha1, sha256, forms: [sha1, hex(sha1Bytes), sha256, base64(sha256Bytes)] };
}

/** Require an independently recorded digest before linking OCR to a citation. */
function matchesSourcePDF(fingerprints: SourceFingerprints, digests: readonly string[], document?: JsonObject): boolean {
    if (!Array.isArray(document?.content) || document.content.length !== 1) return false;
    const hash = document.content[0]?.attachment?.hash;
    if (hash !== undefined && hash !== fingerprints.sha1) return false;
    const expected = digests.map(digest => digest.toLowerCase().replace(/^sha256:/u, ""))
        .filter(digest => /^[0-9a-f]{64}$/u.test(digest));
    if (expected.length) return expected.includes(fingerprints.sha256);
    return typeof hash === "string";
}

let lastExportTime = 0;
function nextExportTimestamp(): string {
    // Never carry a date supplied by the original share or record. Keep
    // exports distinct within a runtime even when the wall clock repeats.
    lastExportTime = Math.max(Date.now(), lastExportTime + 1);
    return new Date(lastExportTime).toISOString();
}

export interface RedactedWriterRuntime extends WriterRuntime {
    /** Recognizes original source bytes locally when text carriage is requested. */
    recognizeSourcePDF?: SourcePDFRecognizer;
}

/** Regenerates redacted output from structured data and verified source text. */
export async function writeRedactedPPP(input: RedactedShare, runtime: RedactedWriterRuntime): Promise<Uint8Array<ArrayBuffer>> {
    if (typeof runtime.validateOutput !== "function") throw new TypeError("An output validator is required.");
    const original = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(input.fhir)) as JsonObject;
    const sources = structuredClone(input.sources ?? []);
    const originals = Array.isArray(original.entry)
        ? original.entry.filter(row => row?.resource?.resourceType === "DocumentReference")
        : [];
    const originalDocs = new Map<string, JsonObject>(originals.map(row => [row.fullUrl, row.resource]));
    const declared = new Set(sources.map(source => source.resource));
    if (declared.size !== sources.length || originals.length !== sources.length
        || originalDocs.size !== sources.length || [...originalDocs.keys()].some(resource => !declared.has(resource))
        || sources.some(source => !["cited-only", "not-shown", "text-only"].includes(source.carriage)
            || (source.pdf !== undefined && source.evidence !== undefined))) {
        throw new TypeError("Declare a valid redacted carriage for each source.");
    }
    const protectedByText = new Map(collectProtectedEntries(original).map(entry => [entry.text, entry]));
    for (const entry of input.additionalProtectedValues ?? []) {
        const text = entry.text.trim();
        if (!text) throw new TypeError("Additional identifying values must contain text.");
        if (!protectedByText.has(text)) protectedByText.set(text, { text, category: entry.category });
    }
    const protectedEntries = [...protectedByText.values()];
    const known = [...new Set([...collectProtectedValues(original, sources), ...protectedByText.keys()])];
    if (!known.length) throw new TypeError("The original record does not provide any known identifying values.");
    const style = input.style;
    const aliases = input.aliases && structuredClone(input.aliases);
    const aliasFor = (text: string) => aliases && Object.hasOwn(aliases, text) ? aliases[text] : undefined;
    const redact = createTextRedactor(style, protectedEntries.map(entry => ({ ...entry, alias: aliasFor(entry.text) })));
    const nameParts = protectedEntries.filter(entry => entry.category === "patient_name").map(entry => entry.text);
    const generatedAt = nextExportTimestamp();
    const title = redact(input.title);
    const creator = redact(input.generator.app);
    const producer = `${creator} PPP ${redact(input.generator.rendererVersion)}`;
    const generator = { ...structuredClone(input.generator), app: creator };
    const audience = { ...structuredClone(input.audience),
        displayName: redact(input.audience.displayName), description: redact(input.audience.description) };
    const composition = structuredClone(input.composition);
    const iccProfile = new Uint8Array(input.iccProfile);
    const citations = structuredClone(input.provenance ?? []);
    const xmp = buildXMP({ title, generatedAt, creator, producer, level: "B", includesRedaction: true });
    const { bundle, addresses, patientRef } = redactStructuredRecord(original, redact, style, generatedAt);
    const rows = bundle.entry as { fullUrl: string; resource: JsonObject }[];
    const sourceDigests = sources.flatMap(source => source.digests);
    const sourceEvidence: { verified: ReturnType<typeof verifiedSourceText>; hasScan?: boolean }[] = [];
    for (const source of sources) {
        let pages = source.evidence;
        if (source.carriage === "text-only" && source.pdf) {
            const actual = await fingerprints(source.pdf);
            sourceDigests.push(...actual.forms);
            known.push(...actual.forms);
            if (runtime.recognizeSourcePDF && matchesSourcePDF(actual, source.digests, originalDocs.get(source.resource))) {
                try {
                    pages = await runtime.recognizeSourcePDF(source.pdf, source.pageCount);
                } catch {
                    pages = undefined;
                }
            }
        }
        const verified = source.carriage === "text-only" && pages
            ? verifiedSourceText(pages, source.pageCount, nameParts, source.pdf !== undefined)
            : undefined;
        sourceEvidence.push({ verified, hasScan: pages?.some(page => page.layer === undefined) });
    }
    const safeSources = sources.map((source, index) => {
        const resource = addresses.get(source.resource)!;
        const label = String(rows.find(row => row.fullUrl === resource)?.resource.description);
        const { verified } = sourceEvidence[index];
        if (source.carriage !== "text-only") return { resource, label, carriage: source.carriage };
        const unavailable = { resource, label, carriage: "not-shown" as const };
        if (!verified) return unavailable;
        for (const finding of verified.findings) known.push(finding.text);
        if (style === "aliased" && verified.findings.some(finding => !aliasFor(finding.text))) return unavailable;
        const merged = new Map(protectedEntries.map(entry => [entry.text, entry]));
        for (const finding of verified.findings) if (!merged.has(finding.text)) merged.set(finding.text, finding);
        try {
            const redactSource = createTextRedactor(style, [...merged.values()].map(entry => ({ ...entry, alias: aliasFor(entry.text) })));
            return { resource, label, carriage: "text-only" as const, text: verified.text.map(redactSource) };
        } catch (error) {
            if (error instanceof TypeError) return unavailable;
            throw error;
        }
    });
    const provenance = citations.map(citation => {
        const resource = addresses.get(citation.resource);
        const source = sources[citation.sourceDocumentIndex];
        if (!resource || !source || (citation.pageNumber !== undefined && citation.pageNumber > source.pageCount)) {
            throw new TypeError("The provenance must identify an existing resource and source page.");
        }
        return { ...citation, resource };
    });
    const manifestID = crypto.randomUUID().replaceAll("-", "");
    const document = new TextEncoder().encode(stableJSON(bundle));
    const redaction = new TextEncoder().encode(stableJSON({
        version: "1", id: manifestID, patientRef, style,
        aliasIntegrity: "complete", timestamp: new Date(generatedAt).toISOString(),
    }));
    const notice = `Redaction style: ${style}. Some ordinary words may also be marked if they match identifying text.`;
    const rendered = await input.render({ title, bundle: structuredClone(bundle), style, notice, sources: structuredClone(safeSources) });
    const pages = new Uint8Array(rendered instanceof Uint8Array ? rendered : rendered.pages);
    const spans = rendered instanceof Uint8Array ? {} : rendered.sourceNotices;
    const sourceDocuments = safeSources.map((source, index) => {
        const span = Object.hasOwn(spans, source.resource) ? spans[source.resource] : undefined;
        if ((source.carriage !== "cited-only") !== !!span || (span && span.firstPage > span.lastPage)) {
            throw new TypeError("Source notice spans must match the declared carriage.");
        }
        return { index, resource: source.resource, carriage: source.carriage, pageCount: sources[index].pageCount,
            firstPage: span?.firstPage, lastPage: span?.lastPage };
    });
    if (Object.keys(spans).length !== sourceDocuments.filter(source => source.carriage !== "cited-only").length) {
        throw new TypeError("The renderer returned an undeclared notice span.");
    }
    const manifest = {
        schemaVersion: FORMAT_MAJOR,
        format: { name: "Portable Patient PDF", spec: SPEC_URL },
        generator, audience, composition, generatedAt,
        sourceDocuments, provenance,
        data: {
            profile: "http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips",
            profileVersion: "2.0.1", deviations: "redaction", sha256: await sha256(document),
        },
        redaction: { style, manifestFileName: REDACTION, sha256: await sha256(redaction) },
    };
    const serialized = stableJSON(manifest);
    if (!validateManifest(JSON.parse(serialized))) throw new TypeError("Writer inputs do not match the PPP 1 manifest schema.");
    const output = await assemblePreparedPDF(runtime.qpdf, {
        pages, xmp, iccProfile, title, creator, producer,
        minimumPageCount: sourceDocuments.reduce((max, source) => Math.max(max, source.lastPage ?? 0), 1),
        pdfDate: "D:" + generatedAt.slice(0, 19).replace(/\D/g, "") + "Z",
        attachments: [
            { name: DATA, bytes: document, contentType: "application/fhir+json", relationship: "Data",
                description: "Health record as an HL7 FHIR R4 document" },
            { name: MANIFEST, bytes: new TextEncoder().encode(serialized), contentType: "application/json",
                relationship: "Supplement", description: "What this PDF contains and where each value came from" },
            { name: REDACTION, bytes: redaction, contentType: "application/json", relationship: "Supplement",
                description: "How this PDF was redacted" },
        ],
    });
    const hasScanText = safeSources.some((source, index) => source.carriage === "text-only"
        && sourceEvidence[index].hasScan);
    const hits = await auditRedactedPDF(output, known, runtime.qpdf, undefined,
        sourceDigests, hasScanText ? nameParts : []);
    if (hits.length) throw new Error(`Redaction audit failed on: ${hits.join(", ")}.`);
    await runtime.validateOutput(output.slice());
    return output;
}
