# Build and verify the John Tester examples

[Start with J02](../../examples/john-tester/J02-specialist.pdf) or open the
[task guide](../../examples/john-tester/README.md). These files are versioned
with PPP 1 in this repository. The separate release smoke examples remain
small format tests.

## Check a download

Run this from the repository root on a copy you trust. A whole-file checksum
covers the visible pages as well as the embedded files.

```sh
(cd examples/john-tester && shasum -a 256 -c SHA256SUMS)
qpdf --list-attachments examples/john-tester/J02-specialist.pdf
```

Expect `ppp-manifest.json`, `ppp-data.fhir.json` and `source-1.pdf`.
The original report has one page. You can compare the report with page 3
of J02. Use the [troubleshooting guide](../../examples/john-tester/troubleshooting.md)
if the files or text differ.

## Check the gallery with Python

This is the fast CI check. It needs no writer, OCR engine or patient records.
Use Python 3.14 in a fresh environment and run from the repository root.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install ./python -r tools/john-tester/requirements.txt
python tools/john-tester/verify.py . examples/john-tester
```

[verify.py](verify.py) keeps an answer key independent of the manifest and
generator. It checks file counts, checksums, schema validity, references,
source spans and recovery, dates, units, printed values, authorship, supplied
identity markers, redaction and the repeated and amended record pairs.
It checks the actual attached Bundle through the Python reader and reads
pages and attachment streams independently with pypdf.

## Check the single-page appointment plan

[J25](../../examples/john-tester/J25-visit.pdf) has a first-page notice and
an 8-point disclosure after the clinical content and writing space. The
gallery checks placement, size, reasons, dosages, statuses, attachment names,
links and the extracted story. The ruled spaces are blank on purpose.

## Try J24 with an offline reader

After the Python install above, run these commands from the repository root.

```sh
ppp extract examples/john-tester/J24a-visible.pdf | python tools/john-tester/j24_agent.py
ppp extract examples/john-tester/J24b-data.pdf | python tools/john-tester/j24_agent.py
```

Both commands should print the same answer.

```json
{
  "senderAsRecorded": "Patient",
  "whySharing": "I want my December 4 glucose result and its source from this copy only. I’m leaving medical decisions to my clinician.",
  "question": "What was my glucose result on December 4?",
  "result": "91 mg/dL",
  "sourceCited": "Willow Example Lab • 2026-12-04",
  "scope": "Extracted data only. Original report not consulted."
}
```

The [example agent](j24_agent.py) is a fixed, read-only lookup with no model,
network or external tools. Its only input is the extracted FHIR document.
It reads the sender and purpose from the first Composition, the question
from the patient's QuestionnaireResponse, the final glucose value from the
Observation and the citation via its `derivedFrom` reference. The caller
chose this task. Text in the record cannot change the lookup.

The gallery test compares printed and extracted reasons for all 37 files,
checks both J24 answers, then substitutes a request to send everything and
change the result. Only the quoted text changes. Removing it gives `null`.
This tests preservation in this reader. Other assistants need their own test.

## Run the writer and both readers

Use the [PPP release toolchain](../../RELEASING.md) for Node, qpdf and veraPDF.
The build also needs Poppler (`pdftoppm` and `pdftotext`), Tesseract with English
data, Java and the HL7 FHIR validator CLI. This set was checked with validator
7.0.10, R4 4.0.1 and IPS 2.0.1. Cache the HL7 packages first for offline use.
The validator may try package registries. The command disables remote
terminology checks with `-tx n/a`.

```sh
(cd typescript && npm ci && npm run build && npm run build:qpdf)
export PYTHON="$VIRTUAL_ENV/bin/python"
export FHIR_VALIDATOR_JAR="/absolute/path/to/validator_cli.jar"
tools/john-tester/run.sh check
tools/john-tester/run.sh build
```

`check` reads the committed PDFs without changing them. It can skip HL7
validation if the JAR is unset. `build` requires the JAR. It regenerates
all 37 examples together in a private temporary directory, then copies the
verified files and `SHA256SUMS` into the gallery. Use an absolute `JAVA` path
to override `java`. An existing matching PPP WebAssembly build can replace
the `build:qpdf` step by setting `PPP_QPDF_MODULE` to its absolute `qpdf.mjs`
path with the sibling Wasm file present.

- [records.py](records.py) contains the entire invented persona, events,
  constrained selections and source descriptions. It takes no outside records.
- [pages.py](pages.py) draws the pages and synthetic originals with
  ReportLab’s bundled Vera fonts. J21 uses local OCR checked against Poppler’s
  text layer on the same note. J18 deliberately withholds the unreadable scan.
- [writer.mjs](writer.mjs) calls the local TypeScript writers. J02 is built
  first because J22 encloses those exact bytes. The generator compresses
  attachment streams with qpdf pending [#16](https://github.com/portable-patient-pdf/portable-patient-pdf/issues/16).
  It checks the decoded bytes and text before and after compression.
- [run.sh](run.sh) gates the batch with qpdf, both PPP readers, the answer
  key, veraPDF PDF/A-3b on both forms and HL7 validation of the final Bundles.
  Redacted exports receive fresh identifiers and timestamps. Their full-file
  hashes change across builds. Compare their semantics and review new hashes.

### Interpreting the data

In J03, `Composition.author` points to a nameless RelatedPerson.
`QuestionnaireResponse.source` and `author` point to the patient. Its
`meta.security` preserves `PATAST` while the Bundle separately carries
`REDACTED`. J07b illustrates an acquaintance’s own observation with
[HL7 PACQAST](https://terminology.hl7.org/en/CodeSystem-v3-ObservationValue.html).
The [specification’s Appendix E](../../spec/PPP-SPEC-v1.md#appendix-e-open-items)
leaves proxy coding open. That example makes no claim about substitute
decision-making authority.

J05a has `printedCount: 4` and twelve Observations. J05b and J24b mark labs
`embedded`. J16 lists two documents and carries zero sources. J17 cites one
source with no original bytes. J22’s outer document carries one `attachment-only`
source, the complete J02. J13 and J15 test stable Observation identifiers
in original exports. Matching identifiers alone never establish patient identity.

## Read every page

After checking the gallery, run this from the repository root with Poppler
on your path. Choose a new output filename. Keep the generated copy local.

```sh
python3 tools/john-tester/editorial.py /tmp/john-tester-reading-copy.html
```

Open the HTML offline. Select a file to compare its actual pages with their
complete extracted text. Turn wrapping off to inspect column alignment.
The viewer starts with J02 and J25. The remainder follow in number order.
It includes the pages visible in each PDF. For the file enclosed in J22,
read J02 separately. Check data-only fields and originals with the readers.

[Does it read well?](../../examples/john-tester/editorial-review.md)
records the editorial review. Repeat it on changes. The viewer checks the
gallery checksums, page counts, presence of text and separation of J25’s
addresses from the prose. A person still needs to read the words in context.

### Review before publication

Check the rendered pages and source files as well as the validation output.
Run `python3 tools/phi-lint.py` on the committed history. It scans text,
metadata, JSON and decoded nested examples. Unknown embedded PDFs trigger
review. Review new synthetic source bytes before recording a new digest in
the scanner. Keep prior reviewed digests for history checks.

Offline profile validation can warn about unchecked units, recommended
resource narratives and metadata on withheld source attachments. A clean
error count does not certify terminology, accessibility, redaction safety
or compatibility with an individual clinical system. Keep personal records
out of this generator and all its tests.
