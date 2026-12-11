import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { chromium } from "playwright";

const structuralOnly = process.env.PPP_STRUCTURAL_SMOKE_ONLY === "1";
const [factory, wasm, profile, font] = process.argv.slice(2);
if (!font) throw new Error("Usage: node browser-writer-smoke.mjs <qpdf.mjs> <qpdf.wasm> <sRGB.icc> <font.ttf>");
const require = createRequire(import.meta.url);
const worker = join(dirname(require.resolve("pdfjs-dist")), "pdf.worker.mjs");
const bundle = await build({
    entryPoints: [fileURLToPath(new URL("./browser-writer-entry.mjs", import.meta.url))],
    bundle: true,
    platform: "browser",
    format: "esm",
    alias: { "ppp-test-qpdf": resolve(factory) },
    external: ["node:*"],
    write: false,
});
const routes = new Map([
    ["/", ["text/html", '<script type="module" src="/bundle.mjs"></script>']],
    ["/bundle.mjs", ["text/javascript", bundle.outputFiles[0].contents]],
    ["/pdf.worker.mjs", ["text/javascript", await readFile(worker)]],
    ["/qpdf.wasm", ["application/wasm", await readFile(wasm)]],
    ["/fixture.fhir.json", ["application/fhir+json", await readFile(new URL("./fixtures/minimal-ips.fhir.json", import.meta.url))]],
    ["/srgb.icc", ["application/octet-stream", await readFile(profile)]],
    ["/font.ttf", ["font/ttf", await readFile(font)]],
]);
const dir = await mkdtemp(join(tmpdir(), "ppp-browser-writer-"));
const server = createServer((request, response) => {
    const route = routes.get(request.url);
    if (!route) return response.writeHead(404).end();
    return response.writeHead(200, { "Content-Type": route[0] }).end(route[1]);
});
let browser;
try {
    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForFunction(() => typeof window.runWriter === "function");
    const { validations, files } = await page.evaluate(() => window.runWriter());
    assert.equal(validations, 4);
    for (const [style, content] of Object.entries(files)) {
        const output = join(dir, `${style}.pdf`);
        await writeFile(output, new Uint8Array(content));
        execFileSync("qpdf", ["--check", output]);
        if (!structuralOnly) assert.match(execFileSync("verapdf", ["--format", "text", "--flavour", "3b", output], { encoding: "utf8" }), /^PASS\b/m);
    }
    console.log("PASS — Chromium generated all four PPP styles with real workers and WASM; all passed " + (structuralOnly ? "qpdf structural checks" : "PDF/A-3b"));
} finally {
    await browser?.close();
    server.close();
    await rm(dir, { recursive: true, force: true });
}
