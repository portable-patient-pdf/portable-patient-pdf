"""Read PPP 1 manifests and clinical data without executing PDF content."""

from dataclasses import dataclass
import hashlib
from io import BytesIO
import json
from pathlib import Path
import re
from xml.etree import ElementTree
import zlib

import pikepdf

MANIFEST = "ppp-manifest.json"
DATA = "ppp-data.fhir.json"
REDACTION = "ppp-redaction.json"
NAMESPACE = "urn:ppp:pdfa:PatientDocument#"
RDF = "http://www.w3.org/1999/02/22-rdf-syntax-ns#"
SECURITY_SYSTEM = "http://terminology.hl7.org/CodeSystem/v3-ObservationValue"


class PPPError(ValueError):
    """The file could not be read within this reader's supported profile."""


@dataclass(frozen=True)
class Limits:
    pdf_bytes: int = 64 * 1024 * 1024
    attachment_count: int = 128
    json_bytes: int = 8 * 1024 * 1024
    metadata_bytes: int = 256 * 1024
    json_depth: int = 64

    def __post_init__(self) -> None:
        if min(self.pdf_bytes, self.attachment_count, self.json_bytes,
               self.metadata_bytes, self.json_depth) < 1:
            raise ValueError("Reader limits must be positive.")


@dataclass(frozen=True)
class Report:
    major: int
    attachment_count: int
    redacted: bool
    data_digest: str
    redaction_digest: str


@dataclass(frozen=True)
class PatientPDF:
    report: Report
    manifest: dict
    bundle: dict
    redaction: dict | None
    data_bytes: bytes


def _stream_bytes(stream: pikepdf.Stream, limit: int, encoded_limit: int) -> bytes:
    # Limit output before materializing it. QPDF's decoded-stream API
    # returns the whole inflated stream, so use bounded Flate here.
    filters = stream.get("/Filter")
    if isinstance(filters, pikepdf.Array):
        filters = filters[0] if len(filters) == 1 else filters
    if filters not in (None, pikepdf.Name.FlateDecode) or stream.get("/DecodeParms") is not None:
        raise PPPError("Unsupported PDF stream encoding.")
    declared_length = stream.get("/Length")
    if not isinstance(declared_length, int) or not 0 <= declared_length <= encoded_limit:
        raise PPPError("PDF stream exceeds its encoded limit.")
    raw = stream.read_raw_bytes()
    if len(raw) > encoded_limit:
        raise PPPError("PDF stream exceeds its encoded limit.")
    if filters is None:
        if len(raw) > limit:
            raise PPPError("PDF stream exceeds its decoded limit.")
        return raw

    inflater = zlib.decompressobj()
    try:
        decoded = inflater.decompress(raw, limit + 1)
    except zlib.error as exc:
        raise PPPError("Invalid Flate stream.") from exc
    if len(decoded) > limit:
        raise PPPError("PDF stream exceeds its decoded limit.")
    if not inflater.eof or inflater.unused_data:
        raise PPPError("Incomplete or ambiguous Flate stream.")
    return decoded


def _json_object(raw: bytes, max_depth: int) -> dict:
    depth = 0
    quoted = False
    escaped = False
    for value in raw:
        if quoted:
            if escaped:
                escaped = False
            elif value == 92:
                escaped = True
            elif value == 34:
                quoted = False
        elif value == 34:
            quoted = True
        elif value in (91, 123):
            depth += 1
            if depth > max_depth:
                raise PPPError("JSON exceeds the nesting limit.")
        elif value in (93, 125):
            depth -= 1
            if depth < 0:
                raise PPPError("Invalid JSON nesting.")

    def unique_pairs(pairs: list[tuple[str, object]]) -> dict:
        result = dict(pairs)
        if len(result) != len(pairs):
            raise PPPError("JSON contains a duplicate key.")
        return result

    def reject_nonfinite(_: str) -> None:
        raise PPPError("JSON contains a non-finite number.")

    try:
        value = json.loads(raw.decode("utf-8"), object_pairs_hook=unique_pairs,
                           parse_constant=reject_nonfinite)
    except (UnicodeError, ValueError, RecursionError) as exc:
        if isinstance(exc, PPPError):
            raise
        raise PPPError("Invalid JSON attachment.") from exc
    if not isinstance(value, dict):
        raise PPPError("Expected an object in the JSON attachment.")
    return value


def _xmp_version(pdf: pikepdf.Pdf, limits: Limits) -> tuple[bool, str | None]:
    stream = pdf.Root.get("/Metadata")
    if stream is None:
        return False, None
    raw = _stream_bytes(stream, limits.metadata_bytes, limits.pdf_bytes)
    try:
        text = raw.decode("utf-8-sig")
        if re.search(r"<!\s*(?:DOCTYPE|ENTITY)", text, re.IGNORECASE):
            raise PPPError("XMP declarations are not supported.")
        root = ElementTree.fromstring(text)
    except (UnicodeError, ElementTree.ParseError) as exc:
        raise PPPError("Invalid XMP metadata.") from exc

    properties: dict[str, set[str]] = {"DocumentType": set(), "SchemaVersion": set()}
    for name, values in properties.items():
        qualified = f"{{{NAMESPACE}}}{name}"
        values.update((element.text or "").strip() for element in root.iter(qualified))
        values.update(description.attrib[qualified].strip()
                      for description in root.iter(f"{{{RDF}}}Description")
                      if qualified in description.attrib)
        if len(values) > 1:
            raise PPPError("Conflicting PPP XMP properties.")

    is_ppp = properties["DocumentType"] == {"PATIENT-DOCUMENT"}
    return is_ppp, next(iter(properties["SchemaVersion"]), None)


