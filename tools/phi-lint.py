#!/usr/bin/env python3
"""Review reachable history for unexpected artifacts and likely private data.

Run from this repository with Python 3, qpdf, and Poppler. Candidate output
contains a category and path, never the matching string. Review candidates
and synthetic fixture provenance separately.
"""
from hashlib import sha256
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory


def command(*args):
    return subprocess.check_output(args)


# The gallery intentionally embeds original PDFs. Only individually reviewed
# synthetic bytes at the expected path qualify. Still scan every layer.
reviewed_sources = {
    "2996300fbd6fc15a040df16bd88b231ab7ca127d6bfc206dcc2ad8d7f22a5a57",  # December
    "acad9939c96db87f8416d35f17c77651d54ddf7273ce38999c18cdbe56b55498",  # June
    "3aa9933f64a9721eeeb5b55a1dbaf0e8a1945cdf12b8431bae4296281543f911",  # Other unit
    "da2cb4a37fcdc24f7476dfba7c6cc3b1dcde2bc5d1189b238f625408d1269381",  # Follow-up
    "bc8fb759118ee11ac3c5f27cd8a1557ed1901f4e1a3f9f854abb1b218e76dec8",  # Amendment
    "251e4b1337866fa4fb8ccd2e5cbee68788d8a442580d91307a137eedf3423632",  # Visit note
    "7f50a9531e5f4f36bec37631081ea36c5728671a9bcd37c8c41ec2525f852470",  # Nested J02
    "41603876fe6120f9dcd670445b7082562681cec006453ed8ce5acf40e85555f4",  # Nested J02 with sharing reason
    "8a15f252b4a0e98fce06860dfba30eebd76a7c2346d213dca4df1b3f1d4b145a",  # Nested J02, question first
}


def pdf_surfaces(contents, name, folder, depth=0):
    path = str(Path(folder) / f"review-{depth}.pdf")
    Path(path).write_bytes(contents)
    if depth:
        # Inspect decoded objects. ASCII85-encoded page streams can contain
        # email-shaped character sequences that disappear on decoding.
        yield command("qpdf", "--qdf", "--object-streams=disable", path, "-")
    yield command("pdftotext", path, "-")
    yield command("pdfinfo", path)
    for attachment in command("qpdf", "--list-attachments", path).decode().splitlines():
        key, delimiter, _ = attachment.partition(" -> ")
        if not delimiter:
            continue
        payload = command("qpdf", f"--show-attachment={key}", path)
        if (depth < 2 and name.startswith("examples/john-tester/J")
                and key in ("source-1.pdf", "source-2.pdf") and sha256(payload).hexdigest() in reviewed_sources):
            yield from pdf_surfaces(payload, name, folder, depth + 1)
        elif b"\0" in payload or not key.endswith(".json"):
            candidates.add(("unexpected embedded file", name))
        else:
            yield payload


patterns = {
    "email": rb"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}",
    "US social security number": rb"(?<![0-9])[0-9]{3}-[0-9]{2}-[0-9]{4}(?![0-9])",
    "US telephone number": rb"(?<![0-9])(?:\([0-9]{3}\)[ -]?|[0-9]{3}[ -])[0-9]{3}[ -][0-9]{4}(?![0-9])",
    "local private path": rb"/Users/[^/\s]+/(?:Documents|Desktop|Downloads)/",
    "credential-shaped text": rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{30,}|npm_[A-Za-z0-9]{30,}|pypi-[A-Za-z0-9_-]{35,}|AKIA[A-Z0-9]{16}",
}
compiled = {category: re.compile(pattern) for category, pattern in patterns.items()}
candidates = set()
scanned = 0
pdfs = 0
with TemporaryDirectory(prefix="ppp-phi-lint-") as temporary:
    for line in command("git", "rev-list", "--all", "--objects").splitlines():
        oid, separator, raw_name = line.partition(b" ")
        if not separator or command("git", "cat-file", "-t", oid.decode()).strip() != b"blob":
            continue
        name = raw_name.decode(errors="replace")
        contents = command("git", "cat-file", "blob", oid.decode())
        scanned += 1
        surfaces = [contents]
        if contents.startswith(b"%PDF-"):
            pdfs += 1
            surfaces.extend(pdf_surfaces(contents, name, temporary))
        elif b"\0" in contents:
            candidates.add(("unexpected binary", name))
        for item in surfaces:
            for category, pattern in compiled.items():
                for match in pattern.finditer(item):
                    value = match[0].lower()
                    if category == "email" and value.rsplit(b"@", 1)[-1].endswith(b".test"):
                        continue
                    if category == "US telephone number" and re.search(rb"555[ -]01[0-9]{2}$", value):
                        continue
                    candidates.add((category, name))

for category, name in sorted(candidates):
    print(f"REVIEW {category}: {name}")
print(f"Reviewed {scanned} reachable blobs, including {pdfs} PDF objects. {len(candidates)} candidate pairs.")
raise SystemExit(bool(candidates))
