/** Internal qpdf backend for prepared pages. Final conformance is checked separately. */

export interface QPDFModule {
    cwrap(name: string, result: string | null, args: string[]): (...params: unknown[]) => unknown;
    _malloc(size: number): number;
    _free(pointer: number): void;
    setValue(pointer: number, value: number, type: "i32"): void;
    HEAPU8: Uint8Array;
}

interface Attachment {
    name: string;
    contentType: string;
    relationship: "Data" | "Source" | "Supplement";
    description: string;
    bytes: Uint8Array<ArrayBuffer>;
}

interface PreparedPDF {
    pages: Uint8Array<ArrayBuffer>;
    attachments: readonly Attachment[];
    xmp: Uint8Array<ArrayBuffer>;
    iccProfile: Uint8Array<ArrayBuffer>;
    title: string;
    creator: string;
    producer: string;
    pdfDate: string;
    minimumPageCount?: number;
}

export async function assemblePreparedPDF(module: QPDFModule, input: PreparedPDF): Promise<Uint8Array<ArrayBuffer>> {
    const wrap = (name: string, result: string | null, args: string[]) =>
        module.cwrap(`qpdf_${name}`, result, args);
    const numeric = (name: string, args: string[]) =>
        wrap(name, "number", args) as (...values: unknown[]) => number;
    const action = (name: string, args: string[]) => wrap(name, null, args);

    // Compress attachments explicitly so the metadata packet can stay uncompressed.
    const entries = await Promise.all(input.attachments.map(async attachment => ({
        attachment,
        data: new Uint8Array(await new Response(
            new Blob([attachment.bytes]).stream().pipeThrough(new CompressionStream("deflate")),
        ).arrayBuffer()),
    })));
    entries.sort((a, b) => a.attachment.name < b.attachment.name ? -1 : a.attachment.name > b.attachment.name ? 1 : 0);
    if (new Set(entries.map(({ attachment }) => attachment.name)).size !== entries.length) {
        throw new Error("Duplicate attachment name.");
    }

    const handle = numeric("init", [])();
    if (!handle) throw new Error("qpdf could not allocate a PDF handle.");
    const cleanup = action("cleanup", ["number"]);
    const read = numeric("read_memory", ["number", "string", "number", "bigint", "string"]);
    const setKey = action("oh_replace_key", ["number", "number", "string", "number"]);
    const replaceStream = action("oh_replace_stream_data", ["number", "number", "number", "number", "number", "number"]);
    const append = action("oh_append_item", ["number", "number", "number"]);
    const getKey = numeric("oh_get_key", ["number", "number", "string"]);
    const getDict = numeric("oh_get_dict", ["number", "number"]);
    const isNull = numeric("oh_is_null", ["number", "number"]);
    const name = (value: string) => numeric("oh_new_name", ["number", "string"])(handle, value);
    const string = (value: string) => numeric("oh_new_unicode_string", ["number", "string"])(handle, value);
    const integer = (value: number) => numeric("oh_new_integer", ["number", "bigint"])(handle, BigInt(value));
    const dictionary = () => numeric("oh_new_dictionary", ["number"])(handle);
    const array = () => numeric("oh_new_array", ["number"])(handle);
    const nullValue = () => numeric("oh_new_null", ["number"])(handle);
    const indirect = (value: number) => numeric("make_indirect_object", ["number", "number"])(handle, value);
    const set = (dict: number, key: string, value: number) => setKey(handle, dict, key, value);
    const bytes = (value: Uint8Array) => {
        const pointer = module._malloc(Math.max(1, value.length));
        if (!pointer) throw new Error("qpdf could not allocate the input buffer.");
        module.HEAPU8.set(value, pointer);
        return pointer;
    };
    const stream = (value: Uint8Array, compressed = false) => {
        const object = numeric("oh_new_stream", ["number"])(handle);
        const pointer = bytes(value);
        try {
            replaceStream(handle, object, pointer, value.length,
                compressed ? name("/FlateDecode") : nullValue(), nullValue());
        } finally {
            module._free(pointer);
        }
        return object;
    };
    const check = (result: number, step: string) => {
        if (result & 2) throw new Error(`qpdf could not ${step} the PDF.`);
    };

    let pagesPointer = 0;
    try {
        action("silence_errors", ["number"])(handle);
        pagesPointer = bytes(input.pages);
        check(read(handle, "prepared.pdf", pagesPointer, BigInt(input.pages.length), null), "read");
        if (input.minimumPageCount !== undefined
            && numeric("get_num_pages", ["number"])(handle) < input.minimumPageCount) {
            throw new Error("The prepared PDF does not contain the declared pages.");
        }
        const root = numeric("get_root", ["number"])(handle);
        const trailer = numeric("get_trailer", ["number"])(handle);
        if (!isNull(handle, getKey(handle, trailer, "/Encrypt"))) {
            throw new Error("Prepared pages must be unencrypted.");
        }
        if (!isNull(handle, getKey(handle, root, "/OpenAction")) || !isNull(handle, getKey(handle, root, "/AA"))) {
            throw new Error("Prepared pages must not contain document actions.");
        }
        // The adapter owns document-level names and associated files.
        // Discarding a prior name tree could invalidate named destinations.
        if (!isNull(handle, getKey(handle, root, "/Names")) || !isNull(handle, getKey(handle, root, "/AF"))) {
            throw new Error("Prepared pages must not contain a name tree or associated files.");
        }
        const associated = array();
        const pairs = array();
        for (const { attachment, data } of entries) {
            const embedded = stream(data, true);
            const embeddedDictionary = getDict(handle, embedded);
            set(embeddedDictionary, "/Type", name("/EmbeddedFile"));
            set(embeddedDictionary, "/Subtype", name("/" + attachment.contentType));
            const params = dictionary();
            set(params, "/Size", integer(attachment.bytes.length));
            set(params, "/CreationDate", string(input.pdfDate));
            set(params, "/ModDate", string(input.pdfDate));
            set(embeddedDictionary, "/Params", params);
            const streams = dictionary();
            set(streams, "/F", embedded);
            set(streams, "/UF", embedded);
            const file = dictionary();
            set(file, "/Type", name("/Filespec"));
            set(file, "/F", string(attachment.name));
            set(file, "/UF", string(attachment.name));
            set(file, "/AFRelationship", name("/" + attachment.relationship));
            set(file, "/Desc", string(attachment.description));
            set(file, "/EF", streams);
            const reference = indirect(file);
            append(handle, associated, reference);
            append(handle, pairs, string(attachment.name));
            append(handle, pairs, reference);
        }
        const names = dictionary();
        const embeddedFiles = dictionary();
        set(embeddedFiles, "/Names", pairs);
        set(names, "/EmbeddedFiles", embeddedFiles);
        set(root, "/Names", names);
        set(root, "/AF", associated);
        set(root, "/PageMode", name("/UseNone"));

        const xmp = stream(input.xmp);
        set(getDict(handle, xmp), "/Type", name("/Metadata"));
        set(getDict(handle, xmp), "/Subtype", name("/XML"));
        set(root, "/Metadata", xmp);

        const icc = stream(input.iccProfile);
        set(getDict(handle, icc), "/N", integer(3));
        const intent = dictionary();
        set(intent, "/Type", name("/OutputIntent"));
        set(intent, "/S", name("/GTS_PDFA1"));
        set(intent, "/OutputConditionIdentifier", string("sRGB IEC61966-2.1"));
        set(intent, "/DestOutputProfile", icc);
        const intents = array();
        append(handle, intents, indirect(intent));
        set(root, "/OutputIntents", intents);

        const info = dictionary();
        for (const [key, value] of Object.entries({
            Title: input.title, Creator: input.creator, Producer: input.producer,
            CreationDate: input.pdfDate, ModDate: input.pdfDate,
        })) set(info, "/" + key, string(value));
        set(trailer, "/Info", indirect(info));

        check(numeric("init_write_memory", ["number"])(handle), "initialize");
        action("set_compress_streams", ["number", "number"])(handle, 0);
        action("set_newline_before_endstream", ["number", "number"])(handle, 1);
        action("set_deterministic_ID", ["number", "number"])(handle, 1);
        action("force_pdf_version", ["number", "string"])(handle, "1.7");
        check(numeric("write", ["number"])(handle), "write");
        const pointer = numeric("get_buffer", ["number"])(handle);
        const length = numeric("get_buffer_length", ["number"])(handle);
        if (!pointer || !length) throw new Error("qpdf returned no PDF bytes.");
        return new Uint8Array(module.HEAPU8.subarray(pointer, pointer + length));
    } finally {
        // qpdf borrows the prepared PDF buffer until handle cleanup.
        const pointer = module._malloc(4);
        if (pointer) {
            module.setValue(pointer, handle, "i32");
            cleanup(pointer);
            module._free(pointer);
        }
        if (pagesPointer) module._free(pagesPointer);
    }
}
