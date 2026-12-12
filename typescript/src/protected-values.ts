import type { JsonObject } from "./index.js";
import type { IdentifyingCategory } from "./redact-text.js";

const months = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

function object(value: unknown): JsonObject | undefined {
    return value !== null && typeof value === "object" && !Array.isArray(value)
        ? value as JsonObject : undefined;
}

function items(value: unknown): unknown[] {
    return Array.isArray(value) ? value : [];
}

interface SourceSecrets {
    filename: string;
    digests: readonly string[];
}

/** Collect known identifiers from the original record independently of an alias table. */
export function collectProtectedEntries(
    bundle: JsonObject, sources: readonly SourceSecrets[] = [],
): { text: string; category: IdentifyingCategory }[] {
    const values = new Map<string, IdentifyingCategory>();
    const add = (value: unknown, category: IdentifyingCategory = "custom") => {
        if (typeof value !== "string" || !value.trim()) return;
        const text = value.trim();
        const current = values.get(text);
        if (current === undefined || current === "custom") values.set(text, category);
    };

    function birthDate(value: unknown) {
        if (typeof value !== "string") return;
        add(value, "date_of_birth");
        const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
        if (!match) return;
        const [, year, month, day] = match;
        const monthName = months[Number(month) - 1];
        if (!monthName || Number(day) < 1 || Number(day) > 31) return;
        for (const m of new Set([month, String(Number(month))])) {
            for (const d of new Set([day, String(Number(day))])) {
                for (const separator of ["/", ".", "-"]) {
                    add([m, d, year].join(separator), "date_of_birth");
                    add([d, m, year].join(separator), "date_of_birth");
                }
            }
        }
        for (const monthText of new Set([monthName, monthName.slice(0, 3)])) {
            add(`${monthText} ${Number(day)}, ${year}`, "date_of_birth");
            add(`${monthText} ${Number(day)} ${year}`, "date_of_birth");
            add(`${Number(day)} ${monthText} ${year}`, "date_of_birth");
        }
    }

    function identifiers(node: unknown): void {
        if (Array.isArray(node)) {
            for (const entry of node) identifiers(entry);
            return;
        }
        const record = object(node);
        if (!record) return;
        const id = record.identifier;
        for (const entry of Array.isArray(id) ? id : [id]) add(object(entry)?.value, "identifier");
        for (const [key, child] of Object.entries(record)) if (key !== "identifier") identifiers(child);
    }

    function person(resource: JsonObject) {
        for (const item of items(resource.name)) {
            const name = object(item);
            if (!name) continue;
            add(name.text, "patient_name");
            const parts = [name.text, name.family, ...items(name.given), ...items(name.prefix), ...items(name.suffix)];
            for (const value of parts) {
                if (typeof value !== "string") continue;
                add(value, "patient_name");
                for (const part of value.split(/\s+/u)) add(part, "patient_name");
            }
        }
        for (const item of items(resource.address)) {
            const address = object(item);
            if (!address) continue;
            for (const line of items(address.line)) add(line, "location");
            add(address.city, "location");
            add(address.postalCode, "location");
        }
        for (const item of items(resource.telecom)) add(object(item)?.value, "contact_info");
        birthDate(resource.birthDate);
    }

    identifiers(bundle);
    for (const item of items(bundle.entry)) {
        const resource = object(object(item)?.resource);
        if (!resource) continue;
        if (resource.resourceType === "Patient" || resource.resourceType === "RelatedPerson") person(resource);
        if (resource.resourceType === "DocumentReference") {
            for (const item of items(resource.content)) {
                const attachment = object(object(item)?.attachment);
                add(attachment?.title);
                add(attachment?.hash);
                add(attachment?.url);
            }
        }
    }

    for (const source of sources) {
        add(source.filename);
        for (const digest of source.digests) add(digest);
    }
    return Array.from(values, ([text, category]) => ({ text, category }));
}

export function collectProtectedValues(bundle: JsonObject, sources: readonly SourceSecrets[] = []): string[] {
    return collectProtectedEntries(bundle, sources).map(value => value.text);
}
