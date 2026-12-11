import assert from "node:assert/strict";
import { test } from "node:test";
import { SaxesParser } from "saxes";
import { buildXMP } from "../dist/xmp.js";

const metadata = {
    title: "Health summary <Test> & examples",
    generatedAt: "2026-12-11T12:00:00Z",
    creator: "Synthetic fixtures",
    producer: "PPP tests",
    level: "B",
    includesRedaction: false,
};

test("declares the stable PPP namespace, version, archival level, and attachment names", () => {
    const text = new TextDecoder().decode(buildXMP(metadata));
    new SaxesParser({ xmlns: true }).write(text).close();
    assert.match(text, /xmlns:ppp="urn:ppp:pdfa:PatientDocument#"/);
    assert.match(text, /<ppp:SchemaVersion>1<\/ppp:SchemaVersion>/);
    assert.match(text, /<pdfaid:conformance>B<\/pdfaid:conformance>/);
    assert.match(text, /Health summary &lt;Test&gt; &amp; examples/);
    assert.doesNotMatch(text, /<ppp:RedactionFileName>/);
    assert.match(new TextDecoder().decode(buildXMP({ ...metadata, includesRedaction: true })),
        /<ppp:RedactionFileName>ppp-redaction\.json<\/ppp:RedactionFileName>/);
});
