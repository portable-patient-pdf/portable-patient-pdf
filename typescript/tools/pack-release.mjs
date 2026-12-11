// A reader-only preview can use npm pack directly.
// Release artifacts always include the runtime and its notices.
import { statSync } from "node:fs";
import { spawnSync } from "node:child_process";

const required = [
    "qpdf.mjs", "qpdf.wasm", "qpdf.d.mts", "build.txt",
    "notices/qpdf-LICENSE.txt", "notices/qpdf-NOTICE.md", "notices/libjpeg-turbo-LICENSE.md",
    "notices/README.ijg", "notices/emscripten-LICENSE", "notices/zlib-LICENSE",
    "notices/libcxx-LICENSE.TXT", "notices/libcxxabi-LICENSE.TXT",
    "notices/compiler-rt-LICENSE.TXT", "notices/libunwind-LICENSE.TXT", "notices/musl-COPYRIGHT",
];
for (const file of required) {
    const path = new URL(`../dist-qpdf/${file}`, import.meta.url);
    try {
        if (!statSync(path).size) throw new Error("empty");
    } catch {
        console.error(`Missing packaged qpdf asset: ${file}. Run npm run build:qpdf before packaging a release.`);
        process.exit(1);
    }
}

const command = process.platform === "win32" ? "npm.cmd" : "npm";
const result = spawnSync(command, ["pack", ...process.argv.slice(2)], {
    cwd: new URL("../", import.meta.url),
    stdio: "inherit",
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
