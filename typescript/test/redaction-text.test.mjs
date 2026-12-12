import assert from "node:assert/strict";
import { test } from "node:test";
import { createTextRedactor } from "../dist/redact-text.js";
import { auditDecodedSurfaces } from "../dist/audit-text.js";

const values = [
    { text: "Éva O’Neil", category: "patient_name", alias: "Morgan Hart" },
    { text: "Éva", category: "patient_name", alias: "Morgan" },
    { text: "L", category: "patient_name", alias: "M" },
    { text: "MRN-17290", category: "mrn", alias: "Record 86432" },
];
const original = "EVA O'NEIL saw Éva today. L found MRN-17290; leaves remained.";
test("transforms known names and identifiers without disturbing adjacent words", () => {
    assert.equal(createTextRedactor("blocked", values)(original),
        "[redacted] saw [redacted] today. [redacted] found [redacted]; leaves remained.");
    assert.equal(createTextRedactor("labeled", values)(original),
        "[Patient name] saw [Patient name] today. [Patient name] found [Medical record number]; leaves remained.");
    assert.equal(createTextRedactor("aliased", values)(original),
        "«Morgan Hart» saw «Morgan» today. «M» found «Record 86432»; leaves remained.");
});
test("independent audit identifies affected surfaces", () => {
    const known = values.map(value => value.text);
    assert.deepEqual(auditDecodedSurfaces({
        page: [createTextRedactor("blocked", values)(original)],
        metadata: ["EVA O'NEIL"],
        bundle: ["MRN-17290"],
    }, known), ["metadata", "bundle"]);
});
test("invalid alias inputs fail closed", () => {
    assert.throws(() => createTextRedactor("aliased", [{ text: "Éva", category: "patient_name" }]), /stand-in/);
    assert.throws(() => createTextRedactor("aliased", [{ text: "Éva", category: "patient_name", alias: "EVA Smith" }]), /overlaps/);
});

test("the audit list comes from the original record, including short names", async () => {
    const { collectProtectedValues } = await import("../dist/protected-values.js");
    const result = collectProtectedValues({
        resourceType: "Bundle",
        entry: [{ resource: {
            resourceType: "Patient", name: [{ given: ["L"], family: "Marie Claire" }],
            identifier: [{ value: "record-7132" }], birthDate: "1970-05-02",
            address: [{ line: ["31 Test Way"], city: "Test Town", state: "NY", postalCode: "00000" }],
            telecom: [{ system: "email", value: "example@example.test" }],
        } }],
    }, [{ filename: "original.pdf", digests: ["012345"] }]);
    for (const value of ["L", "Marie Claire", "Claire", "record-7132", "May 2, 1970", "5/2/1970",
        "31 Test Way", "Test Town", "00000", "example@example.test", "original.pdf", "012345"]) {
        assert.ok(result.includes(value));
    }
    assert.ok(!result.includes("NY"));
});

test("structured redaction rewrites references and removes original source bytes", async () => {
    const { redactStructuredRecord } = await import("../dist/redact-record.js");
    const record = {
        resourceType: "Bundle", type: "document", id: "old-bundle",
        entry: [
            { fullUrl: "urn:uuid:old-composition", resource: {
                resourceType: "Composition", id: "old-composition", title: "Eva's summary",
                subject: { reference: "urn:uuid:old-patient", display: "Eva" },
            } },
            { fullUrl: "urn:uuid:old-patient", resource: {
                resourceType: "Patient", id: "old-patient", name: [{ given: ["Eva"] }],
                birthDate: "1930-05-12", identifier: [{ value: "private-record" }],
            } },
            { fullUrl: "urn:uuid:old-source", resource: {
                resourceType: "DocumentReference", id: "old-source", date: "2025-11-03T12:10:00Z",
                content: [{ attachment: { title: "eva-original.pdf", data: "c2VjcmV0", hash: "old-hash" } }],
            } },
        ],
    };
    const transform = createTextRedactor("blocked", [{ text: "Eva", category: "patient_name" }]);
    const first = redactStructuredRecord(record, transform, "blocked", "2026-12-11T12:00:00Z");
    const second = redactStructuredRecord(record, transform, "blocked", "2026-12-11T12:00:01Z");
    assert.notEqual(first.patientRef, second.patientRef);
    assert.equal(first.bundle.entry[0].resource.subject.reference, first.bundle.entry[1].fullUrl);
    assert.equal(first.bundle.entry[0].resource.subject.display, "[redacted]");
    assert.equal(first.bundle.entry[1].resource._birthDate.extension[0].valueCode, "masked");
    assert.equal(first.bundle.entry[2].resource.description, "Source 1: document, 2025-11");
    assert.doesNotMatch(JSON.stringify(first.bundle), /Eva|old-|private-record|c2VjcmV0|eva-original|1930/);
});

test("handles free text, text-only names, typed instants, and modifiers", async () => {
    const { redactStructuredRecord } = await import("../dist/redact-record.js");
    const bundle = { resourceType: "Bundle", type: "document", entry: [
        { fullUrl: "composition", resource: { resourceType: "Composition", title: "Casey summary" } },
        { fullUrl: "patient", resource: { resourceType: "Patient", name: [{ text: "Casey Rivera" }] } },
        { fullUrl: "report", resource: { resourceType: "DiagnosticReport", conclusion: "Rivera has a result" } },
        { fullUrl: "observation", resource: { resourceType: "Observation", effectiveInstant: "2025-01-03T12:09:01Z" } },
    ] };
    const known = (await import("../dist/protected-values.js")).collectProtectedEntries(bundle);
    const transform = createTextRedactor("blocked", known);
    const result = redactStructuredRecord(bundle, transform, "blocked", "2026-12-11T12:00:00Z").bundle;
    assert.equal(result.entry[0].resource.title, "[redacted] summary");
    assert.equal(result.entry[2].resource.conclusion, "[redacted] has a result");
    assert.deepEqual(result.entry[3].resource.effectivePeriod, { start: "2025-01", end: "2025-01" });
    assert.equal(result.entry[3].resource.effectiveInstant, undefined);
    bundle.entry[3].resource.modifierExtension = [{ url: "https://example.test/modifier", valueBoolean: true }];
    assert.throws(() => redactStructuredRecord(bundle, transform, "blocked", "2026-12-11T12:00:00Z"), /modifier extensions/);
});
