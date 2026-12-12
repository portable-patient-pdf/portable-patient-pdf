import type { IdentifyingCategory } from "./redact-text.js";

export interface SourceWord {
    text: string;
    /** Ends a recognized line. Omit when the evidence has no line information. */
    lineBreakAfter?: boolean;
    /** Normalized box in final displayed page coordinates. */
    box: { x: number; y: number; width: number; height: number };
}

export interface SourcePageEvidence {
    /** OCR words from the rendered page, in reading order. */
    visible: readonly SourceWord[];
    /** Omit only when the page has no PDF text layer. */
    layer?: readonly SourceWord[];
}

interface Finding {
    text: string;
    category: IdentifyingCategory;
}

const sourcePatterns: readonly [IdentifyingCategory, RegExp][] = [
    ["date_of_birth", /\b(?:D\.?O\.?B\.?|birth date|date of birth)\s*[:#-]?\s*(\d{1,4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{2,4}|\d{1,2}\s+[a-z]{3,9}\s+\d{4}|[a-z]{3,9}\s+\d{1,2},?\s+\d{4})/giu],
    ["mrn", /\b(?:MRN|medical record(?: number)?|record(?: number| no\.| id))\s*[:#-]?\s*([a-z0-9]+(?:\s*[-/]\s*[a-z0-9]+|\s+\d+)*)/giu],
    ["insurance_id", /\b(?:member|policy|group)\s*(?:(?:number|no\.|id)\s*[:#-]?|[:#])\s*([a-z0-9]+(?:\s*[-/]\s*[a-z0-9]+|\s+\d+)*)/giu],
    ["account_number", /\b(?:account|acct)\s*(?:(?:number|no\.|id)\s*[:#-]?|[:#])\s*([a-z0-9]+(?:\s*[-/]\s*[a-z0-9]+|\s+\d+)*)/giu],
    ["ssn", /(?<!\d)(\d{3}[- ]\d{2}[- ]\d{4})(?!\d)/gu],
    ["contact_info", /(?<![\p{L}\d])((?:\+1[ .-]?)?(?:\(\d{3}\)[ .-]?|\d{3}[ .-]?)\d{3}[ .-]?\d{4})(?!\d)/gu],
    ["contact_info", /(?<![\w.+-])([\w.+-]+@[\w.-]+\.[a-z]{2,})(?![\w.-])/giu],
];

function fold(text: string): string {
    return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
        .replace(/[‘’ʼ]/gu, "'").replace(/[“”]/gu, '"');
}

function valid(word: SourceWord): boolean {
    if (!word || typeof word.text !== "string" || !word.text.trim() || word.text.length > 500) return false;
    const box = word.box;
    return !!box && [box.x, box.y, box.width, box.height].every(Number.isFinite)
        && box.x >= 0 && box.y >= 0 && box.width > 0 && box.height > 0
        && box.x + box.width <= 1 && box.y + box.height <= 1;
}

function overlaps(a: SourceWord["box"], b: SourceWord["box"], fromPDF: boolean): boolean {
    const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
    const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
    const intersection = Math.max(w, 0) * Math.max(h, 0);
    if (fromPDF) {
        return Math.max(w, 0) >= 0.65 * Math.min(a.width, b.width)
            && Math.max(h, 0) >= 0.65 * Math.min(a.height, b.height);
    }
    return intersection / (a.width * a.height + b.width * b.height - intersection) >= 0.5;
}

function ocrFold(text: string): string {
    return fold(text).replace(/[0o]/g, "o").replace(/[1il]/g, "i").replace(/[5s]/g, "s").replace(/[8b]/g, "b");
}

function oneEdit(a: string, b: string): boolean {
    const left = Array.from(a);
    const right = Array.from(b);
    const short = left.length <= right.length ? left : right;
    const long = left.length <= right.length ? right : left;
    if (long.length - short.length > 1) return false;
    let i = 0, j = 0, edits = 0;
    while (i < short.length && j < long.length) {
        if (short[i] === long[j]) {
            i++;
            j++;
        } else {
            if (++edits > 1) return false;
            if (short.length === long.length) i++;
            j++;
        }
    }
    return edits + short.length - i + long.length - j <= 1;
}

/** Match rendered-page OCR against text-layer positions, never the layer alone. */
export function verifiedSourceText(
    evidence: readonly SourcePageEvidence[], pageCount: number, nameParts: readonly string[], fromPDF = false,
): { text: string[]; findings: Finding[] } | undefined {
    if (evidence.length !== pageCount || !pageCount || pageCount > 128) return undefined;
    const names = [...new Set(nameParts.flatMap(text => fold(text).match(/\p{L}{5,}/gu) ?? []).map(ocrFold))];
    const findings: Finding[] = [];
    const text: string[] = [];
    for (const page of evidence) {
        if (!Array.isArray(page.visible) || !page.visible.length || page.visible.length > 2000
            || !page.visible.every(valid)) return undefined;
        let words: string[];
        if (page.layer !== undefined) {
            if (!Array.isArray(page.layer) || !page.layer.length || page.layer.length > 2000) return undefined;
            const candidates = new Map<string, SourceWord[]>();
            for (const word of page.layer) {
                if (!valid(word)) continue;
                const spelling = fold(word.text);
                const list = candidates.get(spelling) ?? [];
                list.push(word);
                candidates.set(spelling, list);
            }
            words = [];
            const matched = new Set<SourceWord>();
            for (const word of page.visible) {
                const matches = candidates.get(fold(word.text))?.filter(candidate => overlaps(word.box, candidate.box, fromPDF));
                // Replacing unmatched OCR with silence can change clinical
                // meaning, for example by dropping a negation. Use a notice.
                if (matches?.length !== 1) return undefined;
                if (fromPDF && matched.has(matches[0])) return undefined;
                matched.add(matches[0]);
                words.push(matches[0].text);
            }
            if (fromPDF && matched.size !== page.layer.length) return undefined;
        } else {
            words = page.visible.map(word => word.text);
            for (const word of words) {
                for (const token of word.match(/[\p{L}\d'’]+/gu) ?? []) {
                    if (names.some(name => oneEdit(name, ocrFold(token)))) {
                        findings.push({ text: token, category: "patient_name" });
                    }
                }
            }
        }
        const lines: string[] = [];
        let line = "";
        for (const [index, word] of words.entries()) {
            line += (line ? " " : "") + word;
            if (page.visible[index].lineBreakAfter || index === words.length - 1) {
                lines.push(line.replace(/\s+/gu, " "));
                line = "";
            }
        }
        for (const [index, line] of lines.entries()) {
            const foundLabels = new Set<number>();
            const nextLine = lines[index + 1] ?? "";
            for (const [category, pattern] of sourcePatterns) {
                for (const match of line.matchAll(pattern)) {
                    findings.push({ text: match[1], category });
                    foundLabels.add(match.index);
                    if (fromPDF && ["date_of_birth", "mrn", "insurance_id", "account_number"].includes(category)
                        && match.index + match[0].length === line.length && /^(?:[-/]\s*|\d)/u.test(nextLine)) return undefined;
                }
            }
            // A label with no understood value is incomplete OCR evidence.
            const sensitiveLabel = /\b(?:D\.?O\.?B\.?|birth date|date of birth|MRN|medical record(?: number)?|record(?: number| no\.| id)|(?:member|policy|group)\s*(?:number|no\.|id)|account(?:\s*(?:number|no\.|id))?|acct)\s*[:#]/giu;
            if ([...line.matchAll(sensitiveLabel)].some(label => !foundLabels.has(label.index))) return undefined;
        }
        text.push(lines.join(fromPDF ? "\n" : " "));
    }
    return { text, findings };
}
