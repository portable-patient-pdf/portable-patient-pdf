/** Text transformation only. It neither discovers all PII nor certifies a PDF. */

const labels = {
    patient_name: "Patient name",
    practitioner: "Provider",
    organization: "Organization",
    location: "Location",
    contact_info: "Contact info",
    identifier: "Identifier",
    mrn: "Medical record number",
    ssn: "Social security number",
    insurance_id: "Insurance ID",
    account_number: "Account number",
    date_of_birth: "Date of birth",
    free_text_reference: "Free-text reference",
    custom: "Identifying text",
} as const;

export type RedactionStyle = "blocked" | "labeled" | "aliased";

export type IdentifyingCategory = keyof typeof labels;

interface Value {
    text: string;
    category: IdentifyingCategory;
    alias?: string;
}

const graphemes = new Intl.Segmenter("und", { granularity: "grapheme" });
const word = "[\\p{L}\\p{N}\\p{M}_]";

function normalize(text: string): string {
    return text.normalize("NFKC").normalize("NFD").replace(/\p{M}/gu, "")
        .replace(/[‘’ʼ]/gu, "'").replace(/[“”]/gu, '"').toLowerCase();
}

function literal(text: string): string {
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function bounded(alternation: string): string {
    return `(?<!${word})(?:${alternation})(?!${word})`;
}

/** Build a longest-first, non-cascading replacement plan from known values. */
export function createTextRedactor(style: RedactionStyle, values: readonly Value[]): (text: string) => string {
    if (style !== "blocked" && style !== "labeled" && style !== "aliased") {
        throw new TypeError("Unsupported redaction style.");
    }
    const replacements = new Map<string, string>();
    for (const value of values) {
        const key = normalize(value.text.trim());
        if (!key) continue;
        if (!Object.hasOwn(labels, value.category)) throw new TypeError("Unsupported identifying category.");
        const alias = value.alias?.trim();
        if (style === "aliased" && (!alias || !/[\p{L}\p{N}]/u.test(alias))) {
            throw new TypeError("Aliased redaction requires a stand-in for each known value.");
        }
        const replacement = style === "aliased" ? `«${alias}»`
            : style === "labeled" ? `[${labels[value.category]}]` : "[redacted]";
        const existing = replacements.get(key);
        if (existing !== undefined && existing !== replacement) {
            throw new TypeError("Conflicting replacements for one identifying value.");
        }
        replacements.set(key, replacement);
    }
    const keys = [...replacements.keys()].sort((a, b) => b.length - a.length);
    if (!keys.length) return text => text;
    const pattern = new RegExp(bounded(keys.map(literal).join("|")), "gu");
    if (style === "aliased" && [...replacements.values()].some(value => {
        pattern.lastIndex = 0;
        return pattern.test(normalize(value));
    })) {
        throw new TypeError("An alias overlaps a known identifying value.");
    }

    return text => {
        // Match normalized graphemes, but replace complete original spans.
        // This preserves clinical text outside the selected identifiers.
        const offsets: { start: number; end: number }[] = [];
        let normalized = "";
        for (const { segment, index } of graphemes.segment(text)) {
            const folded = normalize(segment);
            normalized += folded;
            for (let offset = 0; offset < folded.length; offset++) {
                offsets.push({ start: index, end: index + segment.length });
            }
        }
        pattern.lastIndex = 0;
        let end = 0;
        let result = "";
        for (const match of normalized.matchAll(pattern)) {
            const first = offsets[match.index];
            const last = offsets[match.index + match[0].length - 1];
            if (first.start < end) continue;
            result += text.slice(end, first.start) + replacements.get(match[0]);
            end = last.end;
        }
        return result + text.slice(end);
    };
}
