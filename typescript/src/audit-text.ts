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
