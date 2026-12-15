# What should travel with a patient’s record?

**PPP product decision note · December 15, 2026 · U.S. focus**

**Recommendation.** Start with the sender’s purpose in ordinary language, visible on page one. Help the recipient keep that purpose attached to the copy. Give patients a chance to see what a receiving service will actually do before they send. Defer any new policy vocabulary or contract feature until a receiving partner can demonstrate that it changes a real decision.

## The smallest useful change

Imagine John is sharing his latest lab report for a second opinion. This is the whole addition to his cover.

> **Why I’m sharing this**<br>
> I’d like a second opinion on the four December results. I’d like to be asked before this copy goes outside the team reviewing them.

The first sentence names the job. The second is optional. A short heading such as **Private health information** can help someone recognize a misdirected page. A condition-specific heading could reveal what the sender wanted kept private. Avoid it by default.

For an archive, “I kept these two reports together for my own records” is enough. An archive has no implied request for someone else to act. For a patient who wants a written response, “I understand the plan best when the next steps are in writing” gives a recipient something practical to do.

For an AI service, “I want the glucose result and the page it came from. I don’t want this copy used to train a model.” The service should separately disclose whether it can honor that request **before upload**. A tool that must send the whole file to a model just to discover a restriction on sending it has already missed the decision.

## Four questions a reader should keep separate

| What is being communicated? | Who can say it? | What follows? |
| --- | --- | --- |
| How sensitive is this information? | A source, author or authorized classifier under a defined policy | Apply established handling rules and flag a possible mismatch. A label alone cannot encrypt, recall or erase a PDF. |
| What help does the sender want? | The patient or a clearly identified helper | Orient the recipient, surface a question, suggest a draft. Preserve who said it. |
| What restrictions or permissions apply? | Applicable law, a person with the necessary authority, or a governing agreement | Check the actual scope, people, dates, exceptions and authority. A restriction request may need a response. |
| What has the recipient agreed to do? | The receiving person or organization acting within their authority | Show the commitment and its scope independently of the original request. A delivery acknowledgment establishes receipt only. |

A person can have a legal right to **ask** even when the other party has a choice about **agreeing**. Some duties apply independently of either step. A patient’s chosen audience is also distinct from the recipient’s identity or authority to act.

## Where it matters legally

These examples are U.S. product guidance. For a particular deployment, counsel should check the actor, jurisdiction, source of the records, type of disclosure and mechanism for receiving requests.

### An actual marking can matter

