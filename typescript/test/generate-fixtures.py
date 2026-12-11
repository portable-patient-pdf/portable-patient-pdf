"""Regenerate the synthetic reader fixtures with pikepdf."""
from hashlib import sha256
import json
from pathlib import Path

import pikepdf

TARGET = Path(__file__).parent / "fixtures"
NS = "urn:ppp:pdfa:PatientDocument#"
DATA = b'{"resourceType":"Bundle","type":"document","entry":[]}'

for name, major, xmp_major, digest, style in [
    ("original", 1, 1, sha256(DATA).hexdigest(), "original"),
    ("mismatch", 1, 1, "0" * 64, "original"),
    ("newer", 2, 2, sha256(DATA).hexdigest(), "original"),
    ("version-conflict", 1, 2, sha256(DATA).hexdigest(), "original"),
    ("redacted", 1, 1, sha256(DATA).hexdigest(), "blocked"),
]:
    with pikepdf.new() as pdf:
        pdf.add_blank_page()
        manifest = {"schemaVersion": major, "data": {"sha256": digest}, "redaction": {"style": style}}
        if style == "blocked":
            raw = b'{"version":"1","style":"blocked"}'
            manifest["redaction"]["sha256"] = sha256(raw).hexdigest()
            pdf.attachments["ppp-redaction.json"] = raw
        pdf.attachments["ppp-manifest.json"] = json.dumps(manifest).encode()
        pdf.attachments["ppp-data.fhir.json"] = DATA
        xmp = ('<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" '
               f'xmlns:ppp="{NS}"><rdf:Description ppp:DocumentType="PATIENT-DOCUMENT" '
               f'ppp:SchemaVersion="{xmp_major}"/></rdf:RDF>')
        pdf.Root.Metadata = pdf.make_stream(xmp.encode())
        pdf.Root.Metadata.Type = pikepdf.Name.Metadata
        pdf.Root.Metadata.Subtype = pikepdf.Name.XML
        pdf.save(TARGET / f"{name}.pdf", fix_metadata_version=False,
                 object_stream_mode=pikepdf.ObjectStreamMode.generate)

with pikepdf.open(TARGET / "original.pdf") as pdf:
    pdf.attachments["ppp-data.fhir.json"] = b'{"resourceType":"Bundle","text":"' + b"x" * 65536 + b'"}'
    pdf.save(TARGET / "oversized.pdf", compress_streams=True)

with pikepdf.open(TARGET / "original.pdf") as pdf:
    pdf.attachments["ppp-manifest.json"] = br'{"schemaVersion":1,"schema\u0056ersion":2}'
    pdf.save(TARGET / "duplicate-key.pdf")
