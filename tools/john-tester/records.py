"""Fictional inputs for PPP help. No starter bundle, patient files or network."""
from base64 import b64encode
from hashlib import sha1
from pathlib import Path
from uuid import NAMESPACE_URL, uuid5

STAMP = "2026-12-15T12:00:00Z"
QUESTION = "Which results should we review together?"
DOB = "1978-04-12"
BASE = "https://portable-patient-pdf.github.io/fhir/"
HL7 = "http://terminology.hl7.org/CodeSystem/"
TESTS = [
    ("Sodium", "2951-2", "mmol/L"),
    ("Potassium", "2823-3", "mmol/L"),
    ("Chloride", "2075-0", "mmol/L"),
    ("Glucose", "2345-7", "mg/dL"),
    ("Calcium", "17861-6", "mg/dL"),
    ("Creatinine", "2160-0", "mg/dL"),
    ("Urea nitrogen", "3094-0", "mg/dL"),
    ("Carbon dioxide", "2028-9", "mmol/L"),
]
# Invented intervals for the demonstration reports only, in each test's displayed unit.
INTERVALS = [(135, 145), (3.5, 5.1), (98, 107), (70, 99), (8.6, 10.2), (0.7, 1.3), (7, 20), (22, 29)]

def urn(key):
    return uuid5(NAMESPACE_URL, "https://example.org/fictional-record/" + key).urn


def ref(key):
    return {"reference": urn(key)}


def code(value, system="http://loinc.org"):
    return {"coding": [{"system": system, "code": value}]}


def narrative(text):
    return {"status": "generated", "div": f'<div xmlns="http://www.w3.org/1999/xhtml">{text}</div>'}

WILLOW = "Willow Example Lab"
ORCHARD = "Orchard Example Lab"
RECENT = "2026-12-04"
EARLIER = "2026-06-18"
REPORTS = {
    "recent": (WILLOW, RECENT), "earlier": (ORCHARD, EARLIER),
    "follow": (WILLOW, "2026-12-11"), "metric": (ORCHARD, "2026-10-20"),
    "amended": (WILLOW, "2026-12-06"), "scan": ("Example Imaging", "2026-09-07"),
    "note": ("Example Records", RECENT), "summary": ("Patient copy", "2026-12-15"),
    "series": (WILLOW, "2026-12-12"),
}


def measurement(index, value, date):
    return (*TESTS[index], value, date, *INTERVALS[index])


REPORT_ROWS = {
    "recent": [measurement(i, v, RECENT) for i, v in enumerate([139, 4.2, 103, 91])],
    "earlier": [measurement(i, v, EARLIER) for i, v in enumerate([141, 4.1, 104, 95, 9.4, 0.9, 16, 25])],
    "follow": [measurement(3, 93, "2026-12-11")],
    "amended": [measurement(3, 92, RECENT)],
    "metric": [("Glucose", "14749-6", "mmol/L", 5.2, "2026-10-20", 3.9, 5.5)],
    "series": [measurement(3, 85 + i % 10, f"2026-11-{i:02d}") for i in range(1, 27)],
}
BOTH = "pages-and-attachment"
CITE = "cited-only"
REC = [("recent", BOTH)]
PAIR = REC + [("earlier", BOTH)]
CITED = [("recent", CITE), ("earlier", CITE)]
GLUCOSE = [("recent", CITE)]
FAMILY = "family-member"
SELF = "care-recipient"


def source_file(key):
    return Path("out/J02-specialist.pdf" if key == "summary" else key + ".pdf")


def example(slug, title, story=QUESTION, docs=(), *, audience="clinician", style="original",
            proxy=False, pick=None, printed=None, medicines=None, allergy=False, listed=False):
    return dict(slug=slug, title=title, story=story, docs=docs, audience=audience, style=style,
                proxy=proxy, pick=pick, printed=printed, medicines=medicines, allergy=allergy, listed=listed)


