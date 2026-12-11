# Portable Patient PDF

Portable Patient PDF puts a readable health summary and its underlying FHIR record in one file. The sender chooses what to include and who receives it.

- [PPP 1 draft specification and schemas](spec/PPP-SPEC-v1.md)
- [About the format](https://portable-patient-pdf.github.io/about/)
- [How to read a Portable Patient PDF](https://portable-patient-pdf.github.io/read/)

## Implementation architecture

Portable Patient PDF is a file format. Any language can implement it. PPP 1 is our first format draft. We welcome feedback, independent implementations, and interoperability reports. The [Python reader and its synthetic tests](python/) are in this repository. The TypeScript implementation and full conformance kit are in development.

| Runtime | Planned package | Why it exists |
|---|---|---|
| TypeScript in browsers and Node.js | Reader, writer, redaction and validation | Web apps can generate and inspect files in the browser. The same package can support command-line and agent workflows in Node.js. PDF assembly uses qpdf compiled to WebAssembly. |
| Python | Reader and checker | Python is a natural fit for extracting the attachments, checking fixity and consuming the FHIR record in scripts and data workflows. |

CareBrief uses Swift on iOS and macOS and checks its output against the same file contract and conformance fixtures. The public packages are TypeScript and Python. A writer takes an already structured FHIR bundle, manifest inputs and source documents. The CareBrief app creates those inputs and owns its clinical extraction, classification, enrichment and record-to-FHIR mapping.

The public TypeScript release includes the redaction engine. The source, documented rules and limits, synthetic examples, and leak checks let anyone audit what a given redaction style does.

A Python-only implementation is a reasonable choice for a server or CLI tool. It can implement the same reader, writer and redaction contract. Teams writing files should validate their outputs against the shared conformance checks, including PDF/A and the rules for redacted content. The planned Python package here focuses on reading and checking.

The specification and schemas are licensed under [Creative Commons Attribution 4.0 International](https://creativecommons.org/licenses/by/4.0/).
