import assert from "node:assert/strict";
import { test } from "node:test";
import { redactStructuredRecord } from "../dist/redact-record.js";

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
                    { system, code: "PATAST" }, { system, code: "AIAST" }, { system, code: "other" },
                ] } }),
            row(3, { resourceType: "Observation", meta: { security: [
                { system: "private", code: "AIAST" }, { system, code: "REDACTED" },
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
