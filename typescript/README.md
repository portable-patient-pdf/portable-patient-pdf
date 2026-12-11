# Portable Patient PDF for TypeScript and JavaScript

This preview exposes the PPP 1 JSON reader as JavaScript with TypeScript declarations. It parses a PDF with PDF.js and reports checksums and redaction status.

```js
import { readPPP } from "portable-patient-pdf";

const result = await readPPP(pdfBytes);
console.log(result.major, result.redacted, result.dataDigest);
```

For browsers, configure a PDF.js worker for the matching `pdfjs-dist` version and pass it as `readPPP(bytes, { worker })`, or configure PDF.js's worker source before calling the reader. The included browser smoke test opens a synthetic PPP using a real worker in Chromium.

Use the reader with files from sources you trust while parser isolation and bounded decompression are in development. File size and attachment count are checked before requesting attachment bytes. The PDF.js adapter checks JSON size after PDF.js decodes the stream. Digests only compare attachment bytes with the checksums stored in the same file.

The npm tarball includes the plain JavaScript tests and their synthetic PDF fixtures. From an installation directory, run `node node_modules/portable-patient-pdf/test/reader.test.mjs`.

To run the browser smoke test, install `esbuild` and `playwright` in the consumer test project, run `npx playwright install chromium`, then run `node node_modules/portable-patient-pdf/test/browser-smoke.mjs`.

If the Python reader is also installed, compare the two packages with `node node_modules/portable-patient-pdf/test/reader-parity.mjs /path/to/python`.
