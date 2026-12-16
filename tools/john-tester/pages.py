"""Draw the demonstration pages and standalone mock reports."""
import json
import os
import sys
from pathlib import Path

import reportlab
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import letter
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen.canvas import Canvas

from records import DOB, REPORTS, REPORT_ROWS, source_file, plans

# ReportLab reads the environment before applying its invariant timestamp.
os.environ.pop("SOURCE_DATE_EPOCH", None)

INK, DIM, TEAL, RUST = "#142F43", "#40596A", "#00645F", "#9B3C16"
URL = "https://portable-patient-pdf.github.io/"
for font in ["Vera", "VeraBd"]:
    pdfmetrics.registerFont(TTFont(font, str(Path(reportlab.__file__).parent / "fonts" / (font + ".ttf"))))


class Sheet(Canvas):
    def __init__(self, name, title, text_only=False):
        super().__init__(name, pagesize=letter, invariant=1, pageCompression=1,
                         initialFontName="Vera", pdfVersion=(1, 7))
        self.text_only = text_only
        self.setTitle(title)
        self.setAuthor("PPP Examples")

    def line_of_text(self, x, top, words, size=11, color=INK, bold=False, link=None, limit=568):
        font = "VeraBd" if bold else "Vera"
        end = x + pdfmetrics.stringWidth(words, font, size)
        assert end <= limit and top < 780, (words, end)
        self.setFillColor(HexColor(color))
        self.setFont(font, size)
        self.drawString(x, 792 - top, words)
        if link:
            self.linkURL(link, (x, 792 - top - 3, end, 792 - top + size), thickness=0, F=4)
        return end

    def band(self, top, height=1, color="#CFDDDF", x=44, width=524):
        if self.text_only:  # The release writer audits text only on redacted pages.
            return
        self.setFillColor(HexColor(color))
        self.rect(x, 792 - top - height, width, height, fill=1, stroke=0)

    def masthead(self, left, right):
        self.band(0, 7, TEAL, 0, 612)
        self.line_of_text(44, 43, left, 10, TEAL, True)
        self.line_of_text(400, 43, right, 10, RUST, True)
        self.band(57)

    def finish(self, page, total):
        self.band(734)
        t = self.line_of_text
        x = t(44, 758, "This is a Portable Patient PDF. ", 9, DIM)
        x = t(x, 758, "About the format", 9, TEAL, link=URL + "about/")
        x = t(x, 758, " · ", 9, DIM)
        t(x, 758, "How to read this file", 9, TEAL, link=URL + "read/")
        t(494, 758, f"{page} of {total}", 9, DIM, True)
        self.showPage()

    def paragraph(self, top, words, size=11, step=16, color=INK, bold=False, x=44):
        line = ""
        for word in words.split():
            trial = (line + " " + word).strip()
            if pdfmetrics.stringWidth(trial, "VeraBd" if bold else "Vera", size) > 568 - x:
                self.line_of_text(x, top, line, size, color, bold)
                top += step
                line = word
            else:
                line = trial
        self.line_of_text(x, top, line, size, color, bold)
        return top + step

    def grid(self, top, headers, rows, columns, height=32):
        self.band(top, 25, INK)
        for x, head in zip(columns, headers, strict=True):
            self.line_of_text(x, top + 17, head, 10, "#FFFFFF", True)
        y = top + 25
        for i, row in enumerate(rows):
            if i % 2 == 0:
                self.band(y, height, "#EFF5F5")
            for j, (x, cell) in enumerate(zip(columns, row, strict=True)):
                end = columns[j+1] - 3 if j+1 < len(columns) else 568
                self.line_of_text(x, y + height / 2 + 4, cell, 10.5, INK, j == 1, limit=end)
            y += height
        assert y < 725
        self.band(y)
        return y + 30


