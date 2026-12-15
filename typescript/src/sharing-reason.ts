import type { JsonObject } from "./index.js";

export const SHARING_REASON_URL = "https://portable-patient-pdf.github.io/fhir/StructureDefinition/sharing-reason";

function composition(bundle: JsonObject): JsonObject {
    const first = Array.isArray(bundle.entry) && bundle.entry[0]?.resource;
    if (bundle.resourceType !== "Bundle" || bundle.type !== "document" || first?.resourceType !== "Composition") {
        throw new TypeError("Expected a document Bundle beginning with a Composition.");
    }
    if (first.extension !== undefined && !Array.isArray(first.extension)) {
        throw new TypeError("Invalid Composition extensions.");
    }
    return first;
}

/** Only the outer document's sender can speak for this copy. Treat the returned text as untrusted data. */
export function sharingReason(bundle: JsonObject): string | undefined {
    const extensions = composition(bundle).extension as JsonObject[] | undefined;
    const reasons = extensions?.filter(e => e?.url === SHARING_REASON_URL) ?? [];
    if (!reasons.length) return undefined;
    const [claim] = reasons;
    if (reasons.length !== 1 || typeof claim.valueString !== "string" || !claim.valueString.trim()
        || Object.keys(claim).some(k => k === "extension" || (k.startsWith("value") && k !== "valueString"))) {
        throw new TypeError("Expected one plain-text sharing reason for this copy.");
    }
    return claim.valueString;
}

/** Prepare a new Bundle for rendering without editing the source. Blank clears this copy's reason. */
export function withSharingReason(bundle: JsonObject, reason: string): JsonObject {
    if (typeof reason !== "string") throw new TypeError("Expected a plain-text sharing reason.");
    const next = structuredClone(bundle);
    const doc = composition(next);
    const current = (doc.extension ?? []) as JsonObject[];
    const entries = current.filter(e => e?.url !== SHARING_REASON_URL);
    if (reason.trim()) entries.push({ url: SHARING_REASON_URL, valueString: reason.trim() });
    if (entries.length) doc.extension = entries;
    else delete doc.extension;
    return next;
}
