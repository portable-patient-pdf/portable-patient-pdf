# Reproduce PPP 1 verification

Use Node.js 24.20 or later, Python 3.11 or later, qpdf, veraPDF, Emscripten
6.0.9, Noto Sans Regular, an sRGB ICC profile, and English Tesseract language
data. On Debian-derived systems the test assets are available as
`fonts-noto-core`, `icc-profiles-free`, and `tesseract-ocr-eng`. Use the
package's open font and ICC assets with their original notices.

For the [John Tester gallery](examples/john-tester/README.md), follow the
[separate build and verification instructions](tools/john-tester/README.md).
Verify the checked-in downloads before linking them from the help site.
The small package examples below exercise the distribution itself.

Build the TypeScript and Python distributions from this checkout.

```sh
python -m venv /tmp/ppp-python
/tmp/ppp-python/bin/python -m pip install ./python
/tmp/ppp-python/bin/python -m unittest portable_patient_pdf.tests.test_reader
cd typescript
npm ci
npm test
npm run build:qpdf
mkdir -p /tmp/ppp-consumer
npm run pack:release -- --pack-destination /tmp/ppp-consumer
cd /tmp/ppp-consumer
npm init -y
npm install ./portable-patient-pdf-0.1.0.tgz pdf-lib @pdf-lib/fontkit esbuild playwright @napi-rs/canvas tesseract.js@7.0.0
npx playwright install chromium
```

Use the installed example script to generate prepared pages and synthetic shares.
Then run the full packaged suite. Replace the asset paths with their local paths.

```sh
package=node_modules/portable-patient-pdf
node "$package/test/example-shares.mjs" ./examples /path/to/sRGB.icc /path/to/NotoSans-Regular.ttf
node "$package/test/run-local-conformance.mjs" "$package/dist-qpdf/qpdf.mjs" \
    /path/to/sRGB.icc /path/to/NotoSans-Regular.ttf ./examples/prepared.pdf \
    /tmp/ppp-python/bin/python /path/to/tessdata /path/to/validator_cli.jar
```

The optional HL7 validator argument is the validator 7.0.10 JAR. Its test
uses the local R4 and IPS 2.0.1 package cache. Chromium requests are served
by a loopback fixture server using installed assets. Redaction fixtures
exercise known failure cases. A digest match checks the attachment bytes
against the stored digest. It does not establish authorship or verify the
visible pages.

Release artifacts include the npm archive with its WASM notices, the Python
wheel and source distribution, the FHIR R4 definitions, and synthetic examples.
Verify their digests using the release checksum file.