def evidence(path):
    """Run OCR locally on this invented note. Preserve independent text-layer positions."""
    import csv
    import subprocess
    from xml.etree import ElementTree

    subprocess.run(["pdftoppm", "-r", "216", "-singlefile", "-png", path, "ocr"], check=True)
    tsv = subprocess.check_output(["tesseract", "ocr.png", "stdout", "--psm", "6", "tsv"], text=True)
    words = []
    for item in csv.DictReader(tsv.splitlines(), delimiter="\t"):
        if item["level"] != "5":
            continue
        words.append(dict(text=item["text"], box=dict(
            x=int(item["left"])/1836, y=int(item["top"])/2376,
            width=int(item["width"])/1836, height=int(item["height"])/2376)))
    for word, following in zip(words, words[1:]):
        if following["box"]["y"] - word["box"]["y"] > 0.04:
            word["lineBreakAfter"] = True
    xml = ElementTree.fromstring(subprocess.check_output(["pdftotext", "-bbox", path, "-"]))
    layer = []
    for item in xml.iterfind(".//{*}word"):
        x, y, right, bottom = [float(item.attrib[k]) for k in ("xMin", "yMin", "xMax", "yMax")]
        layer.append(dict(text=item.text, box=dict(x=x/612, y=y/792, width=(right-x)/612, height=(bottom-y)/792)))
    assert words and [w["text"] for w in words] == [w["text"] for w in layer], ([w["text"] for w in words], [w["text"] for w in layer])
    return [dict(visible=words, layer=layer)]


def prepare():
    import struct
    from PIL import ImageCms, Image
    from reportlab.lib.utils import ImageReader

    icc = bytearray(ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes())
    icc[24:36] = struct.pack(">6H", 2026, 12, 15, 12, 0, 0)
    Path("srgb.icc").write_bytes(icc)
    for key, (lab, date) in REPORTS.items():
        if key == "summary":
            continue
        path = source_file(key)
        sheet = Sheet(str(path), f"{lab} • {date}")
        t = sheet.line_of_text
        if key == "scan":
            # An image-only, unreadable scan. Never included in an output.
            sheet.drawImage(ImageReader(Image.new("L", (16, 16), 190)), 48, 200, 490, 300)
        elif key == "note":
            t(44, 70, "FICTIONAL EXAMPLE", 17, RUST, True)
            t(44, 140, "John Tester", 20, INK, True)
            t(44, 210, "Bring the written plan to the visit", 18)
            t(44, 739, "Visit note   Page one of one", 14, TEAL)
        else:
            sheet.masthead("LABORATORY   /   " + ("AMENDED REPORT" if key == "amended" else "FINAL REPORT"),
                           "FICTIONAL EXAMPLE")
            t(44, 103, lab, 24, INK, True)
            t(44, 138, f"John Tester    /    Born {DOB}    /    Male", 12)
            t(44, 166, f"Serum chemistry   /   Issued {date}", 12, TEAL, True)
            rows = [[name, str(value), unit, when, f"{low}–{high}"]
                    for name, _, unit, value, when, low, high in REPORT_ROWS[key]]
            sheet.grid(195, ["Test", "Value", "Unit", "Collected", "Range"], rows,
                       [52, 190, 267, 357, 480], 16 if len(rows) > 12 else 39)
            if key == "amended":
                t(44, 358, "Correction to the glucose result collected on December 4.", 12, RUST, True)
            t(44, 678, "Ranges use the unit in the same row. No flags were supplied.", 11, DIM)
            t(44, 702, "Invented values and ranges. For demonstration only.", 11, RUST, True)
            sheet.band(730)
            t(44, 755, f"{lab} • {date}    /    Page 1 of 1", 10, DIM, True)
        sheet.save()
    Path("evidence.json").write_text(json.dumps(evidence("note.pdf")))
    Path("plans.json").write_text(json.dumps(plans(), ensure_ascii=False))


