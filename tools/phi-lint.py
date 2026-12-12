#!/usr/bin/env python3
"""Review reachable history for unexpected artifacts and likely private data.

Run from this repository with Python 3, qpdf, and Poppler. Candidate output
contains a category and path, never the matching string. Review candidates
and synthetic fixture provenance separately.
"""
from pathlib import Path
import re
import subprocess
from tempfile import TemporaryDirectory


def command(*args):
    return subprocess.check_output(args)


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
    path = str(Path(temporary) / "review.pdf")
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
            Path(path).write_bytes(contents)
            surfaces.append(command("pdftotext", path, "-"))
            surfaces.append(command("pdfinfo", path))
            listing = command("qpdf", "--list-attachments", path).decode()
            for attachment in listing.splitlines():
                key, delimiter, _ = attachment.partition(" -> ")
                if delimiter:
                    payload = command("qpdf", f"--show-attachment={key}", path)
                    if b"\0" in payload or not key.endswith(".json"):
                        candidates.add(("unexpected embedded file", name))
                    else:
                        surfaces.append(payload)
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
