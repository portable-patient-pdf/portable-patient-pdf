function fold(value: string): string {
    return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
        .replace(/[‘’ʼ]/gu, "'").replace(/[“”]/gu, '"');
}

const word = /[\p{L}\p{M}\p{N}_]/u;

/** Independently scan decoded surfaces without exposing the values found. */
export function auditDecodedSurfaces(
    surfaces: Readonly<Record<string, readonly string[]>>,
    values: readonly string[],
): string[] {
    const needles = [...new Set(values.map(value => fold(value.trim())).filter(Boolean))];
    const hits: string[] = [];
    for (const [name, texts] of Object.entries(surfaces)) {
        if (texts.some(text => {
            const normalized = fold(text);
            return needles.some(needle => {
                for (let index = normalized.indexOf(needle); index !== -1;
                     index = normalized.indexOf(needle, index + 1)) {
                    const before = Array.from(normalized.slice(Math.max(0, index - 2), index)).at(-1) ?? "";
                    const after = Array.from(normalized.slice(index + needle.length, index + needle.length + 2))[0] ?? "";
                    if (!word.test(before) && !word.test(after)) return true;
                }
                return false;
            });
        })) hits.push(name);
    }
    return hits;
}

/** Independent one-edit check for OCR-confusable patient or proxy name parts. */
export function auditScannedNameText(text: string, nameParts: readonly string[]): boolean {
    const ocr = (value: string) => fold(value)
        .replace(/[0o]/g, "o").replace(/[1il]/g, "i").replace(/[5s]/g, "s").replace(/[8b]/g, "b");
    const names = [...new Set(nameParts.flatMap(value => fold(value).match(/\p{L}{5,}/gu) ?? []).map(ocr))];
    if (!names.length) return false;
    for (const token of ocr(text).match(/[\p{L}\p{N}]+/gu) ?? []) {
        const actual = Array.from(token);
        for (const name of names) {
            const expected = Array.from(name);
            if (Math.abs(expected.length - actual.length) > 1) continue;
            let left = 0;
            while (left < expected.length && left < actual.length && expected[left] === actual[left]) left++;
            let right = 0;
            while (right < Math.min(expected.length, actual.length) - left
                && expected[expected.length - 1 - right] === actual[actual.length - 1 - right]) right++;
            if (Math.max(expected.length, actual.length) - left - right <= 1) return true;
        }
    }
    return false;
}
