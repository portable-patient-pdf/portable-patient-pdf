import { SHARING_REASON_URL, sharingReason } from "./sharing-reason.js";
import { SaxesParser } from "saxes";
import type { JsonObject } from "./index.js";

const r4NullFlavor = "http://hl7.org/fhir/StructureDefinition/data-absent-reason";
const security = "http://terminology.hl7.org/CodeSystem/v3-ObservationValue";
const resourceKinds = new Set([
    "Composition", "Patient", "RelatedPerson", "Practitioner", "PractitionerRole",
    "Organization", "Device", "Condition", "Observation", "Medication",
    "MedicationStatement", "AllergyIntolerance", "Immunization", "Procedure",
    "CareTeam", "Encounter", "DocumentReference", "DiagnosticReport",
    "QuestionnaireResponse", "Goal", "CarePlan", "Provenance",
]);
const omitted = new Set(["identifier", "contained", "extension", "modifierExtension",
    "address", "telecom", "contact", "photo", "data", "hash", "valueBase64Binary", "issued", "lastUpdated",
    "implicitRules", "link", "signature", "__proto__", "constructor", "prototype"]);
const textFields = new Set(["display", "text", "title", "description", "valueString", "conclusion", "patientInstruction", "instruction", "additionalInstruction", "given",
    "family", "prefix", "suffix", "name"]);
const dateString = /^\d{4}-\d{2}(?:-\d{2}(?:T.*)?)?$/;
const masked = () => ({ extension: [{ url: r4NullFlavor, valueCode: "masked" }] });

function object(value: unknown): JsonObject | undefined {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? value as JsonObject : undefined;
}

/** Review the input locally. Never include a source label or identifier in errors. */
export class HandlingReviewRequired extends TypeError {
    override name = "HandlingReviewRequired";
    constructor() {
        super("A source handling label cannot be carried safely. Review the source before redacting.");
    }
}

const confidentiality = "http://terminology.hl7.org/CodeSystem/v3-Confidentiality";
const actCode = "http://terminology.hl7.org/CodeSystem/v3-ActCode";

// Regenerate the export marker separately. Keep supported labels at their
// original scope, never promoting a resource restriction to the whole file.
function securityLabels(meta: unknown): { system: string; code: string }[] {
    const codings = object(meta)?.security;
    if (codings === undefined) return [];
    if (!Array.isArray(codings)) throw new HandlingReviewRequired();
    const labels = new Map<string, { system: string; code: string }>();
    for (const coding of codings) {
        const { system, code } = object(coding) ?? {};
        if (system === security && (code === "REDACTED" || code === "PSEUDED")) continue;
        if ((system === security && (code === "PATAST" || code === "AIAST")) ||
            (system === confidentiality && (code === "N" || code === "R" || code === "V")) ||
            (system === actCode && code === "NOREUSE")) {
            // Do not copy free text, identifiers, extensions, versions or display names.
            labels.set(system + "|" + code, { system, code });
        } else {
            throw new HandlingReviewRequired();
        }
    }
    return [...labels.values()];
}

function narrative(value: unknown): boolean {
    const node = object(value);
    return typeof node?.div === "string" && typeof node.status === "string";
}

function plainNarrative(value: string, redact: (text: string) => string): JsonObject {
    const parser = new SaxesParser({ xmlns: true });
    const text: string[] = [];
    parser.on("doctype", () => { throw new TypeError("Unsupported FHIR narrative declaration."); });
    parser.on("text", value => text.push(value));
    parser.on("cdata", value => text.push(value));
    parser.on("closetag", tag => {
        if (["p", "div", "br", "li", "td", "tr", "h1", "h2", "h3"].includes(tag.local)) text.push(" ");
    });
    parser.write(value).close();
    const rendered = redact(text.join("").replace(/\s+/gu, " ").trim() || "No narrative text.")
        .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    return { status: "generated", div: `<div xmlns="http://www.w3.org/1999/xhtml">${rendered}</div>` };
}

