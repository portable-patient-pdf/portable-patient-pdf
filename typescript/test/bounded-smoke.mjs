import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { readPPP } from "portable-patient-pdf";

const factory = process.argv[2];
if (!factory) throw new Error("Usage: node bounded-smoke.mjs <qpdf.mjs>");
const { default: make } = await import(pathToFileURL(resolve(factory)));
const qpdf = await make();
const data = await readFile(new URL("./fixtures/original.pdf", import.meta.url));
assert.equal((await readPPP(data, { qpdf })).dataDigest, "match");
const large = await readFile(new URL("./fixtures/oversized.pdf", import.meta.url));
await assert.rejects(readPPP(large, { qpdf, limits: { jsonBytes: 4096 } }),
    error => error.cause?.message === "PDF attachment exceeds its decoded limit.");
assert.equal((await readPPP(data, { qpdf })).major, 1);
console.log("PASS — bounded reader rejects oversized decoded JSON and remains usable");
