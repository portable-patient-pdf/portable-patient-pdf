# Portable Patient PDF (PPP): specification, version 1

**Status:** PPP 1 draft, 2026-12-15. Feedback, independent implementations, and interoperability reports are welcome.
**Schemas:** [ppp-manifest.schema.json](ppp-manifest.schema.json), [ppp-redaction.schema.json](ppp-redaction.schema.json), [PIICategory.schema.json](PIICategory.schema.json).
**License of this text when published:** CC BY 4.0.

The words SHALL, SHALL NOT, SHOULD, SHOULD NOT and MAY are used as in RFC 2119. Sections marked *(informative)* carry no requirements. In every other section, a statement in the present tense without one of those words is a requirement on the conformance class the section applies to, with the force of SHALL. Table cells in such sections are requirements.

**Fixed identifiers**

| What | Value |
|---|---|
| Format name | Portable Patient PDF |
| Short name | PPP |
| Specification address | `https://portable-patient-pdf.github.io/spec/1/` |
| XMP namespace | `urn:ppp:pdfa:PatientDocument#` |
| XMP prefix | `ppp` |
| FHIR canonical base | `https://portable-patient-pdf.github.io/fhir/` |
| About page | `https://portable-patient-pdf.github.io/about/` |
| Reading page | `https://portable-patient-pdf.github.io/read/` |
| Format major | `1` |
| Data file | `ppp-data.fhir.json` |
| Manifest file | `ppp-manifest.json` |
| Redaction manifest file | `ppp-redaction.json` |

These identifiers are fixed for PPP 1. The namespace and core attachment names carry across format majors. The specification and schemas are published under the versioned specification address.

---

## 1. What a Portable Patient PDF is

A Portable Patient PDF is one PDF file that a person can read and a program can load. Its pages hold a health summary written for a chosen audience. The same file carries the data behind those pages as a standard FHIR document, a manifest that says what the file contains and where each value came from, and, when the sender chooses, the original records.

The file is about one patient. The **sender** is that patient, or a **proxy** acting for them: a parent, or someone who looks after them. The sender makes the file, holds it and decides who gets it. Nothing in the format needs a server, an account or the app that wrote it.

### 1.1 Portability levels

A file is as portable as its weakest hop. This specification names five levels and says what carries each.

| Level | Name | The receiver can… | Carried by |
|---|---|---|---|
| 0 | Readable | open it and read every page, on screen or paper | Page content, embedded fonts |
| 1 | Extractable | select, search, hear and extract the text correctly | Text layer, Unicode mapping, reading order |
| 2 | Structured | pull the coded data out with generic tools | Attachments, MIME types, XMP |
| 3 | Round-trip | load everything the file carries into a conforming reader with nothing lost | Manifest, data file, this specification |
| 4 | Trusted | tell that it is intact and who made it | Reserved. No version 1 file reaches it (section 11.3). |

Level 3 is about what the file carries, not the patient's whole record. A level says what the file carries and a reader can read. Whether the checksums match is reported beside the level, not folded into it (12.3).

### 1.2 Rules

1. **The pages come first.** Whatever a file prints is complete and correct as text on its own.
2. **Transparency.** The visible text describes everything the file contains. Nothing rides along undisclosed (section 5.2).
3. **Composition is a setting.** What a file carries, and what it prints in full, is chosen by the sender (section 6).
4. **The page speaks in the sender's voice, as description.** A writer SHALL NOT address commands to a reader or to an AI system in page text.
5. **The summary defers to the sources.** Where the summary and an original record differ, the original record is correct, and the page says so.
6. **No unchecked claims.** A writer SHALL NOT declare a conformance it has not established for that file. The declarations this covers are `pdfaid:part` and `pdfaid:conformance`, any PDF/UA declaration, and `meta.profile` in the data file.

### 1.3 Conformance classes

| Class | Does | Sections that bind it |
|---|---|---|
| **Writer** | Produces a file from already-structured input: a data file, a manifest and optional source documents | 3 to 9, 11 |
| **Redacting writer** | A writer that also produces redacted styles | Those, and 10 |
| **Reader** | Detects a file, lists and extracts its parts, checks fixity, reports the level the file is at | 11.2, 11.3, 12.1 to 12.3, 12.5 |
| **Importer** | A reader that loads the content into a record | Those, and 12.4 |

Sections 12.6, 13.4, 14 and 15 are informative. This specification does not cover how structured data is obtained from source documents. That is outside the format.

---

## 2. Terms

- **Sender:** the person who makes and shares the file: the patient, or a proxy.
- **Proxy:** a person acting for the patient, such as a parent or a caregiver.
- **Data file:** the FHIR document attached as `ppp-data.fhir.json`.
- **Manifest:** the JSON attached as `ppp-manifest.json`.
- **Source document:** a record the patient holds (a lab report, a visit summary) that the file carries or cites.
- **Group:** one kind of content a file can carry (section 6.1).
- **Composition:** the set of groups in a file and the state of each.
- **Audience:** who the pages were written for. It selects the wording ("voice") and the default composition.
- **Style:** the redaction style: `original`, `blocked`, `labeled` or `aliased`.
- **Fixity:** evidence that an attachment is unchanged since export. It is not evidence of who made the file, and it says nothing about the pages.

---

## 3. Container

### 3.1 PDF profile

1. The file SHALL be a PDF with the header `%PDF-1.7`.
2. The file SHALL conform to PDF/A-3 (ISO 19005-3). The declared level SHALL be one the writer has established for that file (rule 6). Level U is the target; level B is permitted; level A is permitted when the pages are tagged.
3. The file SHALL NOT be encrypted and SHALL NOT contain JavaScript, launch actions or an open action.
4. Every font used on a page SHALL be embedded.
5. The file SHALL carry an sRGB output intent.
6. The catalog SHALL NOT set `/PageMode /UseAttachments`.
7. Streams SHOULD be compressed, and attachment streams SHALL be. The XMP metadata stream SHALL NOT be compressed.
8. A writer SHOULD produce identical bytes from identical input. Timestamps come from the manifest's `generatedAt`, not from the clock at write time. Redacted styles are the exception: section 10.2 rule 5 requires values that differ on every export.

### 3.2 Attachments

Every attachment SHALL be listed in both the catalog `/AF` array and the `/Names /EmbeddedFiles` name tree. Each file specification SHALL carry `/F` and `/UF` (equal), `/Desc`, `/AFRelationship`, and an embedded stream with `/Subtype` (the MIME type) and `/Params` holding `/Size`, `/CreationDate` and `/ModDate`.

| Attachment | File name | MIME type | `/AFRelationship` | `/Desc` | Required |
|---|---|---|---|---|---|
| Data file | `ppp-data.fhir.json` | `application/fhir+json` | `Data` | `Health record as an HL7 FHIR R4 document` | Yes |
| Manifest | `ppp-manifest.json` | `application/json` | `Supplement` | `What this PDF contains and where each value came from` | Yes |
| Redaction manifest | `ppp-redaction.json` | `application/json` | `Supplement` | `How this PDF was redacted` | In redacted styles only |
| Source document | A name the writer generates (3.3) | The document's own type | `Source` | `Original record` | Per composition |

