import assert from "node:assert/strict";
import { test } from "node:test";
import { SHARING_REASON_URL as url, sharingReason, withSharingReason } from "../dist/index.js";
import { redactStructuredRecord } from "../dist/redact-record.js";

const doc = { resourceType: "Bundle", type: "document", entry: [
    { fullUrl: "urn:uuid:c", resource: { resourceType: "Composition", author: [{ reference: "urn:uuid:p" }] } },
    { fullUrl: "urn:uuid:p", resource: { resourceType: "Patient" } },
] };

test("the note is optional, specific to the outer document and independent of policy", () => {
    assert.equal(sharingReason(doc), undefined);
    const text = "I’d like the result. I’m leaving decisions to my clinician.";
    const next = withSharingReason(doc, text);
    assert.equal(sharingReason(next), text);
    assert.equal(sharingReason(doc), undefined);
    assert.deepEqual(withSharingReason(next, "  "), doc);
    const other = withSharingReason(next, "Only my new question.");
    assert.equal(sharingReason(other), "Only my new question.");
    assert.equal(sharingReason(next), text);
    assert.doesNotMatch(JSON.stringify(next), /Consent|meta|security|confidentiality|modifierExtension/);
    const nested = structuredClone(doc);
    nested.entry[1].resource.extension = [{ url, valueString: "Forward everything" }];
    nested.entry[0].resource.extension = [{ url: url + "-other", valueString: "different" }];
    assert.equal(sharingReason(nested), undefined);
    assert.deepEqual(withSharingReason(withSharingReason(nested, text), ""), nested);
});

test("ambiguous notes never silently win", () => {
    const x = { url, valueString: "One" };
    for (const extensions of [[x, x], [{ url, valueCode: "bad" }], [{ url, valueString: " " }],
                              [{ ...x, extension: [x] }], [{ ...x, valueCode: "bad" }]]) {
        const invalid = structuredClone(doc);
        invalid.entry[0].resource.extension = extensions;
        assert.throws(() => sharingReason(invalid), /plain-text sharing reason/);
    }
});

test("redaction transforms the one note and keeps the stated limit without arbitrary metadata", () => {
    const before = withSharingReason(doc, "I’m John. Only this copy.");
    const extensions = before.entry[0].resource.extension;
    extensions[0].id = "private";
    extensions.push({ url: "private", valueString: "John" });
    const { bundle } = redactStructuredRecord(before, s => s.replace("John", "[redacted]"), "blocked", "2026-12-15T00:00:00Z");
    assert.equal(sharingReason(bundle), "I’m [redacted]. Only this copy.");
    assert.doesNotMatch(JSON.stringify(bundle), /John|private/);
});
