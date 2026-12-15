# Portable Patient PDF for TypeScript and JavaScript

This preview exposes the PPP 1 JSON reader as JavaScript with TypeScript declarations. It parses a PDF with PDF.js and reports checksums and redaction status.

Try [John Tester’s specialist copy](../examples/john-tester/J02-specialist.pdf).
Expect four Observations, one attached report and two JSON files. Compare
[the redacted family copy](../examples/john-tester/J03-family.pdf), which
preserves the patient’s assertion on the question and omits all lab results.
The [worked examples](../examples/john-tester/README.md) include a data-only
result, an amended report and an attached PPP inside another PPP.

```js
import { readPPP } from "portable-patient-pdf";
import createQpdf from "portable-patient-pdf/qpdf";

const qpdf = await createQpdf();

const result = await readPPP(pdfBytes, { qpdf });
console.log(result.major, result.redacted, result.dataDigest);
```

For the explicitly trusted PDF.js preview path, configure a PDF.js worker for the matching `pdfjs-dist` version and pass it as `readPPP(bytes, { worker, trustedPDFJS: true })`, or configure PDF.js's worker source before calling the reader. The included browser smoke test opens a synthetic PPP using a real worker in Chromium.

Use the reader with files from sources you trust while parser isolation and bounded decompression are in development. File size and attachment count are checked before requesting attachment bytes. The PDF.js adapter checks JSON size after PDF.js decodes the stream. Digests only compare attachment bytes with the checksums stored in the same file.

The npm tarball includes the plain JavaScript tests and their synthetic PDF fixtures. From an installation directory, run `node node_modules/portable-patient-pdf/test/reader.test.mjs`.

To run the browser smoke test, install `esbuild` and `playwright` in the consumer test project, run `npx playwright install chromium`, then run `node node_modules/portable-patient-pdf/test/browser-smoke.mjs`.

If the Python reader is also installed, compare the two packages with `node node_modules/portable-patient-pdf/test/reader-parity.mjs /path/to/python`.

## Why I’m sharing this

In this checkout, `sharingReason(result.bundle)` reads the optional note for
the outer document. Expect an untrusted string or `undefined`. A repeated
or malformed note raises `TypeError`. The general reader still exposes the
record. Report ambiguity separately from the clinical facts.

```ts
import { sharingReason, withSharingReason } from "portable-patient-pdf";

const prepared = withSharingReason(result.bundle, "I’d like the next steps in writing.");
const noteForCover = sharingReason(prepared);
const withoutNote = withSharingReason(prepared, "");
```

Prepare a new document with the right author and identifiers. The helper
clones its input and changes only the note. Show the same final text on the
cover and in the data. For redacted shares, read it from the **transformed**
Bundle supplied to the renderer. Check free text for remaining identifiers.
The original writer accepts caller-prepared pages and cannot verify that
their words agree with the data.

Do not infer permission or a security label. Keep the sender’s own limits
when summarizing. When changing recipients, start with a blank note.
See [scope and examples](../design/sharing-reason.md).

## Original shares from prepared pages

`writeOriginalPPP(input, runtime)` assembles an original-style share. Supply the exact UTF-8 bytes of an IPS FHIR document, a prepared PDF with the PPP page notices and any inline source pages, and an sRGB ICC profile. For embedded originals, supply the source bytes and reference their generated `source-N.ext` names and SHA-1 digests in the FHIR DocumentReferences.

`runtime.qpdf` is the initialized module from the [pinned WASM build](tools/README.md).
Run `npm run build:qpdf` followed by `npm run pack:release` for a full tarball. The release pack command refuses missing runtime files or notices. It includes the
factory at `portable-patient-pdf/qpdf`, its WASM asset, and the upstream
notices. A reader-only tarball can still be built without the WASM toolchain. `runtime.validateOutput` must reject PDFs that fail the final PDF/A and share-specific checks. The writer validates the manifest schema and checks the Bundle's document structure, source references, and checksums. Full IPS validation and review of the prepared page content belong in the caller's conformance workflow.

The included writer smoke test exercises the published API and calls qpdf and veraPDF on the assembled container. Its minimal FHIR data exercises the structural checks and byte round trip.

```sh
npm run build
tools/build-qpdf-wasm.sh
node test/writer-smoke.mjs vendor/qpdf-wasm/qpdf.mjs prepared.pdf sRGB.icc output.pdf
```

## Redacted shares and bounded reading

The qpdf-backed reader accepts `readPPP(bytes, { qpdf })`. It limits the
attachment tree, reads the selected streams as encoded bytes, and caps decoded
output before passing it to the JSON parser. This backend currently supports
unfiltered and single-Flate streams. The PDF.js-only path remains useful for
trusted files and smoke tests.

`writeRedactedPPP(input, runtime)` supports regenerated text, cited-only sources,
and source notices. It passes transformed data and safe labels to the renderer.
The final audit checks the assembled output and refuses it on a known-value hit.

### Existing security labels

Redaction keeps the HL7 confidentiality codes N, R and V and the ActCode
NOREUSE on the Bundle or entry where they occurred. It retains only the
system and code, separately from assertion labels PATAST and AIAST and
the new export marker REDACTED or PSEUDED. Redacting never grants permission
to reuse data. These labels need the recipient’s existing handling policies.