There SHALL be exactly one data file and exactly one manifest.

A source document is one of these types and no other: PDF, JPEG, PNG, TIFF, HEIC, plain text, and XML or JSON holding a clinical document (C-CDA or FHIR). A writer SHALL NOT attach any other type as a source document.

### 3.3 Attachment names

1. The three fixed names above SHALL be used exactly.
2. A source document's attachment name SHALL be generated by the writer from a safe alphabet (letters, digits, hyphen, underscore, one dot before the extension) and SHALL be unique within the file. The document's original name, if kept, goes in its DocumentReference's `description` as display text (7.4).
3. A reader SHALL treat every name in a file as untrusted input (section 12.2).

### 3.4 Size *(informative)*

Patient portals commonly cap uploads near 5 MB. A writer that inlines a source document's pages and also attaches the file carries it twice. When size matters, keep the pages and leave out the attached copy (`carriage: pages-only`, section 8.3), and say so in the About block.

---

## 4. Metadata

### 4.1 XMP

The XMP packet SHALL declare the namespace `urn:ppp:pdfa:PatientDocument#` with prefix `ppp` and SHALL include a PDF/A extension schema describing every `ppp` property it uses.

| Property | Type | Value | Required |
|---|---|---|---|
| `ppp:DocumentType` | Text | `PATIENT-DOCUMENT` | Yes |
| `ppp:SchemaVersion` | Integer | `1` | Yes |
| `ppp:SpecURL` | Text | The specification address | Yes |
| `ppp:DataFileName` | Text | `ppp-data.fhir.json` | Yes |
| `ppp:ManifestFileName` | Text | `ppp-manifest.json` | Yes |
| `ppp:RedactionFileName` | Text | `ppp-redaction.json` | When that file is attached |

A property for a file that is not attached SHALL be omitted, not written as zeros.

The XMP declares the file and names its attachments, and nothing more. The profile, the composition, the redaction style, the audience and every digest are in the manifest or the data file (sections 7, 8 and 11), so a reader never compares two copies. The time of export is `xmp:CreateDate`. The manifest is authoritative for the format major. A file whose XMP major disagrees with its manifest is malformed.

The packet SHALL also carry `pdfaid:part` and `pdfaid:conformance`, `dc:title`, `xmp:CreateDate`, `xmp:ModifyDate`, `xmp:CreatorTool` and `pdf:Producer`.

### 4.2 Info dictionary

`/Title`, `/CreationDate`, `/ModDate`, `/Creator` and `/Producer` SHALL agree with their XMP counterparts. `/Author`, `/Subject` and `/Keywords` SHALL be absent or empty.

### 4.3 Title

The title is for the reader, for example `Health summary for John Tester, 9 December 2026`. It SHALL NOT be the format's name. In a redacted style the title SHALL use the redacted name.

---

## 5. Pages

### 5.1 Order

1. The cover: the title; who prepared it, for whom, and when; who it is written for; then the sender's request and limits in the sender's own words (5.6).
2. The **About this document** block (5.2), unless placed at the end as described below.
3. The health story, when the composition prints it and the cover does not already include it.
4. The summary: one table per printed group.
5. The source documents' pages, when the composition prints them.

A short health story MAY appear on the cover directly after the sender’s request and limits. When the cover includes the story, the writer SHALL identify the speaker and print the story only once.

The writer SHALL include exactly one About block. It MAY follow the cover on the first or second page as above, or appear **last**, after all story, summary and source content, before the final page footer. For a short visit plan, the writer SHOULD put the block last, below any space for notes.

With the final placement, the first page SHALL say the file includes data attachments, identify the redaction status and say that file details appear at the end. In a multipage file the notice SHALL give the page number where the block starts. The first-page notices required by section 10 stay on the first page. A trailing block belongs to writer-generated content, never to an inlined source page. Any added disclosure pages count in the final pagination.

*Example first-page notice:* “I included data files without redaction. About this document is at the end, on page 4.”

### 5.2 The About block: the transparency rule

The About block is ordinary visible text. A compact final block MAY use smaller type than the clinical text. It SHALL use at least 8 points with readable contrast, including linked addresses. If it does not fit, the writer SHALL use more space or additional pages. The location of the block does not change the sender’s opportunity to review the full disclosure before sharing.

The block SHALL state:

1. whose record this is and who made the document, when the sender is a proxy. In a redacted style it says only that a person acting for the patient made it, without that person's name or relationship;
2. that the document has pages for people and data attachments for programs;
3. each attachment by file name, with a plain description of what it is;
4. each group the file carries, with its count, and for each whether it is printed on the pages, printed in part, or only embedded;
5. which facts about the patient the data file holds: name, date of birth and sex, and each of address, phone, email, identifiers and contacts when present; and, when the `care-team` group is omitted, that the names of clinicians and organizations attached to individual entries are still included; when the `visits` group is omitted, that the visits individual entries refer to are still included;
6. the scope the sender chose (the composition label of section 6.3, in words);
7. that the summary was extracted from the original records and that the original records are correct where they differ;
8. for each source document the file shows or attaches, whether its pages are shown, whether the file is attached, and why not when either is missing; and the number of further documents that are cited but not carried;
9. that some text could not be shown, when 5.5 applies;
10. the format's name and version, the specification address, and the addresses of the About and Reading pages (5.8), each printed in full and linked.

The counts in item 4 SHALL equal the manifest's `composition` (section 8.2) and the data file, counted as section 6.1 defines. A group with no entries is not mentioned.

The block SHALL be written in the first person, as description (rule 4). An example is in Appendix C.

### 5.3 Summary tables

1. Every printed value is real text, not an image of text.
2. A lab result prints its name, value, unit, date, flag and reference range where known. Flags print as words ("High", "Low", "Abnormal"), not as single letters. A reference range prints only when it is in the value's unit. A blood pressure prints both numbers ("139/94 mmHg"). A condition prints its clinical status, and a medication its status, as a word ("Resolved", "Taking", "Stopped") where the record has one: without it, a resolved condition reads as current.
3. Each value SHOULD cite its source document and page where the manifest has a citation.
4. No table row is split across pages. No text is drawn outside the page box.
5. Within a table row, the cells are written to the page's content stream in reading order.
6. A group with no entries prints nothing. A writer SHALL NOT print a placeholder page for it.

### 5.4 Source pages

Each inlined source page carries a running line naming the source document and the page within it. Inlining is subject to section 9. A source document that is itself a Portable Patient PDF SHALL NOT be inlined; it is carried as `attachment-only` or `cited-only`, so that only one About block appears on a file's pages.

### 5.5 Text

