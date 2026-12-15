import { sharingReason } from "./sharing-reason.js";
import validateManifest from "./generated/manifest.mjs";
import { assemblePreparedPDF, type QPDFModule } from "./assemble.js";
import { DATA, FORMAT_MAJOR, MANIFEST, SPEC_URL } from "./format.js";
import { buildXMP } from "./xmp.js";

const IPS_PROFILE = "http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips";
const sourceTypes = {
    pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", tiff: "image/tiff",
    heic: "image/heic", txt: "text/plain", xml: "application/xml", json: "application/fhir+json",
} as const;

interface Source {
    resource: string;
    pageCount: number;
    pages?: { firstPage: number; lastPage: number };
    attachment?: { extension: keyof typeof sourceTypes; bytes: Uint8Array };
}

export interface OriginalShare {
    /** Prepared pages carrying the format notice and any inline source pages. */
    pages: Uint8Array;
    /** The exact UTF-8 bytes of an IPS FHIR R4 document. */
    fhir: Uint8Array;
    iccProfile: Uint8Array;
    title: string;
    generatedAt: string;
    generator: { app: string; platform: string; appVersion: string; rendererVersion: string };
    audience: { id: string; displayName: string; description: string };
    composition: {
        label: "full-record" | "this-share" | "custom";
        groups: readonly { id: string; state: "omitted" | "embedded" | "printed"; printedCount?: number }[];
    };
    sources?: readonly Source[];
    provenance?: readonly {
        resource: string;
        sourceDocumentIndex: number;
        pageNumber?: number;
        boundingBox?: { x: number; y: number; width: number; height: number };
    }[];
}

export interface WriterRuntime {
    qpdf: QPDFModule;
    /** Reject on any final PDF/A-3b or share-specific validation failure. */
    validateOutput(pdf: Uint8Array<ArrayBuffer>): Promise<void>;
}

function object(value: unknown): Record<string, unknown> | undefined {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? value as Record<string, unknown> : undefined;
}

export function stableJSON(value: unknown): string {
    if (Array.isArray(value)) return `[${value.map(stableJSON).join(",")}]`;
    const map = object(value);
    if (!map) return JSON.stringify(value);
    return `{${Object.keys(map).sort().filter(key => map[key] !== undefined)
        .map(key => `${JSON.stringify(key)}:${stableJSON(map[key])}`).join(",")}}`;
}

