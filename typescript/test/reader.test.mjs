import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { readPPP as readUntrusted } from "portable-patient-pdf";

const readPPP = (bytes, options) => readUntrusted(bytes, { ...options, trustedPDFJS: true });
const fixture = name => readFile(new URL(`./fixtures/${name}.pdf`, import.meta.url));

test("reads a structured PPP file and preserves the caller's bytes", async () => {
    const input = await fixture("original");
    const expected = Buffer.from(input);
    const result = await readPPP(input);
    assert.deepEqual(input, expected);
    assert.equal(result.major, 1);
    assert.equal(result.bundle.resourceType, "Bundle");
    assert.equal(result.dataDigest, "match");
    assert.equal(result.redacted, false);
    assert.equal(result.redactionDigest, "not-applicable");
});

test("reports a changed attachment and a redacted share", async () => {
    assert.equal((await readPPP(await fixture("mismatch"))).dataDigest, "mismatch");
    const redacted = await readPPP(await fixture("redacted"));
    assert.equal(redacted.redacted, true);
    assert.equal(redacted.redactionDigest, "match");
});

test("declines newer and conflicting majors", async () => {
    await assert.rejects(readPPP(await fixture("newer")), /Unsupported PPP format major/);
    await assert.rejects(readPPP(await fixture("version-conflict")), /majors disagree/);
});

test("enforces file, attachment, JSON byte and depth limits", async () => {
    const input = await fixture("original");
    await assert.rejects(readPPP(input, { limits: { pdfBytes: 1 } }), /file size limit/);
    await assert.rejects(readPPP(input, { limits: { attachmentCount: 1 } }), /attachment count/);
    await assert.rejects(readPPP(input, { limits: { jsonBytes: 20 } }), /JSON attachment is too large/);
    await assert.rejects(readPPP(input, { limits: { jsonDepth: 1 } }), /nesting limit/);
});

test("requires the bounded backend unless the input is explicitly trusted", async () => {
    await assert.rejects(readUntrusted(await fixture("original")), /bounded qpdf reader/);
});

test("rejects equivalent escaped duplicate keys", async () => {
    await assert.rejects(readPPP(await fixture("duplicate-key")), /duplicate key/);
});