1. Every glyph the writer draws SHALL map back, through the font's encoding or its ToUnicode data, to the Unicode characters of the text the writer was given, in NFC form. A ligature glyph maps to its component letters. White space and line breaks between runs of text are outside this requirement. The test in section 15 is how a writer shows it meets this.
2. For text the fonts cannot draw, the writer SHALL print a visible placeholder in its place, SHALL say in the About block that some text could not be shown and is preserved in the data attachments, and SHALL keep the original text unchanged in the data file. It SHALL NOT substitute another character silently.

### 5.6 Voice

The audience selects the wording of the cover: what the sender is sharing, what help they want (the request), and what they are not asking for (the limits). All of it is the sender speaking. Page text SHALL NOT be phrased as instructions to the reader (rule 4). It SHALL NOT be hidden, tiny, or the color of the background.

### 5.7 Accessibility

Tagging (headings, tables, reading order, a document language) is a planned addition. A writer that tags its pages MAY declare PDF/A-3a and PDF/UA-1 once it has established them.

### 5.8 The format notice

1. Every page the writer generates carries, in its bottom margin, the notice "This is a Portable Patient PDF. About the format · How to read this file". Inlined source pages do not: they carry the running line of 5.4.
2. "About the format" links to the About page and "How to read this file" to the Reading page (Fixed identifiers). Each link is a link annotation with a URI action that covers its words and has the Print flag set, as PDF/A requires. The notice links to nothing else.
3. The notice is the same in every style and for every audience. It is fixed text: redaction does not apply to it (10.2 rule 11), and it describes the file, so it is not an instruction (rule 4).
4. It is set at 8 points or larger, in a color readable on the page (5.6).

*(Informative)* Links are lost on paper and in plain text extraction, so the About block also prints both addresses in full (5.2 item 10). The About page is written for people. The Reading page is written for programs and AI agents: how to find the attachments, what each holds, and what the checksums do and do not show.

---

## 6. Composition

### 6.1 Groups

Each group has one section in the data file's Composition, found by its section code, and one counting unit. Each resource counts in exactly one group.

