# PPP 1 local release review

No code or distributions have been published from this work. These are review findings for the local integration, not changes to the published specification.

## Verified locally

- The installed npm tarball passes its shipped unit tests and Chromium reader smoke test.
- The qpdf-backed reader checks an encoded size bound and stops decoding a Flate attachment when its expanded bytes exceed the configured limit.
- The original writer retains exact FHIR and source bytes under qpdf and veraPDF PDF/A-3b verification. Both installed readers accept the result.
- The three regenerated redaction styles pass veraPDF with embedded fonts. The final-byte audit catches deliberately reintroduced values in pages, Info, XMP, FHIR JSON, and the manifest. Manifests cite fresh resource IDs and carry notices for sources that cannot be safely rendered.
- A separately generated synthetic IPS Bundle exercises the structured redactor at larger scale. Its redacted result passes the pinned HL7 validator against FHIR R4 core with zero errors. The public minimal fixture separately passes IPS 2.0.1 with no application allowlist, and its three redacted variants pass R4 core validation.

## Resolved in the local draft and implementation

- The rules now distinguish clinical dates from export-time metadata and keep fresh UUIDs as export identity. Independent writers may agree on the export clock value.
- The source evidence path retains text-layer spelling only when independently recognized words agree by spelling and position. It refuses ambiguous or incomplete evidence, matches common source identifiers and OCR-confused names, and independently checks the emitted pages for those leaks. An unsupported source becomes `not-shown`. The tests cover verified text and notice fallback in every redacted style.

## Release review still needed

- The TypeScript adapter can produce source evidence locally from source PDFs using PDF.js and a caller-configured Tesseract.js worker. Callers may also supply their own evidence. Review scan output for recognition errors and identifiers outside the documented rules.
- The post-write audit refuses tagged pages, outlines, opaque data, and PDF graphics outside the supported text renderer. A broader renderer or attachment surface needs a corresponding independent audit.
- Review the bundled WASM notices and the local specification wording before public distribution. All edits and distribution testing remain local.

## Independent review follow-up

The Compound Engineering review of local commit `09d08f9` found ten actionable
issues. Five were high priority. The follow-up patch covers all ten: redaction
and audit coverage for FHIR text, name parts and Link annotations; refusal of
unsupported FHIR modifiers; OCR-split source identifiers; valid observation time
types; actual source page bounds; duplicate-key enforcement; default reader
bounds; and a separate installed writer-artifact CI job.

The checked local release tarball passed Node, Chromium, Python parity, qpdf,
veraPDF, and pinned HL7 verification. The new writer CI command ran locally in
Node and Chromium, including its structural writer tests. The hosted workflow
has not run on the unpublished changes.

## OCR and redaction review

OCR is an optional input to the TypeScript source-text redactor. It uses
PDF.js rendering and a caller-configured Tesseract.js worker. The writer checks
original bytes against a recorded source digest and carries only regenerated
text or a source notice. The PPP format and the reader require no OCR.

Local review found cases involving split identifiers, omitted low-contrast
words, source identity, unusable text layers, decoded images, source
fingerprints, alias mutation, and reading order. The implementation now checks
those cases and preserves recognized line boundaries. The source tests start
from ordinary synthetic PDFs and extract the emitted PDF's text independently.
They exercise both real workers in Chromium and Node and include a readable
first page followed by an unreadable second page.
