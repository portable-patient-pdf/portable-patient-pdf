// Run with esbuild and playwright installed in the consumer test project.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { build } from "esbuild";
import { chromium } from "playwright";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const worker = join(dirname(require.resolve("pdfjs-dist")), "pdf.worker.mjs");
const fixture = new URL("./fixtures/original.pdf", import.meta.url);
const bundle = await build({
    entryPoints: [fileURLToPath(new URL("./browser-entry.mjs", import.meta.url))],
    bundle: true,
    format: "esm",
    write: false,
});
const routes = new Map([
    ["/", ["text/html", '<script type="module" src="/bundle.mjs"></script>']],
    ["/bundle.mjs", ["text/javascript", bundle.outputFiles[0].contents]],
    ["/pdf.worker.mjs", ["text/javascript", await readFile(worker)]],
    ["/original.pdf", ["application/pdf", await readFile(fixture)]],
]);
const server = createServer((request, response) => {
    const route = routes.get(request.url);
    if (!route) return response.writeHead(404).end();
    return response.writeHead(200, { "Content-Type": route[0] }).end(route[1]);
});
await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
});
let browser;
try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:" + server.address().port);
    await page.waitForFunction(() => typeof window.runPPPTest === "function");
    assert.deepEqual(await page.evaluate(() => window.runPPPTest()), [1, "match", "Bundle"]);
    console.log("PASS — installed npm reader opens PPP in Chromium with a real PDF.js worker");
} finally {
    await browser?.close();
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}
