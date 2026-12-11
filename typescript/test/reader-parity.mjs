// Pass the Python executable from an independently installed PPP wheel.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { readPPP } from "portable-patient-pdf";

const python = process.argv[2];
if (!python) throw new Error("Usage: node reader-parity.mjs <python-with-portable-patient-pdf>");
for (const name of ["original", "redacted", "mismatch"]) {
    const file = fileURLToPath(new URL(`./fixtures/${name}.pdf`, import.meta.url));
    const ts = await readPPP(await readFile(file), { trustedPDFJS: true });
    const py = JSON.parse(execFileSync(python, ["-m", "portable_patient_pdf", "inspect", file], { encoding: "utf8" }));
    assert.deepEqual(
        [ts.major, ts.redacted, ts.attachmentCount, ts.dataDigest, ts.redactionDigest],
        [py.major, py.redacted, py.attachment_count, py.data_digest, py.redaction_digest],
    );
    if (ts.dataDigest === "match") {
        const extracted = execFileSync(python, ["-m", "portable_patient_pdf", "extract", file]);
        assert.deepEqual(Buffer.from(ts.dataBytes), extracted);
    }
}
console.log("PASS — npm and Python readers agree on original, redacted, and changed fixtures");
