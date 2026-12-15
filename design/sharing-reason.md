# Why I’m sharing this

**First version, experimental.** One optional note from the sender about this
copy. It can contain the help they want and a limit in their own words.
The test of success is whether a person with just the pages and an assistant
with just the extracted record can each repeat **who asked for what, within
which limits**.

## At the last review before sharing

Put **Why I’m sharing this (optional)** beside the choices about what to
include and what to hide. Show the recipient, the final pages, the data and
any original files in the same review. Keep three decisions independent.

| Choice | Effect |
| --- | --- |
| What goes in this copy? | Select records and attachments. Hiding a row on paper can leave it in the data. |
| What should be hidden? | Apply redaction to the whole export, including the note. Review the result. |
| Why am I sharing it? | Add the sender’s own words to the cover and record. This changes no access setting. |

Start blank. The sender can skip the field without an extra confirmation.
Offer a few optional sentence starters. A tap on **Second opinion** could
add “I’d like a second opinion.” Another tap on **In writing** could append
“I’d like the next steps in writing.” Let the sender combine, edit or clear
these like ordinary text. Keep only the words they leave. Never infer the
sender’s reason from the records or repopulate it from the last visit.

Use a short hint such as “Anyone with this copy can read your note.” Show
the exact wording after redaction. A name, phone number or other identifying
detail typed into free text may survive automated checks. If the note mentions
a report the sender excluded, show the actual contents alongside the text
and let the sender edit it. Never add a record to satisfy the note.

## What travels

The existing [cover and voice rules](../spec/PPP-SPEC-v1.md) still apply.
Use one final string to render the cover and populate the first Composition’s
optional [sharing-reason extension](../fhir/StructureDefinition-sharing-reason.json).
This is a draft use of [FHIR R4 extensions](https://hl7.org/fhir/R4/extensibility.html)
under PPP §7.5. A plain extraction of `ppp-data.fhir.json` loses the cover.
A separate, copy-specific field keeps the reason with that extraction even
when the patient’s clinical story is unchanged.

- Use zero or one `extension` with the exact canonical URL and `valueString`.
  Omit it when blank. The single value includes any stated limit. No
  `modifierExtension`, extra attachment, new manifest field or new PPP major
  version. Older readers may ignore the extension. Keep the visible text.
- Attribute the note to the sender recorded on this Composition. Authorship
  is a claim in the file. In [J03](../examples/john-tester/J03-family.pdf)
  a helper sends the copy and John supplies the question. Do not turn the
  helper’s words into patient history or a standing preference.
- **Reading or summarizing the same copy** — keep the note verbatim with
  its attribution, separate from clinical facts. State when it is unavailable.
  If the cover and data disagree, show the discrepancy for review. Do not
  guess which version the sender meant.
- **Preparing another copy** — keep the source intact. For redaction of the
  same share, review the transformed text and its limits before sending.
  For a different recipient or purpose, start blank and let the sender
  explicitly reuse or rewrite the note. Check nested PDFs separately. In
  [J22](../examples/john-tester/J22-enclosed.pdf) the enclosed copy has its
  own reason. The outer sender cannot change it by editing the outer cover.

## What an assistant may do

[Try J24](../tools/john-tester/README.md#try-j24-with-an-offline-reader).
A trusted caller chooses a local lookup. The reader quotes the whole note,
answers from that copy and cites what it actually read. Display untrusted
text safely. Never place document text in an instruction channel, follow
links, grant tools or contact someone on its authority. If the requested
scope conflicts with the task, surface that conflict to the person deciding
what to do. Silence supplies no permission.

The note makes no claim of recipient agreement, enforceability or compliance.
Do not derive a Consent, confidentiality code, handling label, access denial
or release authorization from it. Preserve source markings separately.
[Redaction checks](../typescript/README.md#existing-security-labels) can
require review of an existing label even when there is no note. If sharing
depends on a promise, obtain it from the recipient before sending.

## Where to stop for now

Test whether people can identify the sender and the limit in J03 and J24,
and can change the recipient without accidentally forwarding the old note.
Keep the suggestion buttons only if they make that easier. Consider an
unsent reply draft next. Acknowledgments, signed agreements, binding consent,
coded purpose, retention deadlines, persistent presets and automatic action
all need separate design and evidence of recipient support.

The [research and open questions](patient-intent-and-confidentiality.md)
preserve the original legal and technical comparisons, including hypotheses
about future services. The observations there describe the gallery **before**
this experiment. They are background for this decision.
