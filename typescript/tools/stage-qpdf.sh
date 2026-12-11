#!/usr/bin/env bash
# Stage the built runtime and upstream notices for the full npm tarball.
set -euo pipefail
root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
source "$root/tools/qpdf-pins.sh"
qpdf_key="$QPDF_VERSION-${QPDF_TARBALL_SHA256:0:12}"
jpeg_key="$LIBJPEG_TURBO_VERSION-${LIBJPEG_TURBO_TARBALL_SHA256:0:12}"
emsdk="$(em-config EMSCRIPTEN_ROOT)"
cache="$(em-config CACHE)"
license="${EMSCRIPTEN_LICENSE:-$emsdk/LICENSE}"
if [[ ! -f "$license" ]]; then
    license="${EMSCRIPTEN_LICENSE:-$emsdk/../LICENSE}"
fi
zlib=("$cache"/ports/zlib/zlib-*/LICENSE)
if [[ ${#zlib[@]} -ne 1 || ! -f "${zlib[0]}" ]]; then
    echo "Set the Emscripten cache to the toolchain used to build this module, containing one zlib source license." >&2
    exit 1
fi
stage="$(mktemp -d "$root/.qpdf-stage.XXXXXX")"
trap 'rm -rf "$stage"' EXIT
mkdir "$stage/notices"
cp "$root/vendor/qpdf-wasm/qpdf.mjs" "$root/vendor/qpdf-wasm/qpdf.wasm" "$stage/"
cp "$root/vendor/qpdf-wasm/.qpdf-wasm-version" "$stage/build.txt"
cp "$root/.qpdf-build/qpdf-src-$qpdf_key/LICENSE.txt" "$stage/notices/qpdf-LICENSE.txt"
cp "$root/.qpdf-build/qpdf-src-$qpdf_key/NOTICE.md" "$stage/notices/qpdf-NOTICE.md"
cp "$root/.qpdf-build/libjpeg-turbo-src-$jpeg_key/LICENSE.md" "$stage/notices/libjpeg-turbo-LICENSE.md"
cp "$root/.qpdf-build/libjpeg-turbo-src-$jpeg_key/README.ijg" "$stage/notices/README.ijg"
cp "$license" "$stage/notices/emscripten-LICENSE"
cp "${zlib[0]}" "$stage/notices/zlib-LICENSE"
for library in libcxx libcxxabi compiler-rt libunwind; do
    cp "$emsdk/system/lib/$library/LICENSE.TXT" "$stage/notices/$library-LICENSE.TXT"
done
cp "$emsdk/system/lib/libc/musl/COPYRIGHT" "$stage/notices/musl-COPYRIGHT"
printf '%s\n' 'This software is based in part on the work of the Independent JPEG Group.' > "$stage/notices/README.txt"
cat > "$stage/qpdf.d.mts" <<'TYPES'
import type { QPDFModule } from "../dist/assemble.js";
export default function createQpdf(options?: { locateFile?: (filename: string, prefix: string) => string }): Promise<QPDFModule>;
TYPES
mkdir -p "$root/dist-qpdf"
cp -R "$stage/." "$root/dist-qpdf/"
