"""Local command-line interface for the PPP reader."""

import argparse
from dataclasses import asdict
import json
import sys

from . import PPPError, read


def main() -> int:
    parser = argparse.ArgumentParser(prog="ppp", description=__doc__)
    parser.add_argument("command", choices=("inspect", "extract", "verify"))
    parser.add_argument("pdf")
    args = parser.parse_args()
    try:
        result = read(args.pdf)
    except (OSError, PPPError) as error:
        parser.exit(2, f"ppp: {error}\n")
    report = result.report
    digests_match = report.data_digest == "match" and report.redaction_digest in ("match", "not-applicable")
    if args.command == "extract":
        if not digests_match:
            parser.exit(1, "ppp: attachment checksums could not be confirmed\n")
        sys.stdout.buffer.write(result.data_bytes)
    else:
        print(json.dumps(asdict(report), indent=2))
    return int(args.command == "verify" and not digests_match)


if __name__ == "__main__":
    raise SystemExit(main())
