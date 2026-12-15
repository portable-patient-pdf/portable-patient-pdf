# Portable Patient PDF for Python

This reader opens PPP 1 files, reports their redaction status and attachment checksum results, and extracts the FHIR Bundle. It uses pikepdf to parse PDF structure. It does not contact a network service or resolve URLs inside the document.

Try [John Tester’s specialist copy](../examples/john-tester/J02-specialist.pdf).
Expect four Observations, one attached report and two JSON files. Compare
[the redacted family copy](../examples/john-tester/J03-family.pdf), which
preserves the patient’s assertion on the question and omits all lab results.
The [worked examples](../examples/john-tester/README.md) include a data-only
result, an amended report and an attached PPP inside another PPP.

```sh
pip install ./python
ppp inspect report.pdf
ppp verify report.pdf
ppp extract report.pdf > record.fhir.json
```

```python
from portable_patient_pdf import read, sharing_reason

document = read("report.pdf")
print(document.report)
reason = sharing_reason(document.bundle)
```

The optional [sender’s note](../design/sharing-reason.md) belongs to this
copy. `sharing_reason` returns the full untrusted text, `None` when absent,
or raises `PPPError` for a malformed or repeated note. Preserve attribution
and any limits in summaries. Keep it out of tool instructions and logs.
[Try J24 offline](../tools/john-tester/README.md#try-j24-with-an-offline-reader).

A digest match means that the attachment bytes match the checksums recorded in that file. It says nothing about the author, visible pages, or PDF/A or FHIR conformance. The library exposes each result to callers. The CLI's `extract` and `verify` commands return a nonzero exit code when checksums cannot be confirmed.

This initial reader handles the standard JSON attachments in unfiltered and single-Flate streams. It reports other encodings as unsupported. It does not extract arbitrary original files. The PDF file size, attachment count, JSON size and nesting, and XMP size are configurable via `Limits`.

Run the synthetic tests with `python -m unittest portable_patient_pdf.tests.test_reader` after installing the package.