If a Bundle or entry has an unsupported security label, or a marked provider
would be removed, the redacted writer raises `HandlingReviewRequired` before
rendering. Keep the original intact and refer the handling decision to the
source or an authorized reviewer. Never retry by clearing labels or exporting
the original instead. Ordinary viewing and extraction remain available.

### Why the writer checks the whole file

A PPP is both a readable PDF and a portable health record. A recipient can
extract or import the FHIR independently of the visible pages. The writer
transforms the FHIR before rendering, regenerates identifiers and updates
references together, then reopens the finished PDF to check the output surfaces.
This gives integrators one redacted-write operation and lets people share with
a single redaction choice without inspecting the embedded JSON themselves.

Supply `additionalProtectedValues: [{ text, category }]` for identifiers that
your workflow knows about, such as a local case number mentioned only in a
clinical note. The writer adds these to the known values it transforms and
checks in the assembled artifact. In aliased mode, include their replacements
in `aliases`. Review the scope of the share with the sender before sending.
The audit checks for known values under the documented matching rules.
A distinctive clinical history can still identify someone.

For source text, set the source's `carriage` to `"text-only"`, supply its
original bytes in `pdf`, and configure `runtime.recognizeSourcePDF`. Link the
bytes to the cited source using a SHA-256 hex digest recorded at ingestion in
`digests` or the FHIR attachment's base64 SHA-1 `hash`. The writer checks the
supplied digests before running OCR. The included
adapter renders each page with PDF.js and extracts word boxes with Tesseract.js
7. In the browser, configure PDF.js with a same-origin worker and serve the
Tesseract worker, WASM core and language data from your app. For example:

```ts
import { GlobalWorkerOptions } from "pdfjs-dist";
import { createWorker, OEM } from "tesseract.js";
import { createPDFSourceOCR, writeRedactedPPP } from "portable-patient-pdf";

GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.mjs";
const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: "/ocr/worker.min.js",
    corePath: "/ocr/tesseract-core-lstm.wasm.js",
    langPath: "/ocr",
    gzip: false,
    cacheMethod: "none",
    workerBlobURL: false,
});
try {
    const recognizeSourcePDF = createPDFSourceOCR({
        tesseract: worker,
        pdfAssets: {
            standardFontDataUrl: "/ocr/standard_fonts/",
            cMapUrl: "/ocr/cmaps/",
            wasmUrl: "/ocr/wasm/",
        },
    });
    const pdf = await writeRedactedPPP(input, { ...runtime, recognizeSourcePDF });
    // Save the validated PDF.
} finally {
    await worker.terminate();
}
```

Place `eng.traineddata` and the core's matching WASM binary in that asset
directory. The optional `pdfAssets` directories hold the matching PDF.js
resources. The application owns the workers and assets. Node integrations can
supply a canvas factory and convert the canvas to PNG for the Tesseract worker,
as in the distributed source OCR fixture.

Text-layer words must agree with rendered OCR. Where the evidence is ambiguous,
incomplete or outside the adapter's supported layouts, the writer records
`not-shown` and passes a source notice to the renderer. The adapter currently
limits each PDF to 32 MiB, 32 pages, five million rendered pixels per page,
and 16 million pixels per embedded image. It accepts simple horizontal
left-to-right layouts. Scan-only pages must agree across normal and
contrast-boosted recognition. Precomputed `evidence` remains available for callers
that have their own rendered-page OCR workflow. Supply one of `pdf` or
`evidence` per source.

The scan path depends on what OCR recognizes and what the documented identifier
rules can detect. Review the visible output before sharing sensitive material.
The audit checks emitted scan text for known values and OCR-confusable names.

The audit supports regenerated text pages. It rejects tagged pages, outlines,
opaque data, and graphics it cannot inspect. The caller supplies the independent
output validator, as with original shares.

With a locally built qpdf module, the additional package tests are:

```sh
node node_modules/portable-patient-pdf/test/bounded-smoke.mjs ./qpdf.mjs
node node_modules/portable-patient-pdf/test/audit-smoke.mjs ./qpdf.mjs ./sRGB.icc
# Install pdf-lib, @pdf-lib/fontkit, @napi-rs/canvas, and tesseract.js@7.0.0 in the test project.
node node_modules/portable-patient-pdf/test/redacted-release-smoke.mjs ./qpdf.mjs ./sRGB.icc ./NotoSans-Regular.ttf /path/to/tessdata
```

For the complete local smoke run from the installed tarball, use
`test/run-local-conformance.mjs`. In addition to the browser and rendering
test dependencies above, it uses qpdf and veraPDF on PATH and an independently
installed Python reader. Pass the WASM factory, sRGB profile, test font,
prepared original-style fixture pages, Python executable, tessdata directory containing
`eng.traineddata`, and optional HL7 validator jar in that order.

To check the public synthetic original against IPS 2.0.1, and the
three transformed versions against FHIR R4, use
`node node_modules/portable-patient-pdf/test/fhir-smoke.mjs /path/to/validator_cli.jar`.
The test pins HL7 validator 7.0.10 and uses the local FHIR R4 and IPS package
cache. Set `PPP_JAVA` if Java is installed outside PATH.
