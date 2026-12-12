/** Run after building the WASM backend, with a prepared test PDF and an sRGB ICC profile. */
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { readPPP } from "portable-patient-pdf";
import { assemblePreparedPDF } from "../dist/assemble.js";
import { buildXMP } from "../dist/xmp.js";

const [factory, pageFile, profileFile, output] = process.argv.slice(2);
if (!output) {
    throw new Error("Usage: node assembly-smoke.mjs <qpdf.mjs> <prepared-fixture.pdf> <sRGB.icc> <output.pdf>");
}
const { default: createModule } = await import(pathToFileURL(resolve(factory)));
const pages = new Uint8Array(await readFile(pageFile));
const iccProfile = new Uint8Array(await readFile(profileFile));
const metadata = { title: "Synthetic health summary", creator: "PPP Test", producer: "PPP Test",
    generatedAt: "2026-12-11T12:00:00Z", level: "B", includesRedaction: false };
const encode = value => new TextEncoder().encode(JSON.stringify(value));
const bytes = encode({ resourceType: "Bundle", type: "document", entry: [] });
const sha256 = Buffer.from(await crypto.subtle.digest("SHA-256", bytes)).toString("hex");
const input = { pages, iccProfile, ...metadata, pdfDate: "D:20261211120000Z", xmp: buildXMP(metadata), attachments: [
    { name: "ppp-data.fhir.json", contentType: "application/fhir+json", relationship: "Data",
        description: "Health record as an HL7 FHIR R4 document", bytes },
    { name: "ppp-manifest.json", contentType: "application/json", relationship: "Supplement",
        description: "What this PDF contains and where each value came from",
        bytes: encode({ schemaVersion: 1, data: { sha256 }, redaction: { style: "original" } }) },
] };
const module = await createModule();
const pdf = await assemblePreparedPDF(module, input);
assert.deepEqual(await assemblePreparedPDF(module, input), pdf);
assert.equal(new TextDecoder().decode(pdf.slice(0, 8)), "%PDF-1.7");
const record = await readPPP(pdf, { trustedPDFJS: true });
assert.equal(record.dataDigest, "match");
assert.deepEqual(record.dataBytes, bytes);
await writeFile(output, pdf, { flag: "wx" });
console.log("PASS — qpdf assembly is deterministic and the reader recovers exact attachment bytes");
