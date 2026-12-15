"""Synthetic PPP fixtures for the public reader's contract."""

from hashlib import sha256
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

import pikepdf

from portable_patient_pdf import DATA, MANIFEST, NAMESPACE, RDF, REDACTION, Limits, PPPError, read


class SharingReasonTests(unittest.TestCase):
    def test_only_the_outer_composition_speaks_for_the_copy(self):
        from portable_patient_pdf import SHARING_REASON_URL, sharing_reason
        note = {"url": SHARING_REASON_URL, "valueString": "Use this copy only."}
        outer = {"resourceType": "Composition"}
        bundle = {"resourceType": "Bundle", "type": "document", "entry": [
            {"resource": outer}, {"resource": {"resourceType": "Patient", "extension": [note]}}]}
        self.assertIsNone(sharing_reason(bundle))
        outer["extension"] = [note]
        self.assertEqual(sharing_reason(bundle), "Use this copy only.")
        for bad in ([note, note], [{**note, "valueString": " "}], [{**note, "valueInteger": 5}], None):
            outer["extension"] = bad
            with self.assertRaises(PPPError):
                sharing_reason(bundle)


class ReaderTests(unittest.TestCase):
    def setUp(self) -> None:
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.path = Path(directory.name) / "sample.pdf"

    def fixture(self, *, major: int = 1, xmp_major: int | None = 1,
                data: bytes = b'{"resourceType":"Bundle","type":"document"}',
                digest: str | None = None, style: str = "original",
                redaction: bytes | None = None, include_manifest: bool = True,
                encrypted: bool = False) -> None:
        with pikepdf.new() as pdf:
            pdf.add_blank_page()
            if include_manifest:
                redaction_metadata = {"style": style}
                if redaction is not None:
                    redaction_metadata["sha256"] = sha256(redaction).hexdigest()
                manifest = {
                    "schemaVersion": major,
                    "data": {"sha256": digest if digest is not None else sha256(data).hexdigest()},
                    "redaction": redaction_metadata,
                }
                pdf.attachments[MANIFEST] = json.dumps(manifest).encode()
            pdf.attachments[DATA] = data
            if redaction is not None:
                pdf.attachments[REDACTION] = redaction
            if xmp_major is not None:
                xmp = (f'<rdf:RDF xmlns:rdf="{RDF}" xmlns:ppp="{NAMESPACE}">'
                       '<rdf:Description ppp:DocumentType="PATIENT-DOCUMENT" '
                       f'ppp:SchemaVersion="{xmp_major}"/></rdf:RDF>')
                pdf.Root.Metadata = pdf.make_stream(xmp.encode())
                pdf.Root.Metadata.Type = pikepdf.Name.Metadata
                pdf.Root.Metadata.Subtype = pikepdf.Name.XML
            encryption = pikepdf.Encryption(owner="fixture-owner", user="") if encrypted else False
            pdf.save(self.path, fix_metadata_version=False, encryption=encryption,
                     object_stream_mode=pikepdf.ObjectStreamMode.generate)

    def test_original(self) -> None:
        self.fixture()
        result = read(self.path)
        self.assertEqual(result.bundle["resourceType"], "Bundle")
        self.assertEqual(result.report.major, 1)
        self.assertFalse(result.report.redacted)
        self.assertEqual(result.report.data_digest, "match")
        self.assertEqual(result.report.redaction_digest, "not-applicable")

    def test_manifest_detection_without_xmp(self) -> None:
        self.fixture(xmp_major=None)
        self.assertEqual(read(self.path).report.major, 1)

    def test_xmp_detection_without_manifest(self) -> None:
        self.fixture(include_manifest=False)
        with self.assertRaisesRegex(PPPError, "Missing PPP manifest"):
            read(self.path)

    def test_file_with_empty_user_password(self) -> None:
        self.fixture(encrypted=True)
        self.assertEqual(read(self.path).report.data_digest, "match")

    def test_cli_extraction_and_verification(self) -> None:
        self.fixture()
        command = [sys.executable, "-m", "portable_patient_pdf"]
        extract = subprocess.run([*command, "extract", str(self.path)], capture_output=True, check=True)
        self.assertEqual(extract.stdout, read(self.path).data_bytes)

        self.fixture(digest="0" * 64)
        verify = subprocess.run([*command, "verify", str(self.path)], capture_output=True)
        self.assertEqual(verify.returncode, 1)
        self.assertEqual(json.loads(verify.stdout)["data_digest"], "mismatch")

    def test_digest_mismatch(self) -> None:
        self.fixture(digest="0" * 64)
        self.assertEqual(read(self.path).report.data_digest, "mismatch")

    def test_version_disagreement(self) -> None:
        self.fixture(xmp_major=2)
        with self.assertRaisesRegex(PPPError, "majors disagree"):
            read(self.path)

    def test_newer_major(self) -> None:
        self.fixture(major=2, xmp_major=2)
        with self.assertRaisesRegex(PPPError, "Unsupported PPP format major: 2"):
            read(self.path)

    def test_unknown_style_is_redacted(self) -> None:
        self.fixture(style="future")
        report = read(self.path).report
        self.assertTrue(report.redacted)
        self.assertEqual(report.redaction_digest, "missing")

    def test_redaction_digest(self) -> None:
        self.fixture(style="blocked", redaction=b'{"version":"1"}')
        report = read(self.path).report
        self.assertTrue(report.redacted)
        self.assertEqual(report.redaction_digest, "match")

    def test_decoded_attachment_limit(self) -> None:
        self.fixture(data=b'{"resourceType":"Bundle","text":"' + b"x" * 30000 + b'"}')
        with self.assertRaisesRegex(PPPError, "decoded limit"):
            read(self.path, limits=Limits(json_bytes=512))

    def test_json_depth(self) -> None:
        self.fixture(data=b'{"resourceType":"Bundle","nested":' + b"[" * 10 + b"0" + b"]" * 10 + b"}")
        with self.assertRaisesRegex(PPPError, "nesting limit"):
            read(self.path, limits=Limits(json_depth=8))

    def test_duplicate_keys(self) -> None:
        self.fixture(data=b'{"resourceType":"Bundle","resourceType":"Bundle"}')
        with self.assertRaisesRegex(PPPError, "duplicate key"):
            read(self.path)

    def test_attachment_count_limit(self) -> None:
        self.fixture()
        with self.assertRaisesRegex(PPPError, "attachment count"):
            read(self.path, limits=Limits(attachment_count=1))

    def test_pdf_size_limit(self) -> None:
        self.fixture()
        with self.assertRaisesRegex(PPPError, "file size"):
            read(self.path, limits=Limits(pdf_bytes=128))


if __name__ == "__main__":
    unittest.main()
