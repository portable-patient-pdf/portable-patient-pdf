/** Check an emitted PPP through the installed reader and independent PDF tools. */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { readPPP } from "portable-patient-pdf";
import createQPDF from "portable-patient-pdf/qpdf";

const [filename] = process.argv.slice(2);
if (!filename) throw new Error("Usage: node check-artifact.mjs <share.pdf>");
const file = resolve(filename);
const bytes = await readFile(file);
const record = await readPPP(bytes, { qpdf: await createQPDF() });
assert.equal(record.dataDigest, "match");
assert.equal(record.redactionDigest, record.redacted ? "match" : "not-applicable");
execFileSync("qpdf", ["--check", file]);
if (process.env.PPP_STRUCTURAL_SMOKE_ONLY !== "1") {
    const result = execFileSync("verapdf", ["--format", "text", "--flavour", "3b", file], { encoding: "utf8" });
    assert.match(result, /^PASS\b/m);
}
console.log("PASS — emitted share reads through the packaged PPP reader and passes independent PDF checks");