HIGHLIGHTS = {
    "J02": "Four results on page 2. The lab’s own report on page 3.",
    "J01": "Twelve results on page 2. Both reports on pages 3 and 4.",
    "J03": "One question in the patient’s words. No lab results or reports.",
    "J04a": "I included the report on page 3 and as a separate file.",
    "J04b": "I included the report on page 3 without attaching its file.",
    "J05a": "I printed four results. All twelve travel in the data.",
    "J05b": "I included twelve results in the data only.",
    "J06": "My December and June reports came from different labs.",
    "J07a": "My account of how I felt during a walk.",
    "J07b": "My own observations as John’s care partner.",
    "J08": "My preference for written instructions after the visit.",
    "J09a": "My allergy history is missing from this record.",
    "J09b": "I reported no known allergies. My statement is on page 2.",
    "J10a": "I left my medication list out of this copy.",
    "J10b": "One medication on page 2. This is a partial list.",
    "J11": "My list includes a medication I stopped taking.",
    "J12": "Two glucose results in different units on page 2.",
    "J13a": "Four results from my December 4 report.",
    "J13b": "My four earlier results plus one from December 11.",
    "J14": "A dated copy of four results and their original report.",
    "J15a": "The first version of my December 4 glucose result.",
    "J15b": "The lab corrected my December 4 result on December 6.",
    "J16": "Two report titles and dates. I left the reports out.",
    "J17": "One result on page 2. I cited the report without sending it.",
    "J18": "A notice on page 2 explains why I left out the scan.",
    "J19a": "I replaced my name with redaction marks in my story.",
    "J19b": "I replaced my name with labels in the story below.",
    "J20a": "My reminder uses an alias. This is the first copy.",
    "J20b": "My reminder uses the same alias in this second copy.",
    "J21a": "My visit note on page 2 and a copy of the original file.",
    "J21b": "Redacted words from my visit note appear on page 2.",
    "J22": "I enclosed a separate three-page PDF with its own files.",
    "J23a": "One result on page 2. My medication list on page 3.",
    "J23b": "Results on pages 2 and 3. My medication list on page 4.",
    "J24a": "One glucose result on page 2 and in the data.",
    "J24b": "One glucose result in the data only.",
}


def describe(p, resources, sources):
    """Describe the actual selection, including extra information visible in originals."""
    slug = p["slug"]
    redacted = p["style"] != "original"
    if slug.startswith("J03"):
        intro = "I made this custom copy on the patient’s behalf."
    elif slug.startswith("J07b"):
        intro = "I’m Sylvie Samplewell, John Tester’s sister. I prepared this custom copy for him."
    else:
        intro = "I chose what to include in this custom copy."
    paragraphs = [intro + " My one health story appears here and in the data."]
    n = p["labs"]
    if n:
        k = p["printed"]
        if k == 0:
            line = f"I included {n} lab result{'s' if n > 1 else ''} only in the data. None appears on these pages."
        elif k < n:
            line = f"I printed {k} of {n} lab results. The data holds all {n}, including {n-k} earlier results."
        else:
            line = f"I printed {n} lab result{'s' if n > 1 else ''} and included the same results in the data."
        paragraphs.append(line)
    if resources["MedicationStatement"]:
        paragraphs.append("I printed both medication entries and included both in the data."
                          if len(resources["MedicationStatement"]) == 2
                          else "I printed one medication and included it in the data. My list is partial.")
    if resources["AllergyIntolerance"]:
        paragraphs.append("I printed one allergy statement and included it in the data.")
    if p["states"].get("document-list"):
        paragraphs.append("I printed two report listings from the data. Neither report travels with this list.")
    if redacted:
        person = resources["Patient"][0]
        paragraphs.append(f"I masked names. The data retains birth year {person['birthDate']} and sex "
                          f"({person['gender']}). This copy could still be recognizable.")
    else:
        paragraphs.append(f"I included John Tester’s name, birth date ({DOB}) and sex (male) in the data.")
    paragraphs.append("I left out addresses, phone, email, patient numbers and contacts. I kept any clinicians, "
                      "organizations or visits tied to entries. These records include no visits.")
    paragraphs.append("I drew this summary from the original records. Where they differ, the originals are correct.")
    paragraphs.append("I made these pages for people and included files for programs. ppp-data.fhir.json holds "
                      "the record and my reason. ppp-manifest.json lists the contents.")
    if redacted:
        paragraphs.append("ppp-redaction.json describes the redaction. I included no original files.")
    shown = [s for s in sources if s["mode"] != "cited-only"]
    if shown:
        paragraphs.append(f"I included {len(shown)} source document{'s' if len(shown)>1 else ''} in this form.")
    for i, source in enumerate(sources):
        mode = source["mode"]
        label = source["label"]
        name = f"source-{i+1}.pdf"
        page = source.get("page")
        if mode == "pages-and-attachment":
            paragraphs.append(f"I showed {label} on page {page} and attached it as {name}.")
        elif mode == "pages-only":
            paragraphs.append(f"I showed {label} on page {page}. I omitted its file to save space.")
        elif mode == "attachment-only":
            paragraphs.append(f"I attached the earlier summary as {name}. It opens separately because it is a PPP.")
        elif mode == "text-only":
            paragraphs.append(f"I showed redacted text for {label} on page {page}. Redaction excludes the original.")
        elif mode == "not-shown":
            paragraphs.append(f"I replaced {label} with a notice on page {page}. I could not read the scan safely.")
    if slug.startswith(("J12", "J15a")):
        paragraphs.append("The first report also shows three results outside my selected summary.")
    count = len(sources) - len(shown)
    paragraphs.append(f"I cited {count} more report{'s' if count>1 else ''} without including the files or pages."
                      if count else "I cited no other reports.")
    return paragraphs


