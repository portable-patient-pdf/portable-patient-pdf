# Portable Patient PDF

**Extract → Redact → Adapt → Publish → Repeat**

We propose Portable Patient PDF (PPP) as an exchange format for agent-assisted
health record sharing. PDF gives a person a document they can open and review.
FHIR gives receiving software a structured clinical record with clinical
detail. Both travel in the same file.

An agent can prepare a share for a specialist and adapt another for a
caregiver. The person authorizing each share can review what goes with it.
The [PPP Sharing Constitution](CONSTITUTION.md) sets out that disclosure
responsibility.

## PPP 1

- [Specification and schemas](spec/PPP-SPEC-v1.md)
- [About the format](https://portable-patient-pdf.github.io/about/) and
  [how to read a share](https://portable-patient-pdf.github.io/read/)
- [FHIR definitions](fhir/) and [reproducing conformance checks](RELEASING.md)
- [Release downloads and synthetic examples](https://github.com/portable-patient-pdf/portable-patient-pdf/releases/tag/ppp-1)

| Runtime | Included |
| --- | --- |
| [TypeScript for Node.js and browsers](typescript/) | Read, write, and redact PPP shares. The package includes the qpdf WebAssembly backend and has an optional local Tesseract.js adapter for source PDF OCR. |
| [Python](python/) | Read a PPP, extract its FHIR Bundle, and report attachment digest results. |

Redaction is a public, auditable feature. Its published rules, implementation,
and regression cases describe the transformations and their limits. Scan text
depends on what OCR recognizes, and redaction can miss identifying information.
The [specification](spec/PPP-SPEC-v1.md#10-redaction) describes the supported
redaction styles and their guarantees.

PPP 1 is the format major. The TypeScript and Python packages have independent
package versions. The file contract is open to implementations in any language.
We welcome feedback and interoperability reports.

The packages use the MIT license. The specification, schemas, and FHIR
definitions use [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
