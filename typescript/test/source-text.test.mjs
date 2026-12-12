import assert from "node:assert/strict";
import { test } from "node:test";
import { verifiedSourceText } from "../dist/source-text.js";

const word = (text, x) => ({ text, box: { x, y: 0.2, width: 0.09, height: 0.08 } });
test("keeps only text-layer words corroborated by the displayed rendering", () => {
    const visible = [word("Glucose", 0.1), word("normal", 0.3)];
    const layer = [word("Glucose", 0.1), word("hidden secret", 0.2), word("normal", 0.3)];
    assert.deepEqual(verifiedSourceText([{ visible, layer }], 1, []), {
        text: ["Glucose normal"], findings: [],
    });
    assert.equal(verifiedSourceText([{ visible, layer: [word("Glucose", 0.5), word("normal", 0.3)] }], 1, []), undefined);
    assert.equal(verifiedSourceText([{ visible, layer: [...layer, layer[0]] }], 1, []), undefined);
});
test("finds unknown source identifiers and OCR-confused name parts", () => {
    const visible = [
        word("Va1ecrest", 0.1), word("MRN:", 0.2), word("AB-17290", 0.3),
        word("DOB:", 0.4), word("03/17/1985", 0.5), word("212-555-0100", 0.6),
    ];
    assert.deepEqual(verifiedSourceText([{ visible }], 1, ["Valecrest"])?.findings, [
        { text: "Va1ecrest", category: "patient_name" },
        { text: "03/17/1985", category: "date_of_birth" },
        { text: "AB-17290", category: "mrn" },
        { text: "212-555-0100", category: "contact_info" },
    ]);
});

test("the independent read-back scanner recognizes an unseen one-edit name variant", async () => {
    const { auditScannedNameText } = await import("../dist/audit-text.js");
    assert.equal(auditScannedNameText("Patient: Va1ecrezt", ["Valecrest"]), true);
    assert.equal(auditScannedNameText("Patient: Valecrests", ["Valecrest"]), true);
    assert.equal(auditScannedNameText("Glucose normal", ["Valecrest"]), false);
});

test("recognizes split birth date separators and letter-only record numbers", () => {
    const visible = ["MRN:", "ABC", "DOB:", "17", "/", "03", "/", "1985"]
        .map((text, index) => word(text, 0.1 + index * 0.1));
    assert.deepEqual(verifiedSourceText([{ visible, layer: visible }], 1, [])?.findings, [
        { text: "17 / 03 / 1985", category: "date_of_birth" }, { text: "ABC", category: "mrn" },
    ]);
    assert.equal(verifiedSourceText([{ visible: [word("DOB:", 0.1), word("UNKNOWN", 0.2)] }], 1, []), undefined);
});

test("finds source identifiers split across OCR boxes without consuming the next line", () => {
    const visible = ["MRN:", "R", "-", "986124", "Glucose", "2026"]
        .map((text, index) => ({ ...word(text, 0.1 + index * 0.1), lineBreakAfter: index === 3 }));
    assert.deepEqual(verifiedSourceText([{ visible }], 1, [])?.findings, [
        { text: "R - 986124", category: "mrn" },
    ]);
});

test("redacts spaced digit groups and withholds a plausible identifier continuation", () => {
    const visible = ["MRN:", "123", "456"].map((text, index) => word(text, 0.1 + index * 0.1));
    assert.deepEqual(verifiedSourceText([{ visible }], 1, [], true)?.findings, [
        { text: "123 456", category: "mrn" },
    ]);
    visible[1].lineBreakAfter = true;
    assert.equal(verifiedSourceText([{ visible }], 1, [], true), undefined);
});
