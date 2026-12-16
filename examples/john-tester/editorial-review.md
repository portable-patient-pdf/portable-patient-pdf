# Does it read well?

John Tester is fictional. This review covers 37 PDFs in 25 scenarios, including
all 78 visible pages. The question for each copy is whether someone can use it
in the room and still understand it as plain text.

## Start with a conversation

[John’s visit plan](J25-visit.pdf) opens with a difference between a discharge
sheet and a portal. Then comes the question.

> Should tablet B still be on my list?

A person could say it out loud. A medical assistant can see that John selected
two medicines and that he reported stopping one. The clinician can see the
former dose without mistaking it for the current one. His copy has room for the
plan, the person who will follow up and when, and where to send changes.

There is no attachment proving the discrepancy. The page preserves what John
said. It gives the team something specific to check. The empty lines are
deliberate. Handwriting on a printout stays on that printout.

## Changes after reading the complete copies

| Examples | Editorial decision |
| --- | --- |
| [J02](J02-specialist.pdf), J01, [J03](J03-family.pdf) | Move the question above the file details. Keep the same question across audiences. In J03 the helper explains the handoff and the heading attributes the question to the patient. |
| J04–J06 | Say where to find the report and whether the original is attached. J05a prints four results but includes twelve in the data. J05b prints none. Both need that distinction near the top. |
| J07–J08 | Remove lines that repeat what the person just said. John can describe fatigue. His sister can describe seeing him sit down. Written instructions are a preference. |
| J09–J11 | Separate missing allergy history from a patient reporting no known allergies. Put “Partial list” on J10b’s medication page as well as its cover. A loose page should still make sense. |
| J12–J15 | Preserve the unit beside each value and the collection date on a corrected result. Identify the correction separately. J12 and J15a disclose extra results visible on the original report. |
| J16–J18 | Distinguish an inventory, a citation and an unreadable scan. J17 now tells the reader exactly where to find the lab and report date. |
| J19–J21 | Keep a useful reminder to bring a medicine list after masking a name. Repeated labels reflect the actual redaction of two words. In J21b keep the surviving words separate from the explanation of the redaction. |
| J22–J23 | Verify the enclosed J02 independently. Mark the continued lab table in J23b and keep its headers on both pages. Follow the last row through to the separate medication page. |
| J24 | Keep the request and its limit together. Read the extraction as well as the page. A data-only result is still present in the file. |
| [J25](J25-visit.pdf) | Remove a redundant opening sentence and label the stopped dose “Previously”. Use a single column for the compact final disclosure. A two-column draft mixed the addresses into sentences in some plain-text extractions. |

## Repeat the review on the finished PDFs

1. [Build the offline review copy](../../tools/john-tester/README.md#read-every-page).
   With the layout covered, read the entire transcript aloud, including
   notices, table headers, source pages and footers. Who sent it? Whose words
   are these? What needs an answer? Remove repetition that adds no meaning.
2. Look at the rendered pages one by one, then in order. Check headings,
   contrast, clipped or orphaned lines, continued tables, writing space and
   page references. Try a real printout when testing with readers.
3. Check dates, units, authorship, source availability, omissions and reasons
   against the embedded record. Read the inventory and originals separately.
   A transcript of the pages cannot reveal all the data in a PDF.
4. Record the example, page, reader difficulty, proposed change and result.
   Fix the generator, regenerate the batch, rerun the checks and read the
   changed copies again. Keep any remaining limitation beside the finding.

The checks cover synthetic records. A visual and text review cannot establish
how patients respond, how a screen reader navigates an untagged PDF or whether
an office will accept a file. Those questions require separate tests.
