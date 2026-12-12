/** Run the distributable reader and writer checks from an installed npm tarball. */
import { execFileSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const [qpdf, icc, font, prepared, python, ocrModelDirectory, validator] = process.argv.slice(2);
if (!ocrModelDirectory) {
    throw new Error("Usage: node run-local-conformance.mjs <qpdf.mjs> <sRGB.icc> <font.ttf> <prepared.pdf> <installed-python> <tessdata-directory> [validator.jar]");
}
const script = (name, ...args) => {
    execFileSync(process.execPath, [fileURLToPath(new URL(`./${name}.mjs`, import.meta.url)), ...args], { stdio: "inherit" });
};
const output = await mkdtemp(join(tmpdir(), "ppp-conformance-"));
try {
    for (const test of ["reader.test", "xmp.test", "redaction-text.test", "source-text.test", "browser-smoke"]) script(test);
    script("bounded-smoke", resolve(qpdf));
    script("writer-smoke", resolve(qpdf), resolve(prepared), resolve(icc), join(output, "original.pdf"));
    script("audit-smoke", resolve(qpdf), resolve(icc));
    script("redacted-release-smoke", resolve(qpdf), resolve(icc), resolve(font), resolve(ocrModelDirectory));
    script("browser-writer-smoke", resolve(qpdf), join(dirname(resolve(qpdf)), "qpdf.wasm"), resolve(icc), resolve(font), resolve(ocrModelDirectory));
    if (validator) script("fhir-smoke", resolve(validator));
    script("reader-parity", resolve(python));
    execFileSync(resolve(python), ["-m", "portable_patient_pdf", "verify", join(output, "original.pdf")], { stdio: "inherit" });
} finally {
    await rm(output, { recursive: true, force: true });
}