function fhirEntries(bytes: Uint8Array): Map<string, Record<string, unknown>> {
    const bundle = object(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    const entries = bundle?.entry;
    const labels = object(bundle?.meta)?.security;
    if (Array.isArray(labels) && labels.some(value => {
        const label = object(value);
        return label?.system === "http://terminology.hl7.org/CodeSystem/v3-ObservationValue"
            && (label.code === "REDACTED" || label.code === "PSEUDED");
    })) throw new TypeError("An original share cannot carry a redacted FHIR Bundle.");
    if (bundle?.resourceType !== "Bundle" || bundle.type !== "document" || !Array.isArray(entries)
        || object(object(entries[0])?.resource)?.resourceType !== "Composition") {
        throw new TypeError("Expected an IPS document Bundle beginning with a Composition.");
    }
    sharingReason(bundle); // Reject contradictory or malformed reasons before assembling pages.
    const byURL = new Map<string, Record<string, unknown>>();
    for (const value of entries) {
        const entry = object(value);
        const url = entry?.fullUrl;
        const resource = object(entry?.resource);
        if (typeof url !== "string" || !/^urn:uuid:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(url)
            || !resource || byURL.has(url)) {
            throw new TypeError("Expected unique lowercase UUID addresses in the FHIR Bundle.");
        }
        byURL.set(url, resource);
    }
    return byURL;
}

/** Write an original-style PPP 1 from structured data and prepared pages. */
export async function writeOriginalPPP(input: OriginalShare, runtime: WriterRuntime): Promise<Uint8Array<ArrayBuffer>> {
    if (typeof runtime.validateOutput !== "function") {
        throw new TypeError("An output validator is required.");
    }
    const fhir = new Uint8Array(input.fhir);
    const pages = new Uint8Array(input.pages);
    const iccProfile = new Uint8Array(input.iccProfile);
    const generatedAt = input.generatedAt;
    const creator = input.generator.app;
    const producer = `${creator} PPP ${input.generator.rendererVersion}`;
    const title = input.title;
    if (typeof title !== "string" || !title.trim() || title.trim() === "Portable Patient PDF") {
        throw new TypeError("Provide a title for the reader.");
    }
    const xmp = buildXMP({ title, generatedAt, creator, producer, level: "B", includesRedaction: false });
    const entries = fhirEntries(fhir);
    const seen = new Set<string>();
    const sources = (input.sources ?? []).map((source, index) => {
        const reference = entries.get(source.resource);
        if (seen.has(source.resource) || reference?.resourceType !== "DocumentReference") {
            throw new TypeError("Each source must identify a distinct FHIR DocumentReference.");
        }
        seen.add(source.resource);
        const name = source.attachment ? `source-${index + 1}.${source.attachment.extension}` : undefined;
        const content = reference.content;
        const attachment = Array.isArray(content) && content.length === 1 ? object(object(content[0])?.attachment) : undefined;
        if (!attachment || attachment.data !== undefined || attachment.url !== name
            || (!name && attachment.hash !== undefined)) {
            throw new TypeError("The FHIR attachment must reference the generated name and must not contain inline bytes.");
        }
        const span = source.pages;
        if (span && span.lastPage - span.firstPage + 1 !== source.pageCount) {
            throw new TypeError("The source page span must contain exactly its page count.");
        }
        const attachmentBytes = source.attachment ? new Uint8Array(source.attachment.bytes) : undefined;
        const contentType = source.attachment && Object.hasOwn(sourceTypes, source.attachment.extension)
            ? sourceTypes[source.attachment.extension] : undefined;
        if (attachmentBytes && (!contentType || attachment.contentType !== contentType || !attachmentBytes.length)) {
            throw new TypeError("The FHIR content type must match a supported source type.");
        }
        return {
            entry: {
                index, resource: source.resource, pageCount: source.pageCount,
                carriage: span ? (name ? "pages-and-attachment" : "pages-only") : (name ? "attachment-only" : "cited-only"),
                attachmentName: name, firstPage: span?.firstPage, lastPage: span?.lastPage,
            },
            attachmentBytes, contentType, hash: attachment.hash,
        };
    });
    for (const [url, resource] of entries) {
        if (resource.resourceType === "DocumentReference" && !seen.has(url)) {
            const content = resource.content;
            if (Array.isArray(content) && content.some(value => {
                const attachment = object(object(value)?.attachment);
                return attachment?.url !== undefined || attachment?.data !== undefined;
            })) throw new TypeError("A DocumentReference points at an undeclared source.");
        }
    }
    const provenance = structuredClone(input.provenance ?? []);
    for (const citation of provenance) {
        const source = sources[citation.sourceDocumentIndex];
        if (!entries.has(citation.resource) || !source
            || (citation.pageNumber !== undefined && citation.pageNumber > source.entry.pageCount)) {
            throw new TypeError("The provenance must identify an existing resource and source page.");
        }
    }
    const audience = structuredClone(input.audience);
    const generator = structuredClone(input.generator);
    const composition = structuredClone(input.composition);
    const attachedSources = await Promise.all(sources.flatMap(source => {
        const { attachmentBytes, contentType, entry, hash } = source;
        if (!attachmentBytes || !contentType || !entry.attachmentName) return [];
        const name = entry.attachmentName;
        return [(async () => {
            const sha1 = new Uint8Array(await crypto.subtle.digest("SHA-1", attachmentBytes));
            if (hash !== btoa(String.fromCharCode(...sha1))) {
                throw new TypeError("The FHIR SHA-1 must match the original attachment bytes.");
            }
            return { name, contentType, bytes: attachmentBytes, relationship: "Source" as const,
                description: "Original record" };
        })()];
    }));
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", fhir));
    const sha256 = Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join("");
    const manifest = {
        schemaVersion: FORMAT_MAJOR,
        format: { name: "Portable Patient PDF", spec: SPEC_URL },
        generator, audience, generatedAt, composition, provenance,
        data: { profile: IPS_PROFILE, profileVersion: "2.0.1", deviations: "none", sha256 },
        redaction: { style: "original" },
        sourceDocuments: sources.map(source => source.entry),
    };
    const serialized = stableJSON(manifest);
    if (!validateManifest(JSON.parse(serialized))) {
        throw new TypeError("Writer inputs do not match the PPP 1 manifest schema.");
    }
    const output = await assemblePreparedPDF(runtime.qpdf, {
        pages, iccProfile, title, creator, producer, xmp,
        minimumPageCount: Math.max(1, ...sources.map(source => source.entry.lastPage ?? 0)),
        pdfDate: "D:" + generatedAt.slice(0, 19).replace(/\D/g, "") + "Z",
        attachments: [
            { name: DATA, bytes: fhir, contentType: "application/fhir+json",
                relationship: "Data", description: "Health record as an HL7 FHIR R4 document" },
            { name: MANIFEST, bytes: new TextEncoder().encode(serialized), contentType: "application/json",
                relationship: "Supplement", description: "What this PDF contains and where each value came from" },
            ...attachedSources,
        ],
    });
    await runtime.validateOutput(output.slice());
    return output;
}
