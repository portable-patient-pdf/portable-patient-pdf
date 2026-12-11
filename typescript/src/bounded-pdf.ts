import type { QPDFModule } from "./assemble.js";
import { DATA, MANIFEST, REDACTION } from "./format.js";

export interface RawContainer {
    count: number;
    xmp: Uint8Array | undefined;
    attachments: Map<string, Uint8Array<ArrayBuffer>>;
}

async function inflate(raw: Uint8Array<ArrayBuffer>, limit: number): Promise<Uint8Array<ArrayBuffer>> {
    const reader = new Blob([raw]).stream().pipeThrough(new DecompressionStream("deflate")).getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            size += value.byteLength;
            if (size > limit) throw new Error("PDF attachment exceeds its decoded limit.");
            chunks.push(value);
        }
    } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
    }
    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
        result.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return result;
}

/** Parse the name tree and bound raw reads before decoding the selected streams. */
export async function extractBounded(
    module: QPDFModule, pdf: Uint8Array, maxCount: number, maxJSON: number, maxXMP: number,
): Promise<RawContainer> {
    const call = (name: string, args: string[]) =>
        module.cwrap(`qpdf_${name}`, "number", args) as (...values: unknown[]) => number;
    const act = (name: string, args: string[]) => module.cwrap(`qpdf_${name}`, null, args);
    const slots = module._malloc(12);
    if (!slots) throw new Error("qpdf could not allocate output pointers.");
    const handle = call("init", [])();
    if (!handle) {
        module._free(slots);
        throw new Error("qpdf could not allocate a PDF handle.");
    }

    const cleanup = act("cleanup", ["number"]);
    let input = 0;
    try {
        input = module._malloc(Math.max(pdf.length, 1));
        if (!input) throw new Error("qpdf could not allocate the PDF input.");
        module.HEAPU8.set(pdf, input);
        act("silence_errors", ["number"])(handle);
        const read = call("read_memory", ["number", "string", "number", "bigint", "string"]);
        if (read(handle, "input.pdf", input, BigInt(pdf.length), "") & 2) throw new Error("Invalid PDF.");
        const get = call("oh_get_key", ["number", "number", "string"]);
        const is = (type: string) => call(`oh_is_${type}`, ["number", "number"]);
        const item = call("oh_get_array_item", ["number", "number", "number"]);
        const length = call("oh_get_array_n_items", ["number", "number"]);
        const intValue = call("oh_get_int_value_as_int", ["number", "number"]);
        const equalsName = call("oh_is_name_and_equals", ["number", "number", "string"]);
        const word = (offset: number) => new DataView(module.HEAPU8.buffer).getUint32(offset, true);
        const getName = (object: number) => {
            const getString = call("oh_get_value_as_string", ["number", "number", "number", "number"]);
            if (!getString(handle, object, slots, slots + 4)) throw new Error("Invalid attachment name.");
            const size = word(slots + 4);
            const pointer = word(slots);
            if (!pointer || size > 1024) throw new Error("Invalid attachment name length.");
            return new TextDecoder("utf-8", { fatal: true }).decode(module.HEAPU8.subarray(pointer, pointer + size));
        };

        const stream = async (ref: number, limit: number) => {
            if (!is("stream")(handle, ref)) throw new Error("Expected a PDF stream.");
            const properties = call("oh_get_dict", ["number", "number"])(handle, ref);
            const filter = get(handle, properties, "/Filter");
            const compressed = !!equalsName(handle, filter, "/FlateDecode");
            if ((!compressed && !is("null")(handle, filter))
                || !is("null")(handle, get(handle, properties, "/DecodeParms"))) {
                throw new Error("Unsupported PDF stream encoding.");
            }
            const lengthObject = get(handle, properties, "/Length");
            const declaredLength = intValue(handle, lengthObject);
            const encodedLimit = compressed ? pdf.length : Math.min(pdf.length, limit);
            if (!is("integer")(handle, lengthObject) || declaredLength < 0 || declaredLength > encodedLimit) {
                throw new Error("PDF stream exceeds its encoded limit.");
            }
            for (let offset = 0; offset < 12; offset += 4) module.setValue(slots + offset, 0, "i32");
            const getStream = call("oh_get_stream_data", Array.from({ length: 6 }, () => "number"));
            const result = getStream(handle, ref, 0, slots, slots + 4, slots + 8);
            const pointer = word(slots + 4);
            try {
                const size = word(slots + 8);
                if ((result & 2) || !pointer || size > encodedLimit) throw new Error("Could not read bounded PDF stream.");
                const raw = new Uint8Array(module.HEAPU8.subarray(pointer, pointer + size));
                return compressed ? await inflate(raw, limit) : raw;
            } finally {
                if (pointer) act("oh_free_buffer", ["number"])(slots + 4);
            }
        };

        const root = call("get_root", ["number"])(handle);
        const names = get(handle, root, "/Names");
        const tree = is("dictionary")(handle, names) ? get(handle, names, "/EmbeddedFiles") : undefined;
        const files = new Map<string, number>();
        // Bound branches as well as leaves, even for trees referring to themselves.
        let visited = 0;
        function walk(node: number, depth: number): void {
            if (++visited > maxCount * 2 + 1 || depth > 16 || !is("dictionary")(handle, node)) {
                throw new Error("Invalid attachment name tree.");
            }
            const pairs = get(handle, node, "/Names");
            const kids = get(handle, node, "/Kids");
            if (!is("null")(handle, pairs)) {
                if (!is("array")(handle, pairs) || !is("null")(handle, kids)) throw new Error("Invalid attachment name tree.");
                const count = length(handle, pairs);
                if (count % 2 || files.size + count / 2 > maxCount) {
                    throw new Error("PDF exceeds its attachment count limit or has an invalid name tree.");
                }
                for (let i = 0; i < count; i += 2) {
                    const key = getName(item(handle, pairs, i));
                    if (files.has(key)) throw new Error("Duplicate PDF attachment name.");
                    files.set(key, item(handle, pairs, i + 1));
                }
            } else if (!is("null")(handle, kids)) {
                const count = length(handle, kids);
                if (!is("array")(handle, kids) || count < 1 || count > maxCount) {
                    throw new Error("Invalid attachment name tree.");
                }
                for (let i = 0; i < count; i++) walk(item(handle, kids, i), depth + 1);
            } else {
                throw new Error("Invalid empty attachment name tree node.");
            }
        }
        if (tree !== undefined && !is("null")(handle, tree)) walk(tree, 0);
        const selected = new Map<string, Uint8Array<ArrayBuffer>>();
        for (const key of [MANIFEST, DATA, REDACTION]) {
            const file = files.get(key);
            if (file === undefined) continue;
            if (!is("dictionary")(handle, file)) throw new Error("Invalid embedded file specification.");
            const refs = get(handle, file, "/EF");
            if (!is("dictionary")(handle, refs)) throw new Error("Missing attachment stream.");
            const primary = get(handle, refs, "/UF");
            const fallback = get(handle, refs, "/F");
            selected.set(key, await stream(is("null")(handle, primary) ? fallback : primary, maxJSON));
        }
        const metadata = get(handle, root, "/Metadata");
        const xmp = is("null")(handle, metadata) ? undefined : await stream(metadata, maxXMP);
        return { count: files.size, xmp, attachments: selected };
    } finally {
        module.setValue(slots, handle, "i32");
        cleanup(slots);
        module._free(slots);
        if (input) module._free(input);
    }
}
