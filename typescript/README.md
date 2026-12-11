# Portable Patient PDF for TypeScript and JavaScript

This preview exposes the PPP 1 JSON reader as JavaScript with TypeScript declarations. It parses a PDF with PDF.js and reports checksums and redaction status.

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

For source text, supply normalized word boxes from rendered-page OCR and from
the PDF text layer, if one exists. Ambiguous or incomplete evidence produces a
notice. The audit checks emitted pages for OCR-confusable names when scan text
was used. Supply the OCR engine separately.

The audit supports regenerated text pages. It rejects tagged pages, outlines,
opaque data, and graphics it cannot inspect. The caller supplies the independent
output validator, as with original shares.

With a locally built qpdf module, the additional package tests are:

```sh
node node_modules/portable-patient-pdf/test/bounded-smoke.mjs ./qpdf.mjs
node node_modules/portable-patient-pdf/test/audit-smoke.mjs ./qpdf.mjs ./sRGB.icc
# Install pdf-lib and @pdf-lib/fontkit in the test project for this smoke test.
node node_modules/portable-patient-pdf/test/redacted-release-smoke.mjs ./qpdf.mjs ./sRGB.icc ./NotoSans-Regular.ttf
```

For the complete local smoke run from the installed tarball, use
`test/run-local-conformance.mjs`. In addition to the browser and rendering
test dependencies above, it uses qpdf and veraPDF on PATH and an independently
installed Python reader. Pass the WASM factory, sRGB profile, test font,
prepared original-style fixture pages, Python executable, and optional HL7 validator jar in that order.

To check the public synthetic original against IPS 2.0.1, and the
three transformed versions against FHIR R4, use
`node node_modules/portable-patient-pdf/test/fhir-smoke.mjs /path/to/validator_cli.jar`.
The test pins HL7 validator 7.0.10 and uses the local FHIR R4 and IPS package
cache. Set `PPP_JAVA` if Java is installed outside PATH.
