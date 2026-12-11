import validateManifest from "./generated/manifest.mjs";
import { assemblePreparedPDF } from "./assemble.js";
import { auditRedactedPDF } from "./audit-pdf.js";
import { DATA, FORMAT_MAJOR, MANIFEST, REDACTION, SPEC_URL } from "./format.js";
import type { JsonObject } from "./index.js";
import { collectProtectedEntries } from "./protected-values.js";
import { redactStructuredRecord } from "./redact-record.js";
import { createTextRedactor, type RedactionStyle } from "./redact-text.js";
import { stableJSON, type OriginalShare, type WriterRuntime } from "./writer.js";
import { buildXMP } from "./xmp.js";

type UnattachedShare = Omit<OriginalShare, "pages" | "sources" | "generatedAt">;

export interface RedactedShare extends UnattachedShare {
    style: RedactionStyle;
    aliases?: Readonly<Record<string, string>>;
    sources?: readonly {
        resource: string;
        pageCount: number;
        filename: string;
        digests: readonly string[];
        carriage: "cited-only" | "not-shown";
    }[];
    /** Receives only regenerated data and safe source labels. */
    render(input: {
        title: string; bundle: JsonObject; style: RedactionStyle; notice: string;
        sources: readonly { resource: string; label: string; carriage: "cited-only" | "not-shown" }[];
    }): Promise<Uint8Array | { pages: Uint8Array; sourceNotices: Record<string, { firstPage: number; lastPage: number }> }>;
}

async function sha256(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
    return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)),
        byte => byte.toString(16).padStart(2, "0")).join("");
}

let lastExportTime = 0;
function nextExportTimestamp(): string {
    // Never carry a date supplied by the original share or record. Keep
    // exports distinct within a runtime even when the wall clock repeats.
    lastExportTime = Math.max(Date.now(), lastExportTime + 1);
    return new Date(lastExportTime).toISOString();
}

/** Experimental regenerated-text path. Sources may be cited or shown as disclosure notices. */
export async function writeRedactedPPP(input: RedactedShare, runtime: WriterRuntime): Promise<Uint8Array<ArrayBuffer>> {
    if (typeof runtime.validateOutput !== "function") throw new TypeError("An output validator is required.");
    const original = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(input.fhir)) as JsonObject;
    const sources = structuredClone(input.sources ?? []);
    const originalRefs = Array.isArray(original.entry)
        ? original.entry.filter(row => row?.resource?.resourceType === "DocumentReference").map(row => row.fullUrl)
        : [];
    const declared = new Set(sources.map(source => source.resource));
    if (declared.size !== sources.length || originalRefs.length !== sources.length
        || originalRefs.some(resource => !declared.has(resource))
        || sources.some(source => source.carriage !== "cited-only" && source.carriage !== "not-shown")) {
        throw new TypeError("Declare each source as cited-only or not-shown.");
    }
    const protectedEntries = collectProtectedEntries(original);
    const known = collectProtectedEntries(original, sources).map(entry => entry.text);
    if (!known.length) throw new TypeError("The original record does not provide any known identifying values.");
    const style = input.style;
    const aliases = input.aliases;
    const redact = createTextRedactor(style, protectedEntries.map(entry => ({
        ...entry, alias: aliases && Object.hasOwn(aliases, entry.text) ? aliases[entry.text] : undefined,
    })));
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
    const safeSources = sources.map(source => {
        const resource = addresses.get(source.resource)!;
        const label = String(rows.find(row => row.fullUrl === resource)?.resource.description);
        return { resource, label, carriage: source.carriage };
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
        if ((source.carriage === "not-shown") !== !!span || (span && span.firstPage > span.lastPage)) {
            throw new TypeError("Source notice spans must match the declared carriage.");
        }
        return { index, resource: source.resource, carriage: source.carriage, pageCount: sources[index].pageCount,
            firstPage: span?.firstPage, lastPage: span?.lastPage };
    });
    if (Object.keys(spans).length !== sourceDocuments.filter(source => source.carriage === "not-shown").length) {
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
        pages, xmp, iccProfile, title, creator, producer, minimumPageCount: 1,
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
    const hits = await auditRedactedPDF(output, known, runtime.qpdf, undefined, sources.flatMap(source => source.digests));
    if (hits.length) throw new Error(`Redaction audit failed on: ${hits.join(", ")}.`);
    await runtime.validateOutput(output.slice());
    return output;
}
