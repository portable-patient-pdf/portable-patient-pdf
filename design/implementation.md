# PPP 1 implementation plan

The public implementation starts at an already structured FHIR document. It accepts prepared page content and source documents. Clinical extraction, record modeling, and application-specific share flows live in the application that supplies that input.

## TypeScript

1. Port the PDF object assembly to a qpdf WebAssembly adapter with a pinned, reproducible build and documented third-party licenses. Export the same TypeScript API in Node and browsers. Keep input buffers alive for the qpdf handle's lifetime and test against both runtimes.
2. Implement parsed discovery, bounded attachment reads, and digest reporting. Use the manifest major as authoritative, compare it to XMP, and keep format recognition distinct from conformance. The core API returns data or an explicit error. A CLI can choose filenames for extraction, and no reader follows addresses embedded in the PDF.
3. Build the writer from prepared pages, structured FHIR, source files, and manifest inputs. Generate attachment names, page spans, and metadata from the actual output plan. Compute hashes from the exact serialized attachment bytes. Inspect the written file before returning it. Require a PDF/A validator in release conformance testing.
4. Implement the public redaction engine from the documented rules, with fixtures for all four styles. A redacted export must construct its pages and attachments from the redacted data. A source text or rendering step that cannot establish the required redaction behavior must fail closed. Run the leak check on the assembled bytes, including page text, every embedded JSON file, PDF Info, and XMP.
5. Test in Node and in a real browser. Check the installed npm tarball in both environments with the WASM files and test fixtures from that tarball.

## Python

The reader reports format major, redaction status, and digest results. It offers the JSON data through a library and CLI. Tests ship in both the wheel and source distribution. Add source extraction only with an explicit file-type check, generated output names, and resource bounds. Support additional PDF stream encodings only with bounded decoding.

## Shared conformance

Keep the fixture generator and assertions in this repository. Use synthetic records and reserved identifiers. Distribute small fixtures and tests with the packages so a consumer can reproduce the core behavior from an installed artifact.

| Test | Expected result |
|---|---|
| TypeScript writes original PPP 1 | TypeScript and Python read the same manifest and FHIR attachment bytes. The file passes external PDF/A and profile validation. |
| TypeScript writes labeled, aliased, and blocked PPP 1 | Both readers report redaction. Digests match. Original source bytes and injected identifying canaries are absent from all applicable output surfaces. |
| Metadata is compressed or represented through object streams | Readers recognize PPP by structure. |
| The format major is newer or disagrees across manifest and XMP | Readers report the specific condition and decline clinical import under PPP 1 rules. |
| The file exceeds configured attachment or depth limits | Readers reject it before releasing the affected content. |
| Attachment checksums disagree | Readers report the mismatch without presenting the record as verified. |
| A PDF is produced by an independent writer | Readers agree on the outcome using the same tests. |

Before publishing packages, verify the clean source distributions independently of CareBrief. Publish the supported runtime matrix, the redaction rules and known limits, and commands to reproduce each result. CareBrief can run the same fixtures against its native output.

## Redaction boundary

A PPP carries human-readable pages and machine-readable records. Recipients
can extract the FHIR or import it without seeing the pages. The redacted
writer therefore owns the policy from structured input through final PDF.

Integrators provide the FHIR document, the redaction style, and any identifying
values known to their workflow. The writer combines those values with the
identifiers it discovers in FHIR. The same originals feed the final audit,
independently of the replacement strings. A renderer sees the transformed
record and safe source descriptions. It cannot clear an audit finding.
When source text cannot be verified within the supported evidence rules,
the writer emits a source notice.

The packaged smoke test exercises the public writer and reader. It inspects
the extracted FHIR, checks reference integrity and clinical values, and
injects an integrator-supplied identifier into rendered pages to confirm
that the assembled file is rejected.