# Illustrative choices by the sender of each copy. Never infer them from the
# audience, redaction style, clinical data, or a previous export.
REASONS = {
    "J01": "I’m keeping both lab reports together for my own records.",
    "J02": "I’d like to discuss my latest results with my specialist. I left my earlier report out.",
    "J03": "I’m sending this question with permission. I’d like help remembering it at the visit.",
    "J04": "I’d like my clinician to review the December results before my appointment.",
    "J05": "I’d like to discuss my latest results. I included the earlier ones for comparison.",
    "J06": "I’d like a second opinion on the two reports. I’m bringing just the lab history.",
    "J07a": "I’d like to talk about how I felt on the walk. This is my own account.",
    "J07b": "I’d like to share my observations with John’s clinician. I can only describe what I saw.",
    "J08": "I want to prepare for the visit. I’d like the next steps in writing.",
    "J09a": "I have no allergy information in this record. I’d like to check what’s missing.",
    "J09b": "I’d like to confirm that my allergy history is still accurate.",
    "J10a": "I’d like to discuss my list in person. I withheld the medication details from this copy.",
    "J10b": "I’m asking about one medication. My full list is outside this copy.",
    "J11": "I’d like to check which medications still belong on my current list.",
    "J12": "I’d like help understanding the units on these two reports.",
    "J13": "I’m preparing for a return visit. I’d like to review what has changed.",
    "J14": "I’m keeping this report so I can find the original again.",
    "J15a": "I’d like to check whether this is still the latest version.",
    "J15b": "I’d like my clinician to compare this correction with the first report.",
    "J16": "I’d like help deciding which reports to bring. I’ve shared only the list.",
    "J17": "I want to check where this one result came from. I left out the report.",
    "J18": "I’d like help finding a clearer copy. I left the scan out.",
    "J19": "I’d like help remembering my appointment. I’ve shared only the reminder.",
    "J20": "I’d like help with this reminder while keeping my name private.",
    "J21a": "I’d like to review this note with my clinician.",
    "J21b": "I’d like help remembering the written plan. I’m keeping the original private.",
    "J22": "I’m saving the exact copy I shared earlier, including its attachments.",
    "J23": "I’d like to start with the first November result, then review the medication list.",
    "J24": "I want my December 4 glucose result and its source from this copy only. I’m leaving medical decisions to my clinician.",
    "J25": "My discharge sheet and portal disagree about tablet B. I’d like to check just these two medicines.",
}


def cases():
    # The first export is also the nested original in J22.
    yield example("J02-specialist", "My latest lab report", docs=REC)
    yield example("J01-archive", "My two lab reports", docs=PAIR, audience=SELF)
    yield example("J03-family", "A question for my family", style="blocked", audience=FAMILY, proxy=True)
    yield example("J04a-attached", "My report with its original", docs=REC)
    yield example("J04b-pages", "My report on the page", docs=[("recent", "pages-only")])
    for letter, count in [("a", 4), ("b", 0)]:
        yield example("J05" + letter + "-summary", "My short summary", docs=CITED, printed=count)
    yield example("J06-opinion", "A second opinion", "How do the results from these two labs fit together?", PAIR)
    yield example("J07a-patient", "How I felt after walking", "I felt tired after walking to the store.")
    yield example("J07b-helper", "What I saw on the walk", "I saw John sit down twice on the way home.", proxy=True)
    yield example("J08-writing", "How I prefer to communicate", "I follow the plan best when I have the next steps in writing.")
    for suffix, flag in [("unavailable", False), ("none-known", True)]:
        yield example(("J09b-" if flag else "J09a-") + suffix, "My allergy history",
                      "Can we check what my record says about allergies?", allergy=flag)
    for slug, n in [("J10a-withheld", 0), ("J10b-selected", 1), ("J11-status", 2)]:
        yield example(slug, "My medication history", "Which items in my list need an update?", medicines=n)
    yield example("J12-units", "Two ways to report glucose", "Why do the units on my results differ?",
                  [("recent", BOTH), ("metric", BOTH)], pick="glucose")
    yield example("J13a-before", "Before my return visit", docs=REC)
    yield example("J13b-after", "Since my last visit", "What changed after my last visit?", REC + [("follow", BOTH)])
    yield example("J14-repeat", "A copy I can reopen", docs=REC, audience=SELF)
    yield example("J15a-first", "My first result", "Is this the latest version?", REC, pick="glucose")
    yield example("J15b-amended", "My amended result", "Which version is in my chart?", [("amended", BOTH)])
    yield example("J16-list", "My report list", "Which records should I bring?", listed=True)
    yield example("J17-citation", "A result with a citation", "Which report did this result come from?",
                  GLUCOSE, pick="glucose")
    yield example("J18-scan", "A scan I left out", "Is there a readable copy of the report?",
                  [("scan", "not-shown")], style="blocked", audience=FAMILY)
    for slug, style in [("J19a-blocked", "blocked"), ("J19b-labeled", "labeled"),
                        ("J20a-alias", "aliased"), ("J20b-alias", "aliased")]:
        yield example(slug, "My appointment reminder", "My visit reminder says John Tester.",
                      style=style, audience=FAMILY)
    yield example("J21a-note", "My original note", "Which part of this note matters?", [("note", BOTH)])
    yield example("J21b-text", "The shareable text", "Which part of this note matters?",
                  [("note", "text-only")], style="blocked", audience=FAMILY)
    yield example("J22-enclosed", "My earlier summary", "I kept a copy of the summary I sent.",
                  [("summary", "attachment-only")], audience=SELF)
    for slug, pick in [("J23a-short", "first"), ("J23b-long", None)]:
        yield example(slug, "Reading my results", "Can we review the November 1 result first?",
                      [("series", CITE)], pick=pick, medicines=2)
    for slug, printed in [("J24a-visible", 1), ("J24b-data", 0)]:
        yield example(slug, "One result for review", "What was my glucose result on December 4?",
                      GLUCOSE, pick="glucose", printed=printed, audience="ai-assistant")
    yield example("J25-visit", "My visit plan", "Should tablet B still be on my list?", medicines=2)