def _attachment(pdf: pikepdf.Pdf, filename: str, limits: Limits) -> bytes:
    if filename not in pdf.attachments:
        raise PPPError(f"Required attachment missing: {filename}.")
    spec = pdf.attachments[filename].obj
    files = spec.get("/EF", {})
    stream = files.get("/UF")
    if stream is None:
        stream = files.get("/F")
    if not isinstance(stream, pikepdf.Stream):
        raise PPPError(f"Missing embedded stream: {filename}.")
    return _stream_bytes(stream, limits.json_bytes, limits.pdf_bytes)


def _digest(metadata: object, raw: bytes) -> str:
    if not isinstance(metadata, dict) or "sha256" not in metadata:
        return "unchecked"
    expected = metadata["sha256"]
    if not isinstance(expected, str) or not re.fullmatch(r"[0-9a-f]{64}", expected):
        return "malformed"
    return "match" if hashlib.sha256(raw).hexdigest() == expected else "mismatch"


def _bundle_is_redacted(bundle: dict) -> bool:
    meta = bundle.get("meta")
    codes = meta.get("security") if isinstance(meta, dict) else None
    return isinstance(codes, list) and any(
        isinstance(code, dict) and code.get("system") == SECURITY_SYSTEM
        and code.get("code") in ("REDACTED", "PSEUDED") for code in codes
    )


def read(path: str | Path, *, limits: Limits = Limits()) -> PatientPDF:
    """Read PPP 1 data, with independent digest results for its JSON attachments."""
    with Path(path).open("rb") as source:
        contents = source.read(limits.pdf_bytes + 1)
    if len(contents) > limits.pdf_bytes:
        raise PPPError("PDF exceeds the file size limit.")

    try:
        with pikepdf.open(BytesIO(contents), attempt_recovery=False) as pdf:
            count = len(pdf.attachments)
            if count > limits.attachment_count:
                raise PPPError("PDF exceeds the attachment count limit.")
            marked, xmp_major = _xmp_version(pdf, limits)
            if MANIFEST not in pdf.attachments:
                raise PPPError("Missing PPP manifest." if marked else "No PPP marker found.")
            manifest = _json_object(_attachment(pdf, MANIFEST, limits), limits.json_depth)
            major = manifest.get("schemaVersion")
            if type(major) is not int or major < 1:
                raise PPPError("Invalid PPP format major.")
            if xmp_major is not None and xmp_major != str(major):
                raise PPPError("PPP manifest and XMP majors disagree.")
            if major != 1:
                raise PPPError(f"Unsupported PPP format major: {major}.")

            data = _attachment(pdf, DATA, limits)
            bundle = _json_object(data, limits.json_depth)
            if bundle.get("resourceType") != "Bundle":
                raise PPPError("The data attachment is not a FHIR Bundle.")
            redaction_info = manifest.get("redaction")
            style = redaction_info.get("style") if isinstance(redaction_info, dict) else None
            has_redaction = REDACTION in pdf.attachments
            redacted = style != "original" or _bundle_is_redacted(bundle) or has_redaction
            raw_redaction = _attachment(pdf, REDACTION, limits) if has_redaction else None
            redaction = _json_object(raw_redaction, limits.json_depth) if raw_redaction is not None else None
            redaction_digest = (
                _digest(redaction_info, raw_redaction) if raw_redaction is not None
                else "missing" if redacted else "not-applicable"
            )
            report = Report(major, count, redacted, _digest(manifest.get("data"), data), redaction_digest)
            return PatientPDF(report, manifest, bundle, redaction, data)
    except pikepdf.PdfError as exc:
        raise PPPError("Could not parse the PDF.") from exc


SHARING_REASON_URL = "https://portable-patient-pdf.github.io/fhir/StructureDefinition/sharing-reason"


def sharing_reason(bundle: dict) -> str | None:
    """Return the outer sender's untrusted note for this copy, if present."""
    entries = bundle.get("entry")
    if (bundle.get("resourceType") != "Bundle" or bundle.get("type") != "document"
            or not isinstance(entries, list) or not entries or not isinstance(entries[0], dict)):
        raise PPPError("Expected a document Bundle.")
    doc = entries[0].get("resource")
    if not isinstance(doc, dict) or doc.get("resourceType") != "Composition":
        raise PPPError("Expected a leading Composition.")
    extensions = doc.get("extension", [])
    if not isinstance(extensions, list):
        raise PPPError("Invalid Composition extensions.")
    reasons = [e for e in extensions if isinstance(e, dict) and e.get("url") == SHARING_REASON_URL]
    if not reasons:
        return None
    first = reasons[0]
    text = first.get("valueString")
    if (len(reasons) != 1 or not isinstance(text, str) or not text.strip()
            or any(k == "extension" or (k.startswith("value") and k != "valueString") for k in first)):
        raise PPPError("Expected one plain-text sharing reason for this copy.")
    return text


__all__ = ["Limits", "PPPError", "PatientPDF", "Report", "read", "sharing_reason", "SHARING_REASON_URL"]