/** Regenerate IDs and remove unsupported opaque fields before any page rendering. */
export function redactStructuredRecord(
    original: JsonObject,
    redact: (text: string) => string,
    style: "blocked" | "labeled" | "aliased",
    generatedAt: string,
): { bundle: JsonObject; addresses: Map<string, string>; patientRef: string } {
    if (original.resourceType !== "Bundle" || original.type !== "document" || !Array.isArray(original.entry)) {
        throw new TypeError("Expected an IPS document Bundle.");
    }
    const bundleLabels = securityLabels(original.meta);
    const reason = sharingReason(original);
    const rows = original.entry.map(value => {
        const entry = object(value);
        const resource = object(entry?.resource);
        if (typeof entry?.fullUrl !== "string" || !resource || typeof resource.resourceType !== "string"
            || !resourceKinds.has(resource.resourceType)) throw new TypeError("Unsupported resource in redacted share.");
        if (Array.isArray(resource.contained) && resource.contained.length) {
            throw new TypeError("Contained resources require explicit redaction support.");
        }
        return { fullUrl: entry.fullUrl, resource };
    });
    if (rows[0]?.resource.resourceType !== "Composition") throw new TypeError("Expected a leading Composition.");
    const addresses = new Map<string, string>();
    for (const row of rows) {
        if (addresses.has(row.fullUrl)) throw new TypeError("Duplicate FHIR address.");
        addresses.set(row.fullUrl, "urn:uuid:" + crypto.randomUUID());
    }
    const patients = rows.filter(row => row.resource.resourceType === "Patient");
    if (patients.length !== 1) throw new TypeError("Expected exactly one Patient.");
    const patientRef = addresses.get(patients[0].fullUrl)!.slice("urn:uuid:".length);

    // Record surviving links during the same traversal that remaps references.
    const links = new Map<string, Set<string>>();
    let outgoing: Set<string>;
    function walk(value: unknown, key: string, depth: number): unknown {
        if (depth > 64) throw new TypeError("FHIR exceeds the supported nesting limit.");
        if (Array.isArray(value)) return value.map(child => walk(child, key, depth + 1));
        const map = object(value);
        if (map) {
            const result: JsonObject = Object.create(null);
            for (const [field, child] of Object.entries(map)) {
                if (field === "modifierExtension" && !(Array.isArray(child) && child.length === 0)) {
                    throw new TypeError("FHIR modifier extensions require explicit redaction support.");
                }
                if (omitted.has(field) || field.startsWith("_") || field === "id" || field === "div") continue;
                if (field === "text" && narrative(child)) {
                    result[field] = plainNarrative(String(object(child)?.div), redact);
                } else if (field === "reference") {
                    if (typeof child !== "string" || !addresses.has(child)) {
                        throw new TypeError("External and unresolved clinical references require explicit handling.");
                    }
                    const target = addresses.get(child)!;
                    outgoing.add(target);
                    result[field] = target;
                } else if (field === "url" || field === "valueAttachment") {
                    throw new TypeError("Opaque attachments and URLs require explicit redaction handling.");
                } else {
                    result[field] = walk(child, field, depth + 1);
                }
            }
            return result;
        }
        if (typeof value === "string") {
            if (textFields.has(key)) return redact(value);
            if (dateString.test(value)) return value.slice(0, 7);
        }
        return value;
    }

    let sourceIndex = 0;
    const entry = rows.map(({ fullUrl, resource }) => {
        const kind = resource.resourceType;
        const newURL = addresses.get(fullUrl)!;
        outgoing = new Set();
        links.set(newURL, outgoing);
        const safeInput = { ...resource };
        delete safeInput.meta;
        if (kind === "DocumentReference") {
            delete safeInput.author;
            delete safeInput.custodian;
            delete safeInput.date;
            delete safeInput.description;
            delete safeInput.content;
        }
        if (kind === "RelatedPerson") {
            delete safeInput.name;
            delete safeInput.relationship;
        }
        if (kind === "Patient") delete safeInput.birthDate;
        const output = walk(safeInput, "", 0) as JsonObject;
        const labels = securityLabels(resource.meta);
        if (labels.length) output.meta = { security: labels };
        output.id = newURL.slice("urn:uuid:".length);
        if (kind === "Patient") {
            const birthDate = resource.birthDate;
            const year = typeof birthDate === "string" && /^\d{4}(?:-|$)/.test(birthDate)
                ? Number(birthDate.slice(0, 4)) : 0;
            if (year >= 1 && Number(generatedAt.slice(0, 4)) - year < 90) {
                output.birthDate = String(year).padStart(4, "0");
            } else output._birthDate = masked();
        }
        const effective = output.effectiveDateTime ?? output.effectiveInstant;
        if (kind === "Observation" && typeof effective === "string" && /^\d{4}-\d{2}$/.test(effective)) {
            // Preserve the known month without inventing a day. The R4
            // vital-sign rule requires day precision for a dateTime, so carry
            // the explicit month interval and disclose the precision.
            const month = effective;
            delete output.effectiveDateTime;
            delete output.effectiveInstant;
            output.effectivePeriod = { start: month, end: month };
            const notes = Array.isArray(output.note) ? output.note : [];
            output.note = [...notes, { text: `Observation date coarsened to month: ${month}` }];
        }
        if (kind === "Composition") {
            if (reason !== undefined && fullUrl === rows[0].fullUrl) {
                // Recreate only the known value. Do not copy source extension metadata.
                output.extension = [{ url: SHARING_REASON_URL, valueString: redact(reason) }];
            }
            output.identifier = { system: "urn:ietf:rfc:3986", value: "urn:uuid:" + crypto.randomUUID() };
        }
        if (kind === "DocumentReference") {
            // The document's creation date and the import instant can be months apart.
            const first = Array.isArray(resource.content) ? object(resource.content[0]) : undefined;
            const created = object(first?.attachment)?.creation;
            const creation = typeof created === "string" && (/^\d{4}$/.test(created) || dateString.test(created))
                ? created.slice(0, 7) : undefined;
            const label = `Source ${++sourceIndex}: document` + (creation ? ", " + creation : "");
            output.description = label;
            output.content = [{ attachment: { title: label, ...(creation ? { creation } : {}) } }];
        }
        if (kind === "Provenance") output.recorded = generatedAt;
        return { fullUrl: newURL, resource: output };
    });
    // A removed author or custodian may have been the only route to a
    // provider, even through a cycle of roles and organizations. Start with
    // all clinical entries and Provenance, so a shared party stays intact.
    const providers = new Set(["Organization", "Practitioner", "PractitionerRole"]);
    const keep = new Set(entry.filter(e => !providers.has(String(e.resource.resourceType))).map(e => e.fullUrl));
    for (const url of keep) {
        for (const target of links.get(url)!) keep.add(target);
    }
    for (const { fullUrl, resource } of entry) {
        // A provider removed along with its source attribution may itself be marked.
        if (!keep.has(fullUrl) && resource.meta) throw new HandlingReviewRequired();
    }
    for (const [old, url] of addresses) {
        if (!keep.has(url)) addresses.delete(old);
    }
    return {
        addresses, patientRef,
        bundle: {
            resourceType: "Bundle", type: "document", id: crypto.randomUUID(),
            timestamp: generatedAt,
            identifier: { system: "urn:ietf:rfc:3986", value: "urn:uuid:" + crypto.randomUUID() },
            meta: { security: [{ system: security, code: style === "aliased" ? "PSEUDED" : "REDACTED" }, ...bundleLabels] },
            entry: entry.filter(e => keep.has(e.fullUrl)),
        },
    };
}
