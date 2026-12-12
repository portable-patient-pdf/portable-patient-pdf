import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import { collectProtectedEntries } from "../dist/protected-values.js";
import { createTextRedactor } from "../dist/redact-text.js";
import { redactStructuredRecord } from "../dist/redact-record.js";

const jar = process.argv[2];
if (!jar) throw new Error("Usage: node fhir-smoke.mjs <pinned-HL7-validator.jar>");
const java = process.env.PPP_JAVA || "java";
const checksum = createHash("sha256").update(await readFile(jar)).digest("hex");
assert.equal(checksum, "ffbde7e60e6a949a0bc6f73461732f06f47fad96e2df13bd95094c83e5143e37",
    "Expected HL7 validator 7.0.10.");
const original = fileURLToPath(new URL("./fixtures/minimal-ips.fhir.json", import.meta.url));
const work = await mkdtemp(join(tmpdir(), "ppp-fhir-smoke-"));
async function validate(file, extra) {
    const output = join(work, "outcome.json");
    const run = spawnSync(java, ["-jar", resolve(jar), file,
        "-version", "4.0.1", "-tx", "n/a", ...extra, "-output", output],
    { encoding: "utf8", maxBuffer: 4 * 1024 * 1024 });
    if (run.error) throw run.error;
    const outcome = JSON.parse(await readFile(output, "utf8"));
    const errors = outcome.issue.filter(issue => ["error", "fatal"].includes(issue.severity));
    assert.deepEqual(errors.map(issue => issue.details?.text), []);
    assert.equal(run.status, 0, run.stderr);
    await rm(output);
}
try {
    await validate(original, ["-ig", "hl7.fhir.uv.ips#2.0.1", "-profile",
        "http://hl7.org/fhir/uv/ips/StructureDefinition/Bundle-uv-ips|2.0.1"]);
    const bundle = JSON.parse(await readFile(original, "utf8"));
    const known = collectProtectedEntries(bundle);
    const aliases = known.map((value, index) => ({ ...value, alias: `Stand-in ${index + 1}` }));
    for (const style of ["blocked", "labeled", "aliased"]) {
        const input = style === "aliased" ? aliases : known;
        const result = redactStructuredRecord(bundle, createTextRedactor(style, input), style, "2026-12-11T12:00:00Z");
        const path = join(work, `${style}.fhir.json`);
        await writeFile(path, JSON.stringify(result.bundle));
        await validate(path, []);
    }
    console.log("PASS — original fixture conforms to IPS; three transformed fixtures pass FHIR R4 validation");
} finally {
    await rm(work, { recursive: true, force: true });
}