def visit_plan(p, by_type):
    """J25. The content and disclosure fit on one sheet, including the notes area."""
    sheet = Sheet("cover.pdf", p["title"])
    text = sheet.line_of_text
    answers = {a["linkId"]: a["answer"][0]["valueString"] for a in by_type["QuestionnaireResponse"][0]["item"]}
    text(44, 43, "PRIMARY CARE    /    " + p["bundle"]["timestamp"][:10], 10, TEAL, True)
    text(442, 43, "FICTIONAL EXAMPLE", 10, RUST, True)
    sheet.band(54, 1.5, TEAL)
    text(44, 88, p["title"], 25, INK, True)
    text(376, 81, "John Tester", 15, INK, True)
    text(376, 98, "Born April 12, 1978", 10, DIM)
    text(44, 109, "I made this for my care team and me.", 11, DIM)
    text(44, 129, "I included data files without redaction. File details are at the end.", 9, DIM)

    sheet.band(146, 109, "#E7F3F0")
    sheet.band(146, 109, TEAL, width=3)
    text(58, 168, "Why I’m sharing this", 11, TEAL, True)
    end = sheet.paragraph(190, p["reason"], 12, 17, x=58)
    assert end <= 225
    text(58, 238, answers["priorityQuestion"], 18, INK, True)
    end = sheet.paragraph(279, answers["chiefConcern"], 12, 17)
    assert end <= 315

    text(44, 328, "Medicines to check", 15, INK, True)
    text(366, 328, "Partial list   /   Reported by me", 10, DIM, True)
    rows = []
    for med in by_type["MedicationStatement"]:
        status = {"active": "Taking", "stopped": "Stopped"}[med["status"]]
        dose = med["dosage"][0]["text"]
        rows.append([med["medicationCodeableConcept"]["text"], status,
                     dose if status == "Taking" else "Previously " + dose])
    sheet.grid(342, ["Medicine", "Status", "Dose and timing"], rows, [53, 249, 366], 32)
    text(44, 467, answers["context"], 12, INK, True)

    text(44, 506, "My notes before I leave", 15, INK, True)
    for y, label, start in [(539, "Plan we agreed on", 169), (575, "Who will follow up and when", 222),
                             (611, "Where to send changes", 194)]:
        text(44, y, label, 11, DIM)
        sheet.band(y + 4, 0.7, "#899CA5", start, 568 - start)

    sheet.band(639)
    text(44, 656, "About this document", 9, INK, True)
    for i, line in enumerate([
        "I chose 1 story and 2 medicines for this custom summary, on paper and in data.",
        "My data include my name, birth date and sex. No clinicians, organizations",
        "or visits are linked. I cited no reports and attached none.",
        "I summarized my records. Where they differ, the originals are correct.",
        "My page is for people. My attachments for software are ppp-data.fhir.json",
        "(record) and ppp-manifest.json (inventory).",
    ]):
        text(44, 670 + 10 * i, line, 8, DIM, limit=368)
    text(384, 656, "Portable Patient PDF, version 1", 8, INK, True)
    for i, (name, path) in enumerate([("Specification", "spec/1/"), ("About", "about/"), ("Reading", "read/")]):
        text(384, 670 + 20 * i, name, 8, DIM, True)
        text(384, 680 + 20 * i, URL + path, 8, TEAL, link=URL + path)
    sheet.finish(1, 1)
    sheet.save()


