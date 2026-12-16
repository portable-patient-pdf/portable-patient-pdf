# Portable Patient PDF

**[Open John Tester’s specialist copy (J02, PDF)](examples/john-tester/J02-specialist.pdf)**
and find his question on page 1, four results on page 2 and the lab’s own
report on page 3. John and his records are fictional.

Portable Patient PDF (PPP) lets a patient or trusted helper keep and share
a clinical record in one file. The pages open in an ordinary PDF viewer.
The disclosure explains what travels with the record, including any original
files and the structured FHIR data that compatible software can read.

John keeps [two reports in his archive](examples/john-tester/J01-archive.pdf)
and sends [just his question to family](examples/john-tester/J03-family.pdf).

[Print John’s one-page appointment plan](examples/john-tester/J25-visit.pdf).
His question comes first. A short notice points to the file details at the end.

The **[guide to all 25 scenarios](examples/john-tester/README.md)** shows how
to compare copies, recover originals and spot data that goes beyond the pages.

**[Why I’m sharing this](design/sharing-reason.md)** lets the sender explain
what they want from this copy in their own words. See how [J24](tools/john-tester/README.md#try-j24-with-an-offline-reader)
carries the request and its limits from the cover into a data-only answer.
The [research notes](design/patient-intent-and-confidentiality.md) explore
confidentiality, requests and recipient commitments.

In a [2024 U.S. national survey](https://healthit.gov/data/data-briefs/individuals-access-and-use-patient-portals-and-smartphone-health-apps-2024/),
59% of people reported multiple online records or patient portals. Only 7%
reported using an app to bring information from different portals together.

An assistant can help prepare a copy for each recipient. The person authorizing
it needs to know what will be shared. The [PPP Sharing Constitution](CONSTITUTION.md)
describes that responsibility.

## PPP 1

- [Troubleshooting missing files or broken text](examples/john-tester/troubleshooting.md)
- [Build and verify the examples](tools/john-tester/README.md)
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