def labels(code_value):
    return {"security": code(code_value, HL7 + "v3-ObservationValue")["coding"]}


def document(c):
    entries, sections, sources, citations = [], [], [], []

    def add(kind, key, **fields):
        link = urn(key)
        entries.append({"fullUrl": link, "resource": {
            "resourceType": kind, "id": link.removeprefix("urn:uuid:"), **fields}})
        return ref(key)

    def section(title, coding, text, items, empty="unavailable"):
        row = {"title": title, "code": coding, "text": narrative(text)}
        if items:
            row["entry"] = items
        else:
            row["emptyReason"] = code(empty, HL7 + "list-empty-reason")
        sections.append(row)

    slug = c["slug"]
    patient = ref("patient")
    sender = ref("helper") if c["proxy"] else patient
    add("Composition", "summary-" + slug, status="final", type=code("60591-5"), subject=patient,
        date=STAMP, title=c["title"] + " (selected information)", author=[sender],
        text=narrative("Selected information for a fictional visit."), section=sections)
    add("Patient", "patient", name=[{"family": "Tester", "given": ["John"]}],
        birthDate=DOB, gender="male", text=narrative("John Tester."))
    if c["proxy"]:
        add("RelatedPerson", "helper", patient=patient, name=[{"family": "Samplewell", "given": ["Sylvie"]}],
            relationship=[{"text": "Sister"}])
    missing = "No information available in this record."
    section("Problems", code("11450-4"), missing, [])
    allergies = []
    if c["allergy"]:
        allergies.append(add("AllergyIntolerance", "nka", patient=patient, asserter=patient,
                             clinicalStatus=code("active", HL7 + "allergyintolerance-clinical"),
                             verificationStatus=code("confirmed", HL7 + "allergyintolerance-verification"),
                             code={**code("716186003", "http://snomed.info/sct"), "text": "No known allergies"},
                             meta=labels("PATAST"), text=narrative("No known allergies.")))
    section("Allergies", code("48765-2"), "No known allergies." if allergies else missing, allergies)
    meds, descriptions = [], []
    visit = slug == "J25-visit"
    for name, status in [("Demo tablet A", "active"), ("Demo tablet B", "stopped")][:(c["medicines"] or 0)]:
        line = name + (" — Taking" if status == "active" else " — Stopped")
        details = {}
        if visit:
            dose = "10 mg each morning" if status == "active" else "5 mg each evening"
            details = dict(dosage=[{"text": dose}], dateAsserted=STAMP)
            line += " " + (dose if status == "active" else "December 9, previously " + dose)
        descriptions.append(line)
        meds.append(add("MedicationStatement", name, status=status, subject=patient, informationSource=patient,
                        medicationCodeableConcept={"text": name}, meta=labels("PATAST"), text=narrative(line), **details))
    withheld = c["medicines"] == 0
    section("Medication summary", code("10160-0"),
            ("Partial list. " if len(meds) == 1 or visit else "") + (", ".join(descriptions)
            or ("Medication history withheld." if withheld else missing)), meds,
            "withheld" if withheld else "unavailable")

    # The helper sends J03. John remains the author of his own question.
    speaker = sender if slug == "J07b-helper" else patient
    fields = [("priorityQuestion" if c["story"].endswith("?") else "context", c["story"])]
    if visit:
        fields = [
            ("chiefConcern", "I stopped Demo tablet B on December 9 when I left the hospital. "
             "My portal still shows it as active."),
            ("priorityQuestion", c["story"]),
            ("context", "How can I report future changes? Can I use the portal?"),
        ]
    account = " ".join(answer for _, answer in fields)
    story = add("QuestionnaireResponse", "story-" + account, status="completed", subject=patient,
                author=speaker, source=speaker, questionnaire=BASE + "Questionnaire/health-story",
                meta=labels("PATAST" if speaker == patient else "PACQAST"), text=narrative(account),
                item=[{"linkId": key, "answer": [{"valueString": answer}]} for key, answer in fields])
    section("Patient story", code("81338-6"), account, [story])

    labs, docs, details, titles, issuers = [], [], [], [], {}
    if any(key in REPORT_ROWS for key, _ in c["docs"]):
        device = add("Device", "app", deviceName=[{"name": "PPP Examples", "type": "user-friendly-name"}])
    selection = [("recent", "listed"), ("earlier", "listed")] if c["listed"] else c["docs"]
    for i, (key, mode) in enumerate(selection):
        lab, date = REPORTS[key]
        title = lab + " • " + date
        attachment = {"contentType": "application/pdf", "creation": date}
        if mode in (BOTH, "attachment-only"):
            attachment["url"] = f"source-{i+1}.pdf"
            if key != "summary":  # J22 binds J02 after its final PDF is written.
                attachment["hash"] = b64encode(sha1(source_file(key).read_bytes()).digest()).decode()
        authors = []
        if key != "summary":
            if lab not in issuers:
                issuers[lab] = add("Organization", lab, name=lab)
            authors = [issuers[lab]]
        kind = {"scan": "Scan", "note": "Visit note", "summary": "Earlier patient summary"}.get(key, "Lab report")
        doc = add("DocumentReference", "source-" + key, status="current", description=title,
                  type={"text": kind}, subject=patient, author=authors or [patient], date=STAMP,
                  text=narrative(title) if c["style"] == "original" else narrative("Selected document."),
                  content=[{"attachment": attachment}])
        if mode != CITE:
            titles.append(title)
            docs.append(doc)
        if mode == "listed":
            continue
        sources.append(dict(key=key, mode=mode, resource=doc["reference"], file=str(source_file(key))))
        targets = []
        for n, (label, number, unit, value, when, low, high) in enumerate(REPORT_ROWS.get(key, [])):
            if (c["pick"] == "glucose" and label != "Glucose") or (c["pick"] == "first" and n):
                continue
            row = f"{when} {label} {value} {unit} (fictional range {low}–{high})."
            details.append(row)
            units = {"unit": unit, "system": "http://unitsofmeasure.org", "code": unit}
            event = "recent" if key == "amended" else key
            amended = key == "amended"
            lab_ref = add("Observation", f"{event}/{when}/{number}", status="amended" if amended else "final",
                          text=narrative(row), subject=patient, effectiveDateTime=when, performer=authors,
                          category=[code("laboratory", HL7 + "observation-category")],
                          code={**code(number), "text": label}, derivedFrom=[doc],
                          valueQuantity={"value": value, **units},
                          referenceRange=[{"low": {"value": low, **units}, "high": {"value": high, **units}}])
            targets.append(lab_ref)
            citations.append(dict(resource=lab_ref["reference"], sourceDocumentIndex=i, pageNumber=1))
        if targets:
            labs.extend(targets)
            add("Provenance", "origin-" + key + "-" + str(len(targets)), recorded=STAMP, target=targets,
                entity=[{"role": "source", "what": doc}],
                agent=[{"type": code(role, HL7 + "provenance-participant-type"), "who": who}
                       for role, who in [("author", authors[0]), ("assembler", device)]])
    if labs:
        section("Lab results", code("30954-2"), "Selected results. " + " ".join(details), labs)
    if docs:
        group = "document-list" if c["listed"] else "source-documents"
        section("Report list" if c["listed"] else "Source documents", code(group, BASE + "CodeSystem/section"),
                ", ".join(titles) if c["style"] == "original" else "Selected document.", docs)
    printed = len(labs) if c["printed"] is None else c["printed"]
    states = {"health-story": "printed"}
    if labs:
        states["labs"] = "printed" if printed else "embedded"
    if meds:
        states["medications"] = "printed"
    if allergies:
        states["allergies"] = "printed"
    if docs:
        states[group] = "embedded" if slug.startswith("J22") else "printed"
    bundle = {"resourceType": "Bundle", "type": "document", "timestamp": STAMP, "entry": entries,
              "identifier": {"system": "urn:ietf:rfc:3986", "value": urn("export-" + slug)}}
    key = slug.split("-")[0]
    reason = REASONS[key] if key in REASONS else REASONS[key[:3]]
    return dict(slug=slug, reason=reason, title=c["title"], audience=c["audience"], style=c["style"], states=states,
                printed=printed, labs=len(labs), bundle=bundle, sources=sources, provenance=citations)


def plans():
    return [document(c) for c in cases()]