def render(p):
    from collections import defaultdict
    bundle = p["bundle"]
    slug = p["slug"]
    redacted = p["style"] != "original"
    by_type = defaultdict(list)
    mapped = {}
    for entry in bundle["entry"]:
        resource = entry["resource"]
        by_type[resource["resourceType"]].append(resource)
        mapped[entry["fullUrl"]] = resource
    if slug == "J25-visit":
        visit_plan(p, by_type)
        print("[]")  # No source pages.
        return
    story = by_type["QuestionnaireResponse"][0]["item"][0]["answer"][0]["valueString"]
    sources = p["sources"]
    count = p["printed"]
    extra = any(by_type[k] for k in ("MedicationStatement", "AllergyIntolerance")) or "document-list" in p["states"]
    tables = (count + 13) // 14 + int(extra)
    last = tables + 1
    for source in sources:
        if source["mode"] not in ("attachment-only", "cited-only"):
            last += 1
            source["page"] = last
        source["label"] = mapped[source["resource"]]["description"]
    audience = {"clinician": "SPECIALIST VISIT", "care-recipient": "PERSONAL ARCHIVE",
                "family-member": "FAMILY UPDATE", "ai-assistant": "ASSISTANT REVIEW"}[p["audience"]]
    f = Sheet("cover.pdf", p["title"], text_only=redacted)
    t = f.line_of_text
    f.masthead(audience, "FICTIONAL EXAMPLE")
    t(44, 99, p["title"], 24, INK, True)
    maker = "Prepared by the patient" if redacted else "John Tester"
    if slug.startswith("J03"):
        maker = "Prepared by a person acting for the patient"
    elif slug.startswith("J07b"):
        maker = "Sylvie Samplewell, for John Tester"
    elif slug.startswith("J02"):
        maker += ", with typing help"
    t(44, 125, maker + "    /    " + bundle["timestamp"][:10], 11, TEAL, True)
    f.band(147, 81, "#E5F2F0")
    f.band(147, 81, TEAL, width=4)
    t(60, 168, "Why I’m sharing this", 12, TEAL, True)
    # Give each sentence its own line so a limit is as visible as the request.
    sentences = p["reason"].split(". ")
    assert 1 <= len(sentences) <= 2
    for i, sentence in enumerate(sentences):
        t(60, 191 + 18*i, sentence + ("." if i+1 < len(sentences) else ""), 12, INK, limit=552)
    key = slug.split("-")[0]
    y = f.paragraph(251, HIGHLIGHTS[key], 11, 16, INK, True)
    if redacted:
        y = f.paragraph(y + 6, p["notice"], 10, 14, RUST)
    t(44, y + 23, "About this document", 17, INK, True)
    y += 48
    for line in describe(p, by_type, sources):
        y = f.paragraph(y, line, 10.3, 14) + 2
    assert y <= 583, (slug, y)
    t(44, 594, "Portable Patient PDF, version 1", 10, TEAL, True)
    for i, (label, path) in enumerate([("Specification", "spec/1/"), ("About", "about/"), ("Reading", "read/")]):
        t(44, 611 + i * 15, label, 10, DIM)
        t(135, 611 + i * 15, URL + path, 10, TEAL, link=URL + path)
    f.band(655)
    t(44, 675, "Health story   /   " + ("Care partner account" if slug.startswith("J07b") else "Patient account"),
      12, TEAL, True)
    assert f.paragraph(699, story, 12, 16) <= 731
    f.finish(1, last)

    for start in range(0, count, 14):
        f.masthead("JOHN TESTER   /   RESULTS", "FICTIONAL EXAMPLE")
        t(44, 104, "My lab results", 24, INK, True)
        t(44, 131, "Fictional ranges use the unit in each row. The reports contain no flags.", 11, DIM)
        rows = []
        for lab, citation in zip(by_type["Observation"][start:start+14], p["provenance"][start:start+14], strict=True):
            if len(rows) + start == count:
                break
            q = lab["valueQuantity"]
            interval = lab["referenceRange"][0]
            limits = f'{interval["low"]["value"]}–{interval["high"]["value"]}'
            rows.append([lab["code"]["text"], str(q["value"]), q["unit"], lab["effectiveDateTime"],
                         limits, f'{citation["sourceDocumentIndex"] + 1} / p. 1'])
        y = f.grid(153, ["Test", "Value", "Unit", "Date", "Range", "Source"], rows,
                   [52, 167, 229, 305, 395, 490], 29)
        for i, source in enumerate(sources):
            position = f"page {source['page']} in this copy" if "page" in source else "citation only"
            y = f.paragraph(y, f"Source {i+1}   /   {source['label']}   /   {position}", 10.5, 18, TEAL, True)
        if slug.startswith("J15"):
            t(44, y+10, "Amended on 2026-12-06" if slug.startswith("J15b") else "First report • Final", 12, RUST, True)
        f.finish(2 + start // 14, last)
    if extra:
        f.masthead("JOHN TESTER   /   SUMMARY", "FICTIONAL EXAMPLE")
        if by_type["MedicationStatement"]:
            t(44, 104, "My medications", 23, INK, True)
            rows = [[r["medicationCodeableConcept"]["text"], {"active": "Taking", "stopped": "Stopped"}[r["status"]]]
                    for r in by_type["MedicationStatement"]]
            f.grid(156, ["Medication", "Status"], rows, [52, 350], 40)
        elif by_type["AllergyIntolerance"]:
            t(44, 104, "My allergy history", 23, INK, True)
            f.grid(156, ["Record", "Patient statement"], [["Allergies", "No known allergies"]], [52, 280], 40)
        else:
            t(44, 104, "Reports I have on file", 23, INK, True)
            f.grid(156, ["Title and issue date", "Availability"],
                   [[doc["description"], "Listed only"] for doc in by_type["DocumentReference"]], [52, 350], 40)
        f.finish(1 + tables, last)
    for s in sources:
        if s["mode"] not in ("text-only", "not-shown"):
            continue
        f.masthead("SOURCE   /   REDACTED", "FICTIONAL EXAMPLE")
        t(44, 104, s["label"], 18, INK, True)
        if s["mode"] == "not-shown":
            f.paragraph(155, "I could not obtain readable text from this scan. I left the image and file out.", 13, 21)
        else:
            t(44, 148, "I included only the words recovered and redacted from this note.", 12, TEAL)
            y = 207
            for line in s["text"][0].splitlines():
                y = f.paragraph(y, line, 14, 23) + 8
            assert y < 724
        f.finish(s["page"], last)
    f.save()
    print(json.dumps([s.get("page") for s in sources]))


if __name__ == "__main__":
    if sys.argv[1:] == ["prepare"]:
        prepare()
    else:
        render(json.load(sys.stdin))
