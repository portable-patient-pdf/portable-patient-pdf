// Only run via run.sh in the temporary workspace with the invented inputs.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [root, mode, directory] = process.argv.slice(2);
const local = path => import(pathToFileURL(join(root, "typescript", path)));
const { readPPP, writeOriginalPPP, writeRedactedPPP, sharingReason, withSharingReason } = await local("dist/index.js");
const { collectProtectedEntries } = await local("dist/protected-values.js");
const { default: makeQPDF } = await import(pathToFileURL(process.env.PPP_QPDF_MODULE ||
    join(root, "typescript/dist-qpdf/qpdf.mjs")));
const bytes = path => new Uint8Array(readFileSync(path));
const json = path => JSON.parse(readFileSync(path, "utf8"));
const qpdf = await makeQPDF();
const runtime = {
    qpdf,
    async validateOutput(data) {
        // Preflight now. run.sh gates the whole batch with veraPDF before copying any files.
        writeFileSync("candidate.pdf", data);
        execFileSync("qpdf", ["--check", "candidate.pdf"]);
    },
    async recognizeSourcePDF(data, count) {
        assert.equal(count, 1);
        assert.deepEqual(data, bytes("note.pdf"));
        return json("evidence.json");
    },
};
const groupIDs = ["health-story", "labs", "vitals", "conditions", "medications", "allergies",
    "immunizations", "procedures", "care-team", "source-documents", "document-list", "visits", "actions"];
const audience = {
    clinician: "Specialist visit", "care-recipient": "Personal archive",
    "family-member": "Family update", "ai-assistant": "Assistant review",
};

function render(input) {
    return JSON.parse(execFileSync(process.env.PYTHON, ["pages.py"], { input: JSON.stringify({ ...input, reason: sharingReason(input.bundle) }) }));
}

async function original(p, common) {
    const pages = render(p);
    const parts = ["cover.pdf", "1-z"];
    const sources = p.sources.map(({ key, mode, file, resource }, i) => {
        const src = { resource, pageCount: key === "summary" ? 3 : 1 };
        if (pages[i]) {
            parts.push(file, "1");
            src.pages = { firstPage: pages[i], lastPage: pages[i] };
        }
        if (mode === "pages-and-attachment" || mode === "attachment-only") {
            src.attachment = { extension: "pdf", bytes: bytes(file) };
        }
        return src;
    });
    execFileSync("qpdf", ["--deterministic-id", "--empty", "--pages", ...parts, "--", "pages.pdf"]);
    return writeOriginalPPP({ ...common, generatedAt: p.bundle.timestamp, pages: bytes("pages.pdf"),
        sources, provenance: p.provenance }, runtime);
}

async function redacted(p, common) {
    const { bundle: input, sources: docs, provenance, ...layout } = p;
    const aliases = p.style === "aliased" ? Object.fromEntries(collectProtectedEntries(input)
        .map(({ text }, i) => [text, text === "John" ? "Robin" : text === "Tester" ? "Finch" : "Example" + i])) : undefined;
    const sources = docs.map(({ file, resource, mode }) => ({
        resource, pageCount: 1, filename: file, carriage: mode,
        digests: [createHash("sha256").update(bytes(file)).digest("hex")],
        pdf: mode === "text-only" ? bytes(file) : undefined,
    }));
    return writeRedactedPPP({
        ...common, style: p.style, aliases, sources, provenance,
        async render({ bundle, title, notice, sources }) {
            const safe = sources.map(({ resource, carriage, text }, i) => {
                assert.equal(carriage, docs[i].mode, "unexpected fallback in " + p.slug);
                return { resource, mode: carriage, text };
            });
            const pages = render({ ...layout, bundle, title, notice, sources: safe });
            return { pages: bytes("cover.pdf"), sourceNotices: Object.fromEntries(safe.map(({ resource }, i) =>
                [resource, { firstPage: pages[i], lastPage: pages[i] }])) };
        },
    }, runtime);
}

async function inspect(path, p, originalBytes) {
    await runtime.validateOutput(bytes(path));
    const result = await readPPP(bytes(path), { qpdf });
    assert.equal(result.major, 1);
    assert.equal(result.redacted, p.style !== "original");
    assert.equal(result.dataDigest, "match");
    assert.equal(result.redactionDigest, p.style === "original" ? "not-applicable" : "match");
    assert.ok(sharingReason(result.bundle), "expected a sender note on this example");
    if (originalBytes) assert.deepEqual(result.dataBytes, originalBytes);
    writeFileSync(join("data", p.slug + ".json"), result.dataBytes);
}

for (const p of json("plans.json")) {
    console.log(p.slug);
    const path = join(directory, p.slug + ".pdf");
    if (mode === "check") {
        await inspect(path, p);
        continue;
    }
    p.bundle = withSharingReason(p.bundle, p.reason);
    delete p.reason; // Both page renderers read the final structured note.
    // In J22, bind the exact J02 in this set, including the inner attachments.
    for (const s of p.sources.filter(s => s.key === "summary")) {
        const doc = p.bundle.entry.find(e => e.fullUrl === s.resource).resource;
        doc.content[0].attachment.hash = createHash("sha1").update(bytes(join(directory, "J02-specialist.pdf"))).digest("base64");
    }
    const fhir = new TextEncoder().encode(JSON.stringify(p.bundle));
    const groups = groupIDs.map(id => ({ id, state: p.states[id] || "omitted",
        ...(id === "labs" && p.printed && p.printed < p.labs ? { printedCount: p.printed } : {}) }));
    const common = {
        fhir, title: p.title, iccProfile: bytes("srgb.icc"),
        generator: { app: "PPP Examples", platform: "node", appVersion: "1", rendererVersion: "1" },
        audience: { id: p.audience, displayName: p.slug === "J25-visit" ? "Primary care visit" : audience[p.audience], description: "Fictional example" },
        composition: { label: "custom", groups },
    };
    const masked = p.style !== "original";
    const raw = join("raw", p.slug + ".pdf");
    writeFileSync(raw, await (masked ? redacted : original)(p, common));
    // #16. Compress attachment streams and check the final copies again.
    execFileSync("qpdf", ["--deterministic-id", "--compress-streams=y", "--newline-before-endstream", raw, path]);
    await inspect(path, p, masked ? undefined : fhir);
}
