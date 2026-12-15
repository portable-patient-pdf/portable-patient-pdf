# When a copy looks right but something is missing

Start with the [J02 specialist PDF](J02-specialist.pdf). The original has
three pages and three attachments. You should be able to see the same glucose
result on pages 2 and 3 and recover a one-page lab PDF. A viewer that hides
attachments can still display all three pages.

**Keep the original download.** If a file has been edited, converted, flattened
or printed to PDF, try the original in a viewer with an Attachments panel.
For the examples you can also [verify the complete downloads](../../tools/john-tester/README.md).
If a real file is damaged, ask the sender for the original through the agreed
channel. Don't upload it to a public repair site.

## Troubleshooting exercises

These are failure scenarios for testing a receiver. The links point to intact
fictional originals. No damaged copies are mixed into the [gallery](README.md).

| Test | Symptom | What a receiver should do |
| --- | --- | --- |
| D01 · [J02](J02-specialist.pdf) | All attachments disappear after a PDF rewrite. The visible inventory still lists them. | Confirm with a reader that can enumerate attachments. Report the loss and skip import. See [#7](https://github.com/portable-patient-pdf/portable-patient-pdf/issues/7). |
| D02 · [J02](J02-specialist.pdf) | The pages look normal but copying or searching text gives nonsense. | Compare extracted text with the original. Record the viewer and conversion route. A digest match can coexist with broken text. See [#8](https://github.com/portable-patient-pdf/portable-patient-pdf/issues/8). |
| D03 · [J02](J02-specialist.pdf) | The data exists but `source-1.pdf` is missing. | Report exactly which original is missing. Compare [J04b](J04b-pages.pdf), whose author intentionally left out that file. |
| D04 · [J02](J02-specialist.pdf) | An embedded value changed without a matching digest update. | Block import and identify the failed attachment. Preserve the input for review. |
| D05 · [J02](J02-specialist.pdf) | The printed unit differs from the data. Attachment digests still match. | Flag the disagreement and review the lab report. The PPP 1 digests do not cover page content. |
| D06 · [J01](J01-archive.pdf) | A transfer stops early. A preview may still open. | Check the complete file against a trusted copy. Recover both originals before treating this as a usable archive. |
| D07 · [J01](J01-archive.pdf) | The reader does not support the file’s format major. | Report the version, preserve the file and use a compatible reader. |
| D08 · [J02](J02-specialist.pdf) | The open test chart belongs to a different person. | Stop before merging. A readable document or a matching name cannot prove that two records belong together. |

A checksum can detect a change relative to a known value. It cannot
authenticate a sender or establish that the contents are accurate.