- **Regulated substance use disorder records.** For a disclosure under Part 2 made with the patient’s written consent, [42 CFR §2.32](https://www.ecfr.gov/current/title-42/chapter-I/subchapter-A/part-2/subpart-C/section-2.32) specifies a choice of notices and requires a copy of the consent or a clear explanation of its scope. The short notice fits in one line. The scope still matters. [Section 2.23](https://www.ecfr.gov/current/title-42/chapter-I/subchapter-A/part-2/subpart-B/section-2.23) treats a program giving the patient access to their own records separately. [Section 2.12](https://www.ecfr.gov/current/title-42/chapter-I/subchapter-A/part-2/subpart-B/section-2.12) describes applicability and continuing restrictions. The appearance of a diagnosis in a patient-created file is insufficient to classify the whole file. Preserve source notices in their proper context and route uncertain onward sharing for review.
- **State-specific disclosure notices.** [New York Public Health Law §2782(5)](https://www.nysenate.gov/legislation/laws/PBH/2782) requires a written warning with or after certain disclosures of confidential HIV information, with specified exceptions. This is a reason to keep specific notices with the affected source and avoid a universal PPP substitute.
- **A generic confidentiality marking.** In [HHS enforcement examples](https://www.hhs.gov/hipaa/for-professionals/compliance-enforcement/examples/all-cases/index.html), a practice sent sensitive records to an employer in error. OCR required the practice to strengthen the confidentiality and intended-recipient language on its cover sheet. The operational lesson is to help the wrong recipient recognize a mistake. The warning did not undo the disclosure.

### A patient’s request can change the recipient’s duties

- **Choosing how to be contacted.** A HIPAA-covered provider must accommodate reasonable requests for alternative methods or locations for communicating protected information, subject to the rule’s conditions. A health plan has a different endangerment condition. In a [separate OCR case](https://www.hhs.gov/hipaa/for-professionals/compliance-enforcement/examples/all-cases/index.html), staff used a patient’s home number despite a work-number request. The hospital changed procedures and trained staff to check contact instructions. See [45 CFR §164.522(b)](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-E/section-164.522). A good first action is to surface a request for the authorized staff member before the next contact. Never infer a safe number from document text.
- **Limiting further use.** Under [§164.522(a)](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-E/section-164.522), HIPAA-covered entities generally must let patients request covered restrictions. Agreement is generally optional. An agreed restriction generally binds the entity, subject to exceptions and termination rules. A narrow mandatory case covers a requested restriction on disclosure to a health plan for payment or operations, when the information concerns only a fully paid item or service paid by the person or someone other than the plan on their behalf, and disclosure is not otherwise required by law. A blanket cover legend cannot establish those facts.
- **Family conversations.** A patient’s objection can have immediate significance under [§164.510(b)](https://www.law.cornell.edu/cfr/text/45/164.510) when a capable patient is available to object to disclosures to others involved in care. Distinguish “my sister helped prepare this copy” from permission to discuss the patient’s care with her. Formal representative authority depends on applicable law and scope. [HHS guidance on representatives](https://www.hhs.gov/hipaa/for-professionals/privacy/guidance/personal-representatives/index.html)
- **A documented request to withhold information.** The information-blocking [Privacy Exception, §171.202(e)](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-D/part-171/subpart-B/section-171.202), gives covered actors a route to honor individual requests, subject to conditions including freedom from improper inducement, timely documentation, consistent and nondiscriminatory handling, and limits on termination. [ONC explains the limits](https://healthit.gov/faq/if-individual-requests-their-ehi-not-be-disclosed-it-information-blocking-if-actor-does-not/). Avoid preselecting a sweeping restriction. Let the patient initiate it and show how to submit it through the recipient’s accepted channel.
- **An existing electronic route.** [45 CFR §170.315(e)(1)(iii)](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-D/part-170/subpart-C/section-170.315) covers an internet-based request method for health IT certified to the view, download and transmit criterion. The [HTI-5 final rule](https://www.govinfo.gov/content/pkg/FR-2026-10-28/html/2026-21943.htm) retains that paragraph. This is a precedent for offering the patient a request workflow. It creates no general obligation to ingest a PPP or automatically grant its contents.

### The recipient’s own commitment can matter

When a HIPAA authorization is required, [§164.508](https://www.ecfr.gov/current/title-45/subtitle-A/subchapter-C/part-164/subpart-E/section-164.508) specifies elements and statements, including the information, parties, purpose, expiration, signature, date and revocation information. A statement of purpose supplies only part of what is needed. Many routine treatment disclosures have separate authority under [§164.506](https://www.law.cornell.edu/cfr/text/45/164.506).

HHS explains why [a patient-selected app outside HIPAA](https://www.hhs.gov/hipaa/for-professionals/faq/does-a-hipaa-covered-entity-bear-liability.html) may operate under different obligations. The FTC has [warned AI providers about promises concerning training and confidential data](https://www.ftc.gov/policy/advocacy-research/tech-at-ftc/2024/01/ai-companies-uphold-your-privacy-confidentiality-commitments). Its [BetterHelp order](https://www.ftc.gov/news-events/news/press-releases/2023/07/ftc-gives-final-approval-order-banning-betterhelp-sharing-sensitive-health-data-advertising) is a health-data example involving advertising. The user gains more from an inspectable provider commitment before disclosure than from a unilateral statement first seen after upload.

Avoid “by opening, you agree.” As an illustration of online assent, the Ninth Circuit’s [Berman decision](https://cdn.ca9.uscourts.gov/datastore/opinions/2022/04/05/20-16900.pdf) addresses conspicuous notice and an unambiguous act of agreement in a specific contract setting. If binding terms become important, identify the parties, their authority, the precise scope and the version accepted. Record assent separately through an authenticated channel before releasing the file where feasible. A program’s receipt message alone proves very little.

## Standards and services worth borrowing from

| Precedent | What to borrow |
| --- | --- |
| [HL7 C-CDA header](https://hl7.org/cda/us/ccda/StructureDefinition-USRealmHeader-definitions.html) and [Reason for Referral](https://www.hl7.org/cda/us/ccda/StructureDefinition-ReasonforReferralSection.html) | Document confidentiality and the clinical reason for sending it are distinct. A patient asking for a second opinion does not issue a clinician’s order. |
| [FHIR R4 Composition](https://hl7.org/fhir/R4/composition-definitions.html#Composition.confidentiality), [security labels](https://hl7.org/fhir/R4/security-labels.html) and [DS4P](https://hl7.org/fhir/uv/security-label-ds4p/detailed_specifications.html) | A document classification, purpose of use and constraints on handling each have their own meaning. Rules need a receiver that recognizes them and a basis for enforcement. Some labels themselves reveal sensitive facts. |
| [HL7 refrain codes](https://terminology.hl7.org/en/ValueSet-v3-RefrainPolicy.html) | Existing terms include NOREUSE for use beyond the authorized purpose and NORDSCLCD for redisclosure without a consent directive. They should not be assigned from casual prose. NOREUSE alone cannot tell a service whether a particular AI operation is inside the authorized purpose. |
| [FHIR R4 Consent](https://hl7.org/fhir/R4/consent-definitions.html#Consent.provision.purpose) and [TEFCA](https://rce.sequoiaproject.org/rce/faqs/) | A policy can constrain the purpose for which a recipient accesses information. The participating network or service establishes the rules. A patient's visit goal and a receiver’s authorized use can be different. |
| [Epic Share Everywhere](https://shareeverywhere.epic.com/FAQ) and [NHS England’s Reasonable Adjustment Flag](https://digital.nhs.uk/services/patient-flags-service/reasonable-adjustment-flag) | Epic can limit access to a temporary session and offer a note back because it runs the access service. NHS records specific communication needs for staff. PPP can borrow the clarity of the requested action. A downloaded copy has no session to expire. |
| [W3C ODRL](https://www.w3.org/TR/odrl-model/) and [California’s Sephora settlement](https://oag.ca.gov/news/press-releases/attorney-general-bonta-announces-settlement-sephora-part-ongoing-enforcement) | ODRL distinguishes offers from agreements. Global Privacy Control shows how a small machine-readable signal can have consequences where a law recognizes the choice. Neither gives a PPP field automatic legal status. |

## What the current files actually do

I inspected the cover pages, manifests and attached FHIR records of the published [John Tester examples](https://github.com/portable-patient-pdf/portable-patient-pdf/tree/3469987eab58d2f40b86bef6862ca35bfa4b2cae/examples/john-tester). The distinctions below are observable in the files.

| Example | What survives a data-only read | What a reader could miss |
| --- | --- | --- |
| [J02](https://github.com/portable-patient-pdf/portable-patient-pdf/raw/main/examples/john-tester/J02-specialist.pdf) | A clinical audience and John’s priority question | He intentionally left his earlier report out. A tool could mistakenly look it up. |
| [J03](https://github.com/portable-patient-pdf/portable-patient-pdf/raw/main/examples/john-tester/J03-family.pdf) | The question belongs to the patient. A helper prepared the copy. | The helper’s request is for help remembering the question at the visit. Do not grant the recipient additional access based on that relationship. |
| [J08](https://github.com/portable-patient-pdf/portable-patient-pdf/raw/main/examples/john-tester/J08-writing.pdf) | A preference for written next steps travels in the story’s context. | It describes a communication need. It grants no disclosure rights. |
| [J24a](https://github.com/portable-patient-pdf/portable-patient-pdf/raw/main/examples/john-tester/J24a-visible.pdf) and [J24b](https://github.com/portable-patient-pdf/portable-patient-pdf/raw/main/examples/john-tester/J24b-data.pdf) | The glucose question and value travel in both files. | The cover limits the task to reading this copy and leaves medical decisions to the clinician. Neither the manifest nor the FHIR attachment captures that wording. |

**Separate redaction test.** I used temporary copies of J08 and the TypeScript writer at commit 3469987. I added a restricted confidentiality code to Bundle metadata, and restricted plus no-reuse labels to the story. I tested with and without a separate Composition confidentiality code. Both originals preserved the metadata labels. All six redacted exports dropped those incoming labels, retained the patient assertion and added the corresponding redaction status. The separate Composition code survived when present. All eight files passed PDF/A-3b and applicable digest checks. The published gallery was unchanged. [PPP issue #19](https://github.com/portable-patient-pdf/portable-patient-pdf/issues/19) records the reproduction.

The immediate engineering decision is how to surface unsupported handling labels before export. A restriction might continue to apply, change, or be inappropriate to reveal in the new copy. Silent loss and indiscriminate propagation can both harm the patient.

## A small experiment with no format changes

1. **Use the existing cover.** [PPP §5.6](https://portable-patient-pdf.github.io/spec/1/#voice) already asks for the sender’s request and limits. Let the sender review two ordinary sentences in the final share preview. Retain the existing audience as a description of the readership. Reconfirm the reason whenever the copy is adapted for a different recipient.
2. **Preserve meaning and authorship.** [PPP §7.2](https://portable-patient-pdf.github.io/spec/1/#the-health-story) already supports a priority question, desired outcome and clinical context. Use them when those meanings genuinely fit. Avoid turning temporary instructions for one recipient into enduring patient history. Keep source notices, a proxy’s request and the patient’s words distinguishable. A data-only tool should disclose when the cover is missing.
3. **Make the first automatic action local and reversible.** In an authorized inbox, display the stated purpose, highlight a handling request and offer an unsent draft. For J24, suggest a cited answer from this copy. For a confidential contact request, flag the issue before any reply. The trusted application controls allowed actions. [PPP §12.2](https://portable-patient-pdf.github.io/spec/1/#untrusted-input) treats all file text as untrusted data. The [MCP security principles](https://modelcontextprotocol.io/specification/2025-11-25) place consent and tool control with the host. File contents cannot authorize chart writes, fetching other records, outside processing or forwarding.
4. **Ask the receiver for a separate decision where one matters.** Distinguish “requested,” “received,” “agreed to this scope,” and “cannot honor.” Keep any decision tied to that copy, purpose, recipient and date in the service. Do not send an automatic acknowledgment to an address inside the file. If sharing depends on a commitment, obtain it first. If the recipient cannot honor a required condition, stop and offer a narrower copy.
5. **Decide whether another field earns its place.** Run J02, J03, J08 and J24 through a PDF reader, a data-only importer and an authorized assistant. Ask each to identify who is speaking, what help is wanted, what is excluded, and what permission actually exists. Include a forwarded copy, a changed recipient and a conflicting inner document. If an independent reader repeatedly loses a share-specific limit, investigate one optional structured representation with that partner. Keep the exact visible meaning and test redaction and round trips before standardizing it.

**Success criterion.** The recipient can say what the sender wanted, can distinguish a request from an accepted commitment, and can take the next safe step without gaining any authority from the attachment itself.