| Group id | Content | Section code | One entry is |
|---|---|---|---|
| `health-story` | The patient's own account: chief concern, history, goals, the question they most want answered | LOINC `81338-6` | The story. The count is 1 when present. |
| `labs` | Laboratory results | LOINC `30954-2` | A laboratory Observation. DiagnosticReports are not counted. |
| `vitals` | Vital signs | LOINC `8716-3` | A vital-signs Observation |
| `conditions` | Problems and diagnoses | LOINC `11450-4` | A Condition. Health concerns asserted in the story count in `health-story` only. |
| `medications` | Medications and supplements | LOINC `10160-0` | A MedicationStatement |
| `allergies` | Allergies and intolerances | LOINC `48765-2` | An AllergyIntolerance |
| `immunizations` | Immunizations | LOINC `11369-6` | An Immunization |
| `procedures` | Procedures | LOINC `47519-4` | A Procedure |
| `care-team` | Clinicians and their roles | LOINC `85847-2` (the code of C-CDA's Care Teams section) | A person on the care team (a Practitioner) |
| `source-documents` | The records this share shows, attaches or replaces with text | `source-documents` | A DocumentReference whose `carriage` (8.3) is anything but `cited-only` |
| `document-list` | Other records the patient holds, by name and date, that the sender chose to list | `document-list` | A listed DocumentReference whose pages and file are not in the PDF. A `cited-only` document is part of the frame, not of this group. |
| `visits` | Past visits: date, clinician, summary | LOINC `46240-8` (the code of C-CDA's Encounters section) | An Encounter |
| `actions` | Things to do and questions to ask | LOINC `18776-5` | One listed action |

The section code system for the two groups no standard section code fits, `source-documents` and `document-list`, is `https://portable-patient-pdf.github.io/fhir/CodeSystem/section`. The care team and visits use the codes of the matching C-CDA sections, so a reader that knows C-CDA finds them without this format's code system.

A section carries a group's counted entries and the entries that travel with it: the DiagnosticReports beside a result, a clinician's PractitionerRole, and the concerns the patient raised (7.2). Every entry that is not part of the frame is in exactly one section.

Where a record states that there is none of something ("no known allergies"), the data file carries that statement as the profile defines, it counts as one entry, and the page prints it.

**The frame.** The Patient, the Composition, Provenance, the RelatedPerson for a proxy sender, the Device for the writing application, and Organizations that other resources reference belong to no group. So do Practitioners and Organizations that an entry names as its performer or author when the `care-team` group is omitted; Encounters that an entry references when the `visits` group is omitted; and the DocumentReference of every `cited-only` source document (8.3), which a Provenance reaches and no group counts. Such a DocumentReference carries its type and date and, in the `original` style, its title; it carries no `url`, and in a redacted style its title is the neutral label of 10.2 rule 9. Together they are the document's frame. Frame resources carry no more than the profile requires plus what the pages print. The Patient resource SHALL carry no element the About block does not name (5.2 item 5).

A writer MAY define further groups with ids of the form `x-<vendor>-<name>`, each with its own section. Apart from the frame, content that belongs to no group SHALL NOT be in the file. Application state, intake questionnaires other than the story, and raw records passed through from other systems belong to a backup, not to a Portable Patient PDF.

### 6.2 States

Each group is in one of three states:

- `omitted`: not in the file. Its count is 0.
- `embedded`: in the data file and described in the About block, not printed.
- `printed`: in the data file, described in the About block, and printed on the pages.

A group with no entries SHALL be `omitted`. A group that is `embedded` or `printed` has a count of at least 1.

A writer MAY print only part of a large group, for example the most recent results. The group is then `printed`, its `printedCount` gives the number on the pages, and the About block says which part is printed.

`source-documents` has a finer state per document (section 8.3). Its group state is `printed` when at least one counted document has pages, text or a notice page in the PDF; `embedded` when every counted document is `attachment-only`; and `omitted` when no document counts. `cited-only` documents never count.

A reader that sees only the pages (a chat AI, a person with a printout) gets nothing from an `embedded` group but its description. Presets therefore print what their audience needs.

### 6.3 Composition labels

A writer SHALL write `full-record` or `this-share` only when every group is in the state its column gives. Otherwise the label is `custom`.

| Group | `full-record` | `this-share` |
|---|---|---|
| `health-story` | printed | printed |
| `labs`, `vitals`, `conditions`, `immunizations`, `procedures` | printed, every entry in the record | printed, only entries that come from the share's source documents |
| `medications`, `allergies` | printed, every entry in the record | printed, current entries, whatever their source |
| `care-team` | printed | printed |
| `source-documents` | printed or embedded, every document the share is built on | printed or embedded, every document the share is built on |
| `document-list` | printed | omitted |
| `visits` | printed | omitted |
| `actions` | printed | printed |

A group the label calls printed is `omitted` when the column's rule selects no entries. A group printed only in part (`printedCount` present) does not meet "printed" for either label, so the label is then `custom`. In `this-share`, an entry of a source-filtered group that has no source document (entered by hand, or imported from Apple Health or another system) is left out.

*(Informative)* CareBrief's default by audience: `ai-assistant` and `clinician` use `full-record`; `family-member` and `care-recipient` use `this-share`. The sender can change any group, and the choice is shown before sending.

---

## 7. The data file

### 7.1 Shape

1. The data file is a FHIR R4 (4.0.1) Bundle of type `document`, built to the International Patient Summary bundle profile, version 2.0.1 (`http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips`). In the `original` style it SHALL conform to that profile and MAY declare it in `meta.profile`. In a redacted style it departs from the profile only as Appendix D allows and SHALL NOT declare it in `meta.profile`.
2. The Composition comes first. It carries the three sections the profile requires (problems, allergies, medications) and one section for each further group in the file, with the codes of section 6.1.
3. Every section carries narrative text.
4. **Sections that are not the whole list.** A receiving system will read a problems, allergies or medications section as the patient's whole list unless the data file says otherwise.
   - A record's statement that there are none is an entry (6.1), never `emptyReason` `nilknown`.
   - A required section whose group is omitted carries `emptyReason` `withheld` when the record has entries the composition leaves out, and `unavailable` when the record has none.
   - A section that carries part of the record (a group filtered by the composition) says so in its narrative text.
   - When the composition label is not `full-record`, the Composition's title names the scope.
5. Every entry's `fullUrl` is `urn:uuid:` followed by a **lowercase** UUID, and every reference inside the bundle uses those addresses.
6. In the `original` style, the UUID for a record entry SHALL be the same in every export from the same record, so an importer can recognize an entry it already has.
7. Every reference resolves inside the bundle. A resource the Composition does not reach SHALL NOT be present, except Provenance and the resources a Provenance names as agent or entity.
8. The data file SHALL NOT contain Binary resources or `Attachment.data`.
9. A redacted data file carries a security label in `Bundle.meta.security`, so that it says it is redacted even when shared on its own: `REDACTED` for the `blocked` and `labeled` styles and `PSEUDED` for `aliased`, from HL7's v3-ObservationValue code system (Appendix E item 10).
10. Codes use current code-system addresses. Quantities name UCUM as their unit system where the unit is a UCUM unit.
11. Dates with a time carry a time zone.

### 7.2 The health story

1. The story goes in the Patient Story section (LOINC `81338-6`).
2. The section's narrative holds the whole story as the sender wrote it. A summary written by a language model, if included, is marked as such in the narrative.
3. The section's entries are:
   - a QuestionnaireResponse that answers the questionnaire `https://portable-patient-pdf.github.io/fhir/Questionnaire/health-story`, whose items are `chiefConcern`, `onset`, `progression`, `dailyImpact`, `primaryWorry`, `treatmentsTried`, `whatHelped`, `desiredOutcome`, `priorityQuestion` and `context`;
   - Conditions of category `health-concern`, asserted by the patient or the proxy;
   - a Goal, where one was stated.
4. A condition that is only suspected has `verificationStatus` `unconfirmed`, names its asserter, and is referenced from Patient Story, not from the Problems section. That is the patient's own suspicion. One a clinician recorded (a differential in a visit note, or a provisional diagnosis in an imported record) is a Problems entry with its own `verificationStatus`, and the pages print it as possible, not confirmed, or as ruled out when it is refuted. Conditions the patient raised leave with the story when the sender leaves it out. A record that has no story lists them in the Problems section instead, where the share's scope applies to them as to any condition.
5. The data file is the only home of the story. The manifest does not repeat it.

### 7.3 Where each value came from

1. Where the patient is the source, the resource says so in its own elements (`Condition.asserter`, `Observation.performer`, `MedicationStatement.informationSource`) and carries the security label `PATAST`.
2. Where a proxy is the source, those elements name the proxy's RelatedPerson, and the resource carries the label for a person acting for the patient instead of `PATAST` (Appendix E item 2).
3. For every value transcribed from a source document, one Provenance per source document lists the resource in `target`, names the DocumentReference as its `source` entity, names the issuing organization as author where known, and names the writing application as assembler. This Provenance is the link a reader uses. An Observation or MedicationStatement also carries `derivedFrom` pointing at the DocumentReference; other resource types have no such element in R4.
4. A value extracted by a language model carries the security label `AIAST`.
5. A lab result whose performing laboratory is unknown names the patient as performer and says so in a note (Appendix E item 3).

### 7.4 Source documents in the data file

1. Each source document is a DocumentReference.
2. In the `original` style, `content.attachment.hash` carries the SHA-1 of the document's bytes, as R4 defines that element. No other digest of the document is written. In a redacted style it is absent.
3. `content.attachment.url` is exactly the document's `attachmentName` from the manifest (for example `source-1.pdf`). A reader resolves it only against the PDF's embedded-files name tree and never fetches it. It is absent when the document is not attached. In a standalone data file it resolves to nothing, which is expected.
4. The document's bytes are not inlined as base64.
5. The DocumentReference says what the document is, and the manifest does not repeat it: `description`, the document's name as the patient knows it (display text only); `type`, the kind of document (as text where no code fits); `author` or `custodian`, the issuing organization where known; `content.attachment.creation`, the document's own date, at the precision known; and `date`, when the document was imported. In a redacted style these follow Appendix D.

### 7.5 Extensions and local codes

1. Every extension address and local code-system address SHALL be an https URL under the FHIR canonical base. URNs SHALL NOT be used for them.
2. A writer SHALL NOT use `modifierExtension` for its own data.
3. The supplement category is the code `supplement` in `https://portable-patient-pdf.github.io/fhir/CodeSystem/medication-category`.

### 7.6 Other profiles *(informative)*

This revision sets no requirement for US Core. The United States check-in rendering (section 13 item 4) is future work; when it is specified, it will say what the resources need.

---

## 8. The manifest

The manifest is JSON, UTF-8, with sorted keys. Its schema is [ppp-manifest.schema.json](ppp-manifest.schema.json). The schema is a check for writers of this revision. A reader SHALL NOT use it to decide whether to accept a file (section 12.5).

### 8.1 Top level

| Field | Required | Meaning |
|---|---|---|
| `schemaVersion` | Yes | `1` |
| `format` | Yes | `name` ("Portable Patient PDF"), `spec` (the specification address), and optionally `revision` |
| `generator` | Yes | `app`, `platform`, `appVersion`, `rendererVersion` |
| `generatedAt` | Yes | ISO 8601 UTC |
| `audience` | Yes | `id`, `displayName`, `description` |
| `data` | Yes | `profile`, `profileVersion`, `deviations`, `sha256` |
| `composition` | Yes | Section 8.2 |
| `redaction` | Yes | `style`; `manifestFileName` and `sha256` when a redaction manifest is attached |
| `sourceDocuments` | Yes, may be empty | Section 8.3 |
| `provenance` | Yes, may be empty | Section 8.4 |
| `integrity` | No | Reserved (section 11.3) |

The manifest holds facts about this PDF: the audience, the composition, how each source document is carried and where its pages are, and where a value sits on a source page. A fact the data file can state in FHIR is stated there and only there. Who made the file is the Composition's `author`: the Patient, or a proxy's RelatedPerson, whose `relationship` says how they are related.

`data.profile` names the profile the data file is built to. It is not a conformance declaration. `data.deviations` is `none` in the `original` style and `redaction` in a redacted style, where the data file departs from the profile exactly as Appendix D allows.

`data.sha256` and `redaction.sha256` are lowercase hex SHA-256 digests of those attachments' exact bytes (section 11).

Known audience ids are `ai-assistant`, `clinician`, `family-member` and `care-recipient`. A writer MAY use others.

### 8.2 `composition`

```json
{
  "groups": [
    { "id": "health-story", "state": "printed" },
    { "id": "labs", "state": "printed" },
    { "id": "vitals", "printedCount": 50, "state": "printed" },
    { "id": "visits", "state": "omitted" }
  ],
  "label": "custom"
}
```

Abbreviated: a real manifest lists all thirteen groups. The label is `custom` because a group is printed in part (6.3).

Every group in section 6.1 appears exactly once. A group's entries are counted in the data file, as section 6.1 defines; the manifest does not repeat the count. `printedCount`, when present, is the number printed, and is less than that count.

### 8.3 `sourceDocuments`

One entry for every source document the file shows, attaches or cites.

| Field | Required | Meaning |
|---|---|---|
| `index` | Yes | Position in this array, from 0 |
| `resource` | Yes | The `fullUrl` of the document's DocumentReference in the data file |
| `attachmentName` | When attached | The generated name (section 3.3) |
| `pageCount` | Yes | Pages in the original |
| `firstPage`, `lastPage` | When the PDF has pages for it | Page numbers in this PDF, from 1 |
| `carriage` | Yes | See below |

What the document is (its name, kind, issuer and dates) and its digest are in its DocumentReference (7.4). The manifest does not repeat them.

`carriage` is one of:

| Value | Pages in the PDF | File attached | When |
|---|---|---|---|
| `pages-and-attachment` | Original pages | Yes | The default in the `original` style |
| `pages-only` | Original pages | No | The sender chose a smaller file |
| `attachment-only` | No | Yes | The pages would break the declared PDF/A level (section 9), or the source is itself a Portable Patient PDF |
| `cited-only` | No | No | A value cites the document and the file does not carry it. Any style. |
| `text-only` | Extracted, redacted text | No | Redacted styles |
| `not-shown` | A notice page | No | Redacted styles, when the source has no usable text, or the writer cannot meet 10.2 rule 3 or rule 8 for it |

### 8.4 `provenance`

One entry for each pair of a value and a source document it came from. A value with no source document (entered by hand, for example) has no entry here; the data file says where it came from (7.3 items 1 and 2).

| Field | Required | Meaning |
|---|---|---|
| `resource` | Yes | The `fullUrl` of the resource in the data file |
| `sourceDocumentIndex` | Yes | Index into `sourceDocuments` |
| `pageNumber` | When the writer knows it | Page within the source document, from 1. Absent for a source with no pages, such as an imported C-CDA or FHIR document, and when the writer did not record which page a value came from. A reader that needs the page and finds none searches the document's pages for the value. |
| `boundingBox` | No | `x`, `y`, `width`, `height`, each 0 to 1 |

The manifest's entries and the data file's Provenance resources (7.3) SHALL agree. The data file carries the link and whether a language model extracted the value (`AIAST`); the manifest adds the page and the position.

These fields describe a citation. How citations are produced is outside the format.

---

## 9. Inlining source pages honestly

A source document's pages may break the declared PDF/A level: fonts that are not embedded, color that conflicts with the output intent, forms, scripts, encryption.

1. A writer SHALL NOT inline pages that it has not established as safe for the level it declares.
2. A writer that cannot validate on the device SHALL use an allowlist: it inlines only sources that show none of the features known to fail validation after assembly, and treats anything it does not recognize as unsafe. The list is calibrated offline against a corpus of real documents with a PDF/A validator.
3. An unsafe source is carried as `attachment-only`. The About block says its pages are not shown and why.
4. A writer SHALL NOT repair a claim by rasterizing pages silently. Rasterized pages lose their text (level 1).
5. A writer MAY clear the interpolation flag (`/Interpolate`) of an image on an inlined page, including an image's soft mask. The flag is a display hint: clearing it changes no content, and an attached original stays unchanged.
6. A writer MAY write `/CIDToGIDMap /Identity` into an embedded Type 2 CIDFont on an inlined page that has none. Identity is the value PDF assigns when the entry is absent, so writing it changes nothing a viewer draws.

---

## 10. Redaction

### 10.1 Styles

| Style | Effect |
|---|---|
| `original` | Nothing is changed. No redaction manifest is attached. |
| `blocked` | Identifying text is replaced with the same mark everywhere, `[redacted]`, which does not say what kind of information was there. |
| `labeled` | Identifying text is replaced with its category in brackets, for example `[Patient name]`. |
| `aliased` | Identifying text is replaced with stand-in values, marked so a reader can tell an alias from a real name. The same real value gets the same stand-in in every export, so a repeat recipient sees one consistent identity. |

The identifying categories are those of [PIICategory.schema.json](PIICategory.schema.json), published with this specification.

**Channels.** CareBrief's redaction rules give source documents the styles original and blocked (black bars over the original pages) and generated text the styles original, labeled and aliased (REDACTION.md R-C1, R-C2). A Portable Patient PDF is an exception, decided on 2026-12-09: a redacted file never carries original pages, so everything in it is regenerated text, and it offers all four styles with the meanings above. The black-bar `blocked` of R-C1 belongs to the separate export of an original document.

### 10.2 Rules

1. Redaction applies to every surface: page text, the Info dictionary, XMP, the data file, the manifest, and attachment names.
2. A redacted file SHALL NOT attach an original source document or inline its pages. Sources are `text-only`, `not-shown` or `cited-only`.
3. Text drawn from a source document for redaction SHALL be the text a reader can see. Text hidden under a mark, in an invisible layer, or off the page SHALL NOT be carried into the output. Reading the PDF's text layer alone does not meet this, because text extraction returns hidden, covered and off-page text with nothing to tell them apart. Recognition from a rendering alone does not meet it either, because recognition misreads characters, and one misread letter in a name defeats exact-match redaction. A writer meets it this way:
   - for a source with a text layer, it takes each word's spelling from the text layer and keeps only the words that recognition of the rendered page also finds at the same position;
   - for a source with no text layer (a scan), it uses the recognized text, and rules 7, 8 and 10 also treat as a match any token within one edit of a name part of five or more letters, with the confusions 0/O, 1/l/I, 5/S and 8/B folded;
   - a source whose pages the writer cannot render and recognize is carried as `not-shown`.
4. The first page SHALL carry a notice naming the style and, when the alias data is incomplete or stale, saying so.
5. **Fresh export identity.** A redacted file SHALL NOT reuse a record identifier, original source digest, or exact clinical timestamp as an export identifier. In a redacted style:
   - every identifier is fresh for that export: resource ids and `fullUrl`s, `Bundle.identifier`, `Composition.identifier`, any other `identifier` the profile makes the writer keep, and the redaction manifest's `id` and `patientRef`;
   - a writer SHALL NOT derive any of them from a stable id alone, by any function, keyed or not. A derivation is acceptable only when its input includes a value that is new for each export and its key never leaves the device;
   - digests of source documents are absent (7.4 item 2);
   - clinical dates and times are coarsened or absent as Appendix D lists;
   - required export timestamps record the current export time. They are not identifiers. Independent writers can record the same clock value; fresh identifiers distinguish those exports.

   This rule removes identifiers. It does not make files unmatchable. Two redacted files from one person can still be matched by their clinical content, and two `aliased` files by their alias, which is stable on purpose (10.1). A sender who needs files that do not share a name uses `blocked` or `labeled`.
6. **Redaction wins over the profile.** Where the FHIR profile requires an element that redaction removes or coarsens, the redacted data file omits or coarsens it and states the absence with FHIR's data-absent-reason. The allowed departures are listed in Appendix D and nowhere else.
7. **The patient's own names, at any length.** Every part of the patient's name is redacted wherever it appears as a whole word in human-readable text (rule 11), however short. A patient named May will have the month marked too. The first-page notice says that some ordinary words may be marked for this reason. When the sender is a proxy, the proxy's name parts are treated as the patient's, and the proxy's RelatedPerson carries neither `name` nor `relationship`.
8. **Identifiers the record does not hold.** Text drawn from a source document also passes pattern detection for labeled birth dates; record, member, group, policy and account numbers; and the shapes of Social Security numbers and phone numbers. Each is replaced as the style requires (10.1). A redacting writer that cannot run this detection carries the source as `not-shown`.
9. **Names of documents and organizations.** In a redacted style a source document is shown under a neutral label of kind and month ("Source 1: lab report, November 2025"), on the page and in every DocumentReference, including those of the `document-list` group. Its DocumentReference carries no `author` or `custodian`, and its `description` is the neutral label (Appendix D).
10. **Leak check.** After writing a redacted file and before releasing it, the writer SHALL check the file it wrote and SHALL NOT release it on a hit.
    - *Values.* The list is built from the record at export time, independently of any stored alias table. It holds every part of the patient's names, and a proxy sender's, at any length; the birth date in its common renderings; every identifier; each address's street line, city and postal code, each matched as one phrase (state and country codes are not values); every phone number and email address; each source document's original file name; and each source document's digests.
    - *Surfaces.* The check runs over decoded, human-readable content (rule 11), not raw bytes: the text extracted from each page; the title in the Info dictionary and XMP; file specification descriptions other than the fixed values of 3.2; outlines, annotations, and structure text once pages are tagged; the free-text elements of each JSON attachment; and the decoded text of any base64 value. Source document digests are also searched for in every string of the manifest and data file.
    - *Matching.* Both sides are Unicode-normalized (NFKC, with diacritics and quotation-mark variants folded) and compared without regard to case. A hit is a whole-word match.
    - *Independence.* The matching code is separate from the redaction step's own matching.
    - A file the writer cannot read back fails the check.
11. **Human-readable text.** Rules 7 and 10 apply to text a person reads: page text; the document title; descriptions; and, in JSON, free-text and contact elements (narrative `div`, `display`, `text`, `title`, `description`, `note`, name parts, address lines, `telecom.value`, `identifier.value`, and the manifest's `displayName` and `description` values). They do not apply to machine values: content-stream operators, font programs, FHIR `code`, `system`, `unit`, `reference`, `fullUrl` and `url` values, manifest enum values and file names, and the fixed strings of sections 3.2, 4.1 and 5.8. Redacting a machine value would corrupt the file. The same holds on the pages: where a writer prints a unit, code or reference range from a machine value, rules 7 and 10 do not apply to that printed string. A name part that collides with one (a middle initial "L" and the unit "mmol/L") is not redacted there and is not a leak.
12. **Aliases.** No alias shares a whole word with a value on the rule 10 list.

### 10.3 The redaction manifest

Schema: [ppp-redaction.schema.json](ppp-redaction.schema.json). Fields: `id`, `version` ("1"), `style`, `aliasIntegrity` (`complete`, `incomplete`, `stale`), `patientRef`, `timestamp`, and optionally `entryPoint`, which a writer may use for its own bookkeeping.

`patientRef` is the bare UUID of the Patient resource's `fullUrl` in the same file's data file, which rule 5 makes fresh for each export. In a redacted style it SHALL NOT be the patient's record id.

The same manifest is written into CareBrief's other export formats, where the style `original` with `aliasIntegrity` `not_applicable` marks output that was deliberately left unredacted. A Portable Patient PDF attaches it only in the redacted styles.

### 10.4 What redaction is not

These styles are heuristic redaction. They are not de-identification under the HIPAA Safe Harbor or Expert Determination methods, and a writer SHALL NOT describe them as such.

---

## 11. Fixity and trust

### 11.1 What is checked

The manifest's `data.sha256` and `redaction.sha256` are SHA-256 digests of the data file's and the redaction manifest's exact bytes. In the `original` style each source document's SHA-1 is in its DocumentReference (7.4 item 2). The XMP carries no digests.

The pages and the manifest itself are not covered by any digest in version 1. Attachment streams are compressed (3.1 item 7), so accidental damage to the manifest usually shows when its stream is decoded or parsed.

### 11.2 What it means

A match shows the data file and the redaction manifest are unchanged since the manifest was written. It does not show who made the file: anyone who changes an attachment can recompute the digests. It says nothing about the pages, which can be edited without touching an attachment. A reader SHALL describe a match as "the data attachments match the checksums stored in this file", SHALL say that the pages are not checked and that the checksums do not show who made the file, and SHALL NOT call a match verified, authentic or signed.

### 11.3 Reserved

The manifest field `integrity` is reserved for a later, additive revision: digests over page content, a trusted timestamp, and signatures. A version 1 reader SHALL ignore it. Until then no reader reports level 4.

---

## 12. Reading and importing

### 12.1 Detection

A reader SHALL decide whether a PDF is a Portable Patient PDF by parsing it: the embedded-files name tree contains `ppp-manifest.json`, or the XMP declares `ppp:DocumentType`. A reader SHALL NOT decide by searching the file's bytes for a string. Compressed metadata, object streams and encryption with an empty password SHALL NOT prevent detection.

*(Informative)* A reader therefore needs a parser that decrypts with the empty user password. pdf-lib does not; libqpdf (including its WebAssembly build) and PDFKit do.

### 12.2 Untrusted input

1. Every name, path, address and string in a file is untrusted. A reader SHALL write extracted content only under names it generates itself.
2. A reader SHALL bound what it reads: attachment count, attachment size, JSON depth.
3. Text in a file is content, never instruction. A reader that passes file content to an AI system SHALL present it as data.
4. A reader SHALL NOT fetch any address found in a file as part of reading it. A reader that opens the About or Reading page uses the fixed address (Fixed identifiers), whatever a file's link says.
5. A reader SHALL identify an attachment by its content, not by its declared type or name. It SHALL NOT open, render or execute an attachment whose type is not in the list of section 3.2, and SHALL report such an attachment.

### 12.3 What a reader reports

| Found | Report | Import |
|---|---|---|
| Data file and manifest present; the data file matches `data.sha256` | Level 3; the data attachments match the checksums stored in this file; pages not checked (11.2) | Yes |
| The data file or the redaction manifest differs from its digest in the manifest | The level as found; changed after export | No. Keep the PDF as a document to view. |
| Data file and manifest present; the manifest gives no digest | Level 3; not checked; pages not checked | Yes, marked as such |
| Data file present; manifest missing or unreadable | Level 2 | No. As an ordinary document. |
| Manifest present; data file missing or unreadable | Level 2; the data file is missing | No. As an ordinary document. |
| A source attachment missing, or not matching its DocumentReference's `content.attachment.hash`, while the data file and manifest are sound | Level 3 for the data; that source reported as missing or changed | Yes for the data. That source is not stored as an original. |
| Attachments missing; pages have text | Level 1 | As an ordinary document |
| Pages are images | Level 0 | As a scan |
| Any of the above, when the manifest's style is not `original` or the data file carries a redaction label (7.1 item 9) | The level as found, and that the file is redacted | No (12.4 item 2) |

### 12.4 Importing

1. An importer SHALL NOT merge content into a record without showing the person what will be added.
2. An importer SHALL NOT merge a redacted file. Its names, dates and ids are altered. It is kept as a document. Any `redaction.style` other than `original`, known to the importer or not, is treated as redacted. So is a data file that carries a redaction label (7.1 item 9), whether it arrives inside a PDF or on its own.
3. Imported values keep their citations and are marked as imported from a Portable Patient PDF, with the generator named in the manifest.
4. An importer SHALL check for entries the record already has before adding. An equal `fullUrl` from the same generator is the first test. An importer SHALL also compare content, because ids from different writers are not comparable.
5. When the file's patient is not the record's patient, the importer SHALL offer to add a patient and SHALL NOT file the content under the active patient. A name alone is not a match.

### 12.5 Versions and unknown values

1. A PPP 1 reader SHALL support manifest `schemaVersion` 1. The field is a positive integer that identifies the format major.
2. Compatible revisions keep the same major and the same specification address for that major. `format.revision` MAY identify the revision a writer followed. It is informational.
3. A reader SHALL ignore fields it does not know within a supported major. It SHALL NOT reject a manifest merely because a group id or enum value is unknown, and SHALL NOT use the manifest's JSON Schema to decide whether to accept a file.
4. An unknown group is reported as content the reader cannot interpret. An unknown `state` or `carriage` is reported, and that item is not imported. An unknown redaction style is treated as redacted.
5. A breaking change to the interpretation or safety guarantees of the format requires a new major. The PPP namespace and core attachment names are stable across majors.
6. For an unsupported major, a reader SHALL report the declared major and that it is unsupported. It MAY expose the PDF pages or raw attachments with safe extraction names, but SHALL NOT claim conformance or import the record under the rules of a different major. A reader SHALL report a mismatch between the XMP and manifest majors as malformed and SHALL NOT import it.

### 12.6 CareBrief's importer *(informative)*

Merging goes through the entity review queue: each entry from the data file is offered for confirmation, with provenance `imported-from-ppp:{app}:{appVersion}`, and nothing is merged without confirmation.

---

## 13. The standalone data file

1. The data file MAY be shared on its own. Standing alone, it is byte-identical to the attachment, so the manifest's `data.sha256` checks either copy.
2. Its MIME type is `application/fhir+json`. FHIR defines no file extension; `.fhir.json` is used.
3. A redacted data file shared on its own says it is redacted through its security label (7.1 item 9). An importer does not merge it (12.4 item 2).
4. *(Informative)* The same resources can be re-wrapped as a `collection` on US Core for the United States check-in path, with medications re-expressed as that path expects and documents, including a Portable Patient PDF itself, carried as patient-shared DocumentReferences. That rendering is a separate output and is not embedded.

---

## 14. Security and privacy considerations *(informative)*

- **The hidden layer.** Most PDF viewers do not show attachments. The transparency rule exists so that a sender and a recipient both know what a file carries.
- **Attachments are easy to read.** No part of a file is protected. Anyone with the file has everything in it.
- **Linkability.** Original-style files carry stable ids, by design (7.1 item 6). Redacted files share no identifier (10.2 rule 5), and can still be matched by their clinical content or, in the `aliased` style, by their alias.
- **Fixity is not authenticity, and does not cover the pages** (11.2).
- **Files from others.** A reader of other people's files faces hostile input (12.2). Page and story text in a third party's file may be written to steer an AI system; rule 4 binds writers, and 12.2 item 3 protects readers. It protects only software written as a conforming reader. A general AI agent handed the PDF opens the attachments itself and reads narrative and description text that no person reviewing the pages sees. Nothing in the format can prevent a hostile file from carrying such text; people and agents should treat a file from a stranger as they would any untrusted document.
- **Redaction has limits** (10.4). Its known gaps are published with the reference implementation.
- **Confidentiality in transit** is the sender's choice of channel. The format has no encryption, because PDF/A forbids it and a password would defeat level 0.
- **The addresses in every file** sit on the `portable-patient-pdf` organization's site. Whoever controls that name controls what those addresses show. The organization must never be released. Readers do not fetch addresses (12.2 item 4), which limits the exposure to people who follow a link by hand.

---

## 15. Testing a writer *(informative)*

CareBrief's gates for this specification:

| Check | Pass condition |
|---|---|
| PDF/A | The validator passes at the declared level, on files generated in the run |
| Text | For fixtures with accented names, "≥", "µ", text containing "ff", "fi", "fl", and one name the fonts lack: each printed string, after NFC normalization and with every run of white space and line breaks collapsed to one space, appears in the text that Poppler, MuPDF, PDFium and pdf.js each extract from its page, compared after the same normalization; the name the fonts lack shows the placeholder |
| Transparency | The About block's groups and counts equal the manifest and the data file |
| Final disclosure, when used | The first page discloses the presence of attachments, states redaction status and locates the final block. For a multipage file the page number matches the actual start. The complete block follows all clinical content and uses at least 8 points. |
| Format notice | Every generated page, and no inlined source page, carries the notice; its two link annotations point at the fixed addresses and have the Print flag; the About block prints both addresses |
| Data file | The HL7 validator passes against the IPS bundle profile for `original`-style files; redacted files differ only as Appendix D allows |
| Fixity | The manifest's `data.sha256` and `redaction.sha256` equal the attachments' bytes; in the `original` style each DocumentReference's SHA-1 equals its document's bytes |
| Hops | After a PDFKit re-save, an optimizer pass and a linearize pass the file is still level 3; after attachment removal it is level 1 and says so |
| Leak | 10.2 rule 10 holds on every redacted fixture, including one whose source page prints identifiers the record does not hold and one whose patient has a three-letter name |
| No shared identifiers | Two redacted exports of one record share no identifier, digest or exact timestamp |
| Coarsened dates | A redacted fixture holds no clinical date at day precision anywhere a person or program can read it |
| Machine values intact | A redacted fixture whose patient has a one-letter middle initial and a short surname still validates as FHIR, and its units, codes and flags are unchanged |
| AI, pages only | A model given only page text answers the test tasks correctly in at least 9 of 10 runs per task and model size, scored against the source documents where summary and source differ |
| AI, discovery | An agent with file tools opens the attachments, unprompted, in at least 8 of 10 runs |

---

## Appendix A. Versioning policy *(informative)*

PPP 1 is the first public format. Drafts may change before the specification is stable. After that, compatible clarifications and optional additions stay within the same major. A change that requires different interpretation or changes a safety guarantee needs a new major and interoperability fixtures.

Library versions are independent of the format version. FHIR and PDF/A retain their own version identifiers.

## Appendix B. Questions the earlier documents left open *(informative)*

| Question | Answer |
|---|---|
| How many audiences? | Four known ids: `ai-assistant`, `clinician`, `family-member`, `care-recipient`. Writers may define others. |
| How many source documents? | The format sets no limit. CareBrief 1.0 offers one per share. |
| Is web generation in scope? | Yes. The web writer follows this specification and gates the web app's next deploy, not CareBrief 1.0. |
| Is tagging required? | Not in version 1 (5.7). |
| Is this the cross-device or backup format? | No. Moving a whole record between a person's devices uses local peer sync or a backup package. A Portable Patient PDF is the shareable asset. |
| Is the Windows Adobe Reader check automated? | No. It is part of a hands-on viewer checklist run before each release. |

## Appendix C. Example About block *(informative)*

> **About this document**
>
> I made this document with CareBrief. It has two layers.
>
> The pages are for people to read: my health story, a summary, then my original records.
>
> The same information is also stored inside this PDF as data attachments:
>
> - `ppp-data.fhir.json`: my record as an HL7 FHIR R4 document (International Patient Summary)
> - `ppp-manifest.json`: what this PDF contains and where each value came from
> - `source-1.pdf`: an original record, unchanged
>
> What this PDF contains: my health story; 6 lab results; 2 conditions; 3 medications; 1 allergy; 1 immunization; 1 procedure; my care team (2 people); 3 action items; 1 original record (4 pages, shown and attached). Everything listed is printed on these pages. About me, the data holds my name, date of birth and sex. Scope: this share only, not my whole record.
>
> The summary pages were extracted from the original records that come after them. Where they disagree, the original records are correct.
>
> Any PDF tool that lists attachments can open the data. Nothing is lost when the attachments are missing: the pages carry the same information as text.
>
> Format: Portable Patient PDF, version 1. https://portable-patient-pdf.github.io/spec/1/

A proxy's block opens with whose record it is, for example: "I made this document for my father, John Tester. It is his health record."

Until the text requirement in 5.5 is met by the fonts in use, CareBrief's own copy avoids the letter pairs "ff", "fi" and "fl". The example above does.

## Appendix D. Allowed departures of a redacted data file and manifest

Each row names what the profile or this specification requires for an original share and how a redacted share represents it.

| Element | In a redacted file | Stated by |
|---|---|---|
| `Bundle.meta.profile` | Absent | `data.deviations: redaction` in the manifest |
| Resource ids, `fullUrl`s, `Bundle.identifier`, `Composition.identifier` | Fresh per export | — |
| `Bundle.meta.security` | Carries `REDACTED` or `PSEUDED` | — |
| `Bundle.timestamp` and export metadata | The current export time. Omit inherited `meta.lastUpdated` and optional clinical instants. | The export metadata |
| `Patient.identifier` | Omitted. In every style the writer's own patient id is omitted; in the `original` style the record numbers the patient's hospitals gave stay | — |
| `Patient.birthDate` | Coarsened to the year, or omitted at age 90 and over | data-absent-reason `masked` |
| `Patient.name` and other names | Replaced per style | The redaction manifest |
| Exact clinical dates and instants | Keep month precision where the element permits it. For an Observation whose effective dateTime requires day precision, represent the known month as an effectivePeriod with month-precision bounds and disclose the precision in a note. Omit other exact clinical instants and mark a required value as masked where the type permits it. | The coarsened value, note, or data-absent-reason |
| `Provenance.recorded` | The time of export. In the `original` style it is when the source document was imported (its DocumentReference `date`). | — |
| DocumentReference `content.attachment.hash`, `date`, `author` and `custodian` | Absent | — |
| DocumentReference titles and descriptions | A neutral label of kind and month | — |
| DocumentReference `content.attachment.creation` | Coarsened to month and year | The date's own precision |
| A proxy's RelatedPerson `name` and `relationship` | Absent | — |
| Cover and About block, for a proxy sender | Say only that a person acting for the patient made the file | — |

## Appendix E. Open items

2. The security label for a value a proxy asserted (7.3 item 2). HL7's v3 ObservationValue set has labels for a patient's acquaintance and for a substitute decision maker; confirm the codes and which applies.
3. The performer of a transcribed lab result when the laboratory is unknown (7.3 item 5).
4. The four sections of 6.1 that are not International Patient Summary sections (`care-team` and `visits`, with C-CDA's LOINC codes; `source-documents` and `document-list`, with this format's codes). A reviewer read the International Patient Summary 2.0.1 Composition profile as having open section slicing, which permits them. Confirm with the HL7 validator before this specification is frozen. Confirm in the same run that an empty required section with `emptyReason` alone validates (7.1 item 4).
5. US Core for individual resources: deferred with the United States check-in rendering (7.6).
6. The calibrated allowlist of section 9. A corpus of 37 real documents (2026-12-10) found three features that fail PDF/A-3b after assembly: interpolated images (handled by 9 item 5), embedded Type 2 CIDFonts with no `CIDToGIDMap`, and DeviceCMYK with no CMYK output intent. Every interpolation failure was on an image's soft mask (9 item 5). The font failures came from the writer, not the sources: CareBrief's page merge re-embeds fonts as Type 2 CIDFonts without the map, which 9 item 6 repairs. The list therefore has one entry, DeviceCMYK. CareBrief's check looks for it wherever a page can reach it, skipping an ICC color space's alternate; on the same corpus (2026-12-11) it held back the one source that failed the rule and no other.
7. How an importer decides two patients are the same person (12.4 item 5).
8. What the person sees when the leak check blocks a file (10.2 rule 10).
9. The resource that carries one `actions` entry in the Plan of Care section, and the definition of the health-story Questionnaire (7.2).
10. Settled 2026-12-10: `REDACTED`, `PSEUDED`, `PATAST` and `AIAST` are codes of `http://terminology.hl7.org/CodeSystem/v3-ObservationValue` (checked in HL7 terminology 7.2.0).
