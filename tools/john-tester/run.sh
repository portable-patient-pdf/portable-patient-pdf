#!/usr/bin/env bash
# Check committed examples by default. Build only from the fixed synthetic inputs.
set -euo pipefail
mode=${1:-check}
case "$mode" in check|build) ;; *) echo "Usage: $0 [check|build]" >&2; exit 2 ;; esac
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
dest="$root/examples/john-tester"
export PYTHON="${PYTHON:-python3}" PYTHONPATH="$root/python/src" LC_ALL=C
unset PYTHONOPTIMIZE
tmp=$(mktemp -d "${TMPDIR:-/tmp}/ppp-john.XXXXXXXX")
trap 'rm -rf -- "$tmp"' EXIT
cp "$here"/{records.py,pages.py,writer.mjs,verify.py,j24_agent.py} "$tmp/"
cd "$tmp"
mkdir data
directory="$dest"
batch=()
if [[ $mode == build ]]; then
    : "${FHIR_VALIDATOR_JAR:?Set FHIR_VALIDATOR_JAR to the local HL7 validator_cli.jar}"
    mkdir raw out
    directory="$PWD/out"
    "$PYTHON" pages.py prepare
else
    "$PYTHON" -c 'import json, records; print(json.dumps(list(records.cases())))' >plans.json
fi
node writer.mjs "$root" "$mode" "$directory"
if [[ $mode == build ]]; then
    (cd out && shasum -a 256 J*.pdf > SHA256SUMS)
    "$PYTHON" verify.py "$root" "$directory" raw
    batch=(raw/*.pdf)
else
    "$PYTHON" verify.py "$root" "$directory"
fi

batch+=("$directory"/J*.pdf)
verapdf --format text --flavour 3b "${batch[@]}" >vera.log || { cat vera.log; exit 1; }
if [[ $(grep -c '^PASS ' vera.log) -ne ${#batch[@]} ]]; then
    cat vera.log
    exit 1
fi
echo "PDF/A-3b passed on ${#batch[@]} PDFs."
if [[ -n ${FHIR_VALIDATOR_JAR:-} ]]; then
    "${JAVA:-java}" -jar "$FHIR_VALIDATOR_JAR" data/*.json -version 4.0.1 -tx n/a \
        -ig hl7.fhir.uv.ips#2.0.1 -ig "$root/fhir/Questionnaire-health-story.json" \
        -ig "$root/fhir/CodeSystem-section.json" -ig "$root/fhir/StructureDefinition-sharing-reason.json" \
        -profile 'http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips|2.0.1' -output outcomes.json
    "$PYTHON" - <<'PY'
from collections import Counter
import json
from pathlib import Path
entries = json.loads(Path("outcomes.json").read_text())["entry"]
assert len(entries) == 36 and all(e["resource"]["resourceType"] == "OperationOutcome" for e in entries)
issues = [i for e in entries for i in e["resource"]["issue"]]
print("FHIR results with terminology disabled", Counter(i["severity"] for i in issues))
errors = [i for i in issues if i["severity"] in ("error", "fatal")]
if errors:
    raise SystemExit(json.dumps(errors, indent=2))
PY
else
    echo "Skipped HL7 validation. Set FHIR_VALIDATOR_JAR to include it."
fi
if [[ $mode == build ]]; then
    mkdir -p "$dest"
    cp out/J*.pdf out/SHA256SUMS "$dest/"
fi
