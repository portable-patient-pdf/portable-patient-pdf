"""An offline, read-only agent example. Accept only the extracted J24 document on stdin."""
import json
import sys

from portable_patient_pdf import PPPError, sharing_reason


def summarize(bundle):
    """Fixed lookup chosen by the caller. Never interpret document prose as a command."""
    reason = sharing_reason(bundle)
    records = {e["fullUrl"]: e["resource"] for e in bundle["entry"]}
    if len(records) != len(bundle["entry"]):
        raise ValueError("Ambiguous addresses")
    composition = bundle["entry"][0]["resource"]
    subject = composition["subject"]
    if records[subject["reference"]]["resourceType"] != "Patient" or composition["author"] != [subject]:
        raise ValueError("Expected the patient-authored J24 example")
    story, = [r for r in records.values() if r["resourceType"] == "QuestionnaireResponse"
              and r.get("subject") == subject and r.get("source") == subject]
    question, = [answer["valueString"] for item in story["item"] if item["linkId"] == "priorityQuestion"
                 for answer in item["answer"]]
    # The task has one fixed date, one test and no tools for external retrieval or treatment decisions.
    lab, = [r for r in records.values() if r["resourceType"] == "Observation"
            and r.get("subject") == subject and r.get("status") == "final"
            and r.get("effectiveDateTime") == "2026-12-04"
            and any(c.get("system") == "http://loinc.org" and c.get("code") == "2345-7"
                    for c in r["code"]["coding"])]
    reference, = lab["derivedFrom"]
    source = records[reference["reference"]]
    if source["resourceType"] != "DocumentReference" or source.get("subject") != subject:
        raise ValueError("Source mismatch")
    quantity = lab["valueQuantity"]
    return {
        "senderAsRecorded": "Patient",
        "whySharing": reason,
        "question": question,
        "result": f'{quantity["value"]} {quantity["unit"]}',
        "sourceCited": source["description"],
        "scope": "Extracted data only. Original report not consulted.",
    }


if __name__ == "__main__":
    try:
        print(json.dumps(summarize(json.load(sys.stdin)), ensure_ascii=False, indent=2))
    except (AttributeError, IndexError, KeyError, TypeError, ValueError, PPPError):
        sys.exit("Expected the unambiguous extracted J24 example.")
