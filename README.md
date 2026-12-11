# Portable Patient PDF

Portable Patient PDF puts a readable health summary and its underlying FHIR record in one file. The sender chooses what to include and who receives it.

- [Version 2 draft specification and schemas](spec/PPP-SPEC-v2.md)
- [About the format](https://portable-patient-pdf.github.io/about/)
- [How to read a Portable Patient PDF](https://portable-patient-pdf.github.io/read/)

## Implementation architecture

Portable Patient PDF is a file format. Any language can implement it. The specification and schemas are available here today. The reusable implementations and conformance kit are planned.

| Runtime | Planned package | Why it exists |
|---|---|---|
| Swift on iOS and macOS | Reader, writer, redaction and validation | CareBrief needs to generate and inspect PDFs on-device. Native rendering and a bundled qpdf library keep the PDF pipeline usable in the shipping iOS app. |
| TypeScript in browsers and Node.js | Reader, writer, redaction and validation | Web apps can generate and inspect files in the browser. The same package can support command-line and agent workflows in Node.js. PDF assembly uses qpdf compiled to WebAssembly. |
| Python | Reader and checker | Python is a natural fit for extracting the attachments, checking fixity and consuming the FHIR record in scripts and data workflows. |

The Swift and TypeScript packages share the file contract and synthetic conformance fixtures. Each runs in its own runtime. A writer takes an already structured FHIR bundle, manifest inputs and source documents. The CareBrief app creates those inputs and owns its clinical extraction, classification, enrichment and record-to-FHIR mapping.

A Python-only implementation is a reasonable choice for a server or CLI tool. It can implement the same reader, writer and redaction contract. Teams writing files should validate their outputs against the shared conformance checks, including PDF/A and the rules for redacted content. The planned Python package here focuses on reading and checking.

The specification and schemas are licensed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
