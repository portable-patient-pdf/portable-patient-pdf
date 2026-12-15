import assert from "node:assert/strict";
import { test } from "node:test";
import { redactStructuredRecord, HandlingReviewRequired } from "../dist/redact-record.js";

const system = "http://terminology.hl7.org/CodeSystem/v3-ObservationValue";
const patient = "urn:uuid:00000000-0000-4000-8000-000000000001";
const row = (number, resource) => ({ fullUrl: patient.slice(0, -1) + number, resource });

for (const style of ["blocked", "labeled", "aliased"]) {
    test(style + " keeps only the recognized assertion codes on each resource", () => {
        const original = { resourceType: "Bundle", type: "document", entry: [
            row(1, { resourceType: "Patient", meta: { lastUpdated: "private" } }),
            row(2, { resourceType: "QuestionnaireResponse", source: { reference: patient },
                meta: { profile: ["private"], tag: [{ code: "private" }], security: [
                    { system, code: "PATAST", display: "private", extension: [{ url: "private" }] },
                    { system, code: "PATAST" }, { system, code: "AIAST" },
                ] } }),
            row(3, { resourceType: "Observation", meta: { security: [
                { system, code: "REDACTED" },
            ] } }),
        ] };
        original.entry.unshift(row(4, { resourceType: "Composition", subject: { reference: patient } }));
        const { bundle } = redactStructuredRecord(original, text => text, style, "2026-12-15T10:00:00Z");
        const [, person, story, observation] = bundle.entry;
        assert.notEqual(person.fullUrl, patient);
        assert.equal(story.resource.source.reference, person.fullUrl);
        assert.deepEqual(story.resource.meta, { security: [{ system, code: "PATAST" }, { system, code: "AIAST" }] });
        assert.equal(person.resource.meta, undefined);
        assert.equal(observation.resource.meta, undefined);
        assert.equal(bundle.meta.security[0].code, style === "aliased" ? "PSEUDED" : "REDACTED");
        assert.doesNotMatch(JSON.stringify(bundle), /private/);
    });
}

test("drop source-only providers, preserve shared links and use the document month", () => {
    const ref = n => ({ reference: row(n).fullUrl });
    const original = { resourceType: "Bundle", type: "document", entry: [
        row(0, { resourceType: "Composition", subject: ref(1), section: [{ entry: [ref(2)] }] }),
        row(1, { resourceType: "Patient" }),
        row(2, { resourceType: "DocumentReference", author: [ref(3)], custodian: ref(4),
            content: [{ attachment: { creation: "2026-09-07" } }], date: "2026-12-15T12:00:00Z" }),
        row(3, { resourceType: "PractitionerRole", organization: ref(4), practitioner: ref(5) }),
        row(4, { resourceType: "Organization", name: "Source only" }),
        row(5, { resourceType: "Practitioner" }),
    ] };
    const run = () => redactStructuredRecord(original, x => x, "blocked", "2026-12-15T15:00:00Z");
    const { bundle, addresses } = run();
    assert.equal(bundle.entry.length, 3);
    assert.equal(addresses.has(ref(4).reference), false);
    const doc = bundle.entry[2].resource;
    assert.equal(doc.description, "Source 1: document, 2026-09");
    assert.equal(doc.content[0].attachment.creation, "2026-09");
    assert.doesNotMatch(JSON.stringify(bundle), /Source only|2026-09-07/);

    original.entry.push(row(6, { resourceType: "Provenance", target: [ref(2)], agent: [{ who: ref(3) }] }));
    const shared = run().bundle.entry;
    assert.equal(shared.length, 7);
    assert.equal(shared[6].resource.agent[0].who.reference, shared[3].fullUrl);
    assert.equal(shared[3].resource.organization.reference, shared[4].fullUrl);
    assert.equal(shared[3].resource.practitioner.reference, shared[5].fullUrl);
});

const restricted = { system: "http://terminology.hl7.org/CodeSystem/v3-Confidentiality", code: "R" };
const noReuse = { system: "http://terminology.hl7.org/CodeSystem/v3-ActCode", code: "NOREUSE" };
function markedDocument(labels) {
    return { resourceType: "Bundle", type: "document", meta: { security: [restricted] }, entry: [
        row(0, { resourceType: "Composition", subject: { reference: patient } }),
        row(1, { resourceType: "Patient", meta: { security: labels } }),
    ] };
}

for (const style of ["blocked", "labeled", "aliased"]) {
    test(style + " preserves source handling at the same scope, independent of Composition", () => {
        for (const level of [undefined, "R"]) {
            const original = markedDocument([{ ...restricted, version: "private" }, noReuse, noReuse]);
            if (level) original.entry[0].resource.confidentiality = level;
            const { bundle } = redactStructuredRecord(original, x => x, style, "2026-12-15T10:00:00Z");
            assert.deepEqual(bundle.meta.security, [
                { system, code: style === "aliased" ? "PSEUDED" : "REDACTED" }, restricted]);
            assert.equal(bundle.entry[0].resource.confidentiality, level);
            assert.deepEqual(bundle.entry[1].resource.meta.security, [restricted, noReuse]);
            assert.doesNotMatch(JSON.stringify(bundle), /private/);
        }
    });
}

test("opaque labels require review without reflecting their data", () => {
    const check = original => assert.throws(
        () => redactStructuredRecord(original, x => x, "blocked", "2026-12-15T10:00:00Z"),
        e => e instanceof HandlingReviewRequired && !e.message.includes("private"));
    for (const value of [null, {}, [null], [{ system: "private", code: "AIAST" }],
                         [{ system, code: "other" }], [{ ...noReuse, code: "private" }]]) {
        check(markedDocument(value));
        check({ ...markedDocument([]), meta: { security: value } });
    }
    const doc = markedDocument([]);
    doc.entry.push(row(2, { resourceType: "Organization", meta: { security: [noReuse] } }));
    check(doc);
});
