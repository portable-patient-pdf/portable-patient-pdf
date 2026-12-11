#!/usr/bin/env bash
# Build the pinned qpdf WebAssembly backend for Portable Patient PDF.

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

# ---- Pinned versions + source-tarball SHA-256s -----------------------------
# QPDF_VERSION, LIBJPEG_TURBO_VERSION, the tarball hashes, the source URLs
# and verify_sha256 come from the file build-qpdf-xcframework.sh also
# sources, so the web and app runtimes cannot drift apart. (Codex PR #811
# P2: the script once claimed checksum verification it didn't perform.)
# shellcheck source=qpdf-pins.sh
source "$REPO_ROOT/tools/qpdf-pins.sh"

WORK_DIR="${REPO_ROOT}/.qpdf-build"
OUT_DIR="${REPO_ROOT}/vendor/qpdf-wasm"

echo "=========================================================="
echo "[build-qpdf-wasm] qpdf $QPDF_VERSION + libjpeg-turbo $LIBJPEG_TURBO_VERSION"
echo "                   → $OUT_DIR"
echo "=========================================================="

# ---- Sanity: emcc available -----------------------------------------------
if ! command -v emcc >/dev/null 2>&1; then
    echo "[build-qpdf-wasm] error: emcc not on PATH" >&2
    echo "                   install: brew install emscripten" >&2
    exit 1
fi
EMSCRIPTEN_VERSION="$(emcc --version 2>&1 | head -1 | awk '{print $NF}' | tr -d '()')"
echo "[build-qpdf-wasm] emcc: $EMSCRIPTEN_VERSION"

mkdir -p "$WORK_DIR" "$OUT_DIR"
rm -rf "$WORK_DIR"/.extract-*   # leftovers from an interrupted run

# Every cache entry is keyed on version + pinned tarball hash, so a pin
# change (even under an unchanged version, e.g. a source switch or an
# upstream re-roll) never reuses source or builds from the old pin
# (Codex P2 on #1058 for versions; #1090 review for hashes).
LJT_KEY="$LIBJPEG_TURBO_VERSION-${LIBJPEG_TURBO_TARBALL_SHA256:0:12}"
QPDF_KEY="$QPDF_VERSION-${QPDF_TARBALL_SHA256:0:12}"

# ---- 1. Source acquisition -------------------------------------------------
# A source dir is only ever moved into place after verify_sha256 passed
# for exactly this pin, so a cached dir cannot bypass verification.
LIBJPEG_SRC="$WORK_DIR/libjpeg-turbo-src-$LJT_KEY"
if [ ! -d "$LIBJPEG_SRC" ]; then
    echo "[build-qpdf-wasm] downloading libjpeg-turbo $LIBJPEG_TURBO_VERSION"
    curl -fsSL "$(libjpeg_turbo_tarball_url)" \
        -o "$WORK_DIR/libjpeg-turbo-$LJT_KEY.tar.gz"
    verify_sha256 "$WORK_DIR/libjpeg-turbo-$LJT_KEY.tar.gz" "$LIBJPEG_TURBO_TARBALL_SHA256" "[build-qpdf-wasm]"
    STAGE="$(mktemp -d "$WORK_DIR/.extract-XXXXXX")"
    tar -xzf "$WORK_DIR/libjpeg-turbo-$LJT_KEY.tar.gz" -C "$STAGE"
    mv "$STAGE/libjpeg-turbo-$LIBJPEG_TURBO_VERSION" "$LIBJPEG_SRC"
    rm -rf "$STAGE" "$WORK_DIR/libjpeg-turbo-$LJT_KEY.tar.gz"
fi

QPDF_SRC="$WORK_DIR/qpdf-src-$QPDF_KEY"
if [ ! -d "$QPDF_SRC" ]; then
    echo "[build-qpdf-wasm] downloading qpdf $QPDF_VERSION"
    curl -fsSL "$(qpdf_tarball_url)" \
        -o "$WORK_DIR/qpdf-$QPDF_KEY.tar.gz"
    verify_sha256 "$WORK_DIR/qpdf-$QPDF_KEY.tar.gz" "$QPDF_TARBALL_SHA256" "[build-qpdf-wasm]"
    STAGE="$(mktemp -d "$WORK_DIR/.extract-XXXXXX")"
    tar -xzf "$WORK_DIR/qpdf-$QPDF_KEY.tar.gz" -C "$STAGE"
    mv "$STAGE/qpdf-$QPDF_VERSION" "$QPDF_SRC"
    rm -rf "$STAGE" "$WORK_DIR/qpdf-$QPDF_KEY.tar.gz"
fi

# ---- 2. libjpeg-turbo (WASM static) ---------------------------------------
JPEG_BUILD="$WORK_DIR/libjpeg-turbo-build-$LJT_KEY"
JPEG_INSTALL="$WORK_DIR/libjpeg-turbo-install-$LJT_KEY"

if [ ! -f "$JPEG_INSTALL/lib/libjpeg.a" ]; then
    echo "[build-qpdf-wasm] building libjpeg-turbo (WASM)"
    rm -rf "$JPEG_BUILD"
    mkdir -p "$JPEG_BUILD"
    pushd "$JPEG_BUILD" > /dev/null
    # WITH_SIMD=0: WASM has no x86 SIMD intrinsics
    # WITH_TURBOJPEG=0: don't build the CLI
    emcmake cmake "$LIBJPEG_SRC" \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_INSTALL_PREFIX="$JPEG_INSTALL" \
        -DENABLE_SHARED=0 \
        -DENABLE_STATIC=1 \
        -DWITH_SIMD=0 \
        -DWITH_TURBOJPEG=0 \
        -DCMAKE_C_FLAGS="-O3" \
        > "$WORK_DIR/jpeg-cmake.log" 2>&1
    emmake make -j$(sysctl -n hw.ncpu 2>/dev/null || nproc) install \
        > "$WORK_DIR/jpeg-build.log" 2>&1
    popd > /dev/null
    echo "[build-qpdf-wasm]   libjpeg-turbo → $JPEG_INSTALL"
else
    echo "[build-qpdf-wasm] libjpeg-turbo cached"
fi

# ---- 3. qpdf (WASM static) -------------------------------------------------
# qpdf compiles against $JPEG_INSTALL/include, so its cache is keyed on
# both pins: a libjpeg-only bump must recompile qpdf too.
QPDF_BUILD="$WORK_DIR/qpdf-build-$QPDF_KEY-jpeg$LJT_KEY"
QPDF_INSTALL="$WORK_DIR/qpdf-install-$QPDF_KEY-jpeg$LJT_KEY"

# Patch out subdirs that build executables (CLI tools, tests, fuzz).
# Each of these tries to link executables that won't have -sUSE_ZLIB
# applied, blowing up at link time on undefined zlib symbols.
# Skip building native executables and test targets.
# (libtests, compare-for-test) discovered by the spike.
if [ ! -f "$QPDF_SRC/CMakeLists.txt.bak" ]; then
    cp "$QPDF_SRC/CMakeLists.txt" "$QPDF_SRC/CMakeLists.txt.bak"
fi
cp "$QPDF_SRC/CMakeLists.txt.bak" "$QPDF_SRC/CMakeLists.txt"
sed -i.tmp \
    -e '/^add_subdirectory(qpdf)$/d' \
    -e '/^add_subdirectory(zlib-flate)$/d' \
    -e '/^add_subdirectory(examples)$/d' \
    -e '/^add_subdirectory(qtest)$/d' \
    -e '/^add_subdirectory(fuzz)$/d' \
    -e '/^add_subdirectory(libtests)$/d' \
    -e '/^add_subdirectory(compare-for-test)$/d' \
    "$QPDF_SRC/CMakeLists.txt"
rm -f "$QPDF_SRC/CMakeLists.txt.tmp"

if [ ! -f "$QPDF_INSTALL/lib/libqpdf.a" ]; then
    echo "[build-qpdf-wasm] building qpdf (WASM)"
    rm -rf "$QPDF_BUILD"
    mkdir -p "$QPDF_BUILD"
    pushd "$QPDF_BUILD" > /dev/null

    # Resolve Emscripten sysroot for ZLIB_*_PATH (zlib comes via the
    # Emscripten port; configure-time it's at SYSROOT/include + lib).
    EMSCRIPTEN_SYSROOT="$(emcc --cflags 2>&1 | grep -oE -- '--sysroot=[^ ]+' | head -1 | cut -d= -f2 || true)"
    if [ -z "${EMSCRIPTEN_SYSROOT:-}" ]; then
        # Brew layout fallback
        EMSCRIPTEN_SYSROOT="$(brew --prefix emscripten 2>/dev/null)/libexec/cache/sysroot"
    fi
    if [ ! -f "$EMSCRIPTEN_SYSROOT/lib/wasm32-emscripten/libz.a" ]; then
        # Trigger zlib port build by compiling a no-op .c
        echo 'int main(){return 0;}' > "$WORK_DIR/_zlib_trigger.c"
        emcc -sUSE_ZLIB=1 "$WORK_DIR/_zlib_trigger.c" -o "$WORK_DIR/_zlib_trigger.html" 2>&1 \
            | grep -E 'generating system library' || true
        rm -f "$WORK_DIR/_zlib_trigger.c" "$WORK_DIR/_zlib_trigger.html" \
              "$WORK_DIR/_zlib_trigger.js" "$WORK_DIR/_zlib_trigger.wasm"
    fi
    if [ ! -f "$EMSCRIPTEN_SYSROOT/lib/wasm32-emscripten/libz.a" ]; then
        echo "[build-qpdf-wasm] error: emscripten zlib port not built" >&2
        echo "                   expected: $EMSCRIPTEN_SYSROOT/lib/wasm32-emscripten/libz.a" >&2
        exit 1
    fi
    echo "[build-qpdf-wasm]   sysroot: $EMSCRIPTEN_SYSROOT"

    # PKG_CONFIG_EXECUTABLE=/bin/false defeats qpdf autodetection of
    # system libs via host pkg-config. We then pass paths explicitly.
    # USE_IMPLICIT_CRYPTO=1 + REQUIRE_CRYPTO_NATIVE=1: use qpdf's
    # bundled native crypto (rijndael / sha2 in C), no system OpenSSL.
    PKG_CONFIG_EXECUTABLE=/bin/false \
    emcmake cmake "$QPDF_SRC" \
        -DCMAKE_BUILD_TYPE=Release \
        -DCMAKE_INSTALL_PREFIX="$QPDF_INSTALL" \
        -DBUILD_SHARED_LIBS=0 \
        -DBUILD_STATIC_LIBS=1 \
        -DUSE_IMPLICIT_CRYPTO=1 \
        -DREQUIRE_CRYPTO_NATIVE=1 \
        -DREQUIRE_CRYPTO_OPENSSL=0 \
        -DREQUIRE_CRYPTO_GNUTLS=0 \
        -DZLIB_H_PATH="$EMSCRIPTEN_SYSROOT/include" \
        -DZLIB_LIB_PATH="$EMSCRIPTEN_SYSROOT/lib/wasm32-emscripten/libz.a" \
        -DLIBJPEG_H_PATH="$JPEG_INSTALL/include" \
        -DLIBJPEG_LIB_PATH="$JPEG_INSTALL/lib/libjpeg.a" \
        -DCMAKE_C_FLAGS="-O3" \
        -DCMAKE_CXX_FLAGS="-O3 -fexceptions" \
        > "$WORK_DIR/qpdf-cmake.log" 2>&1
    emmake make -j$(sysctl -n hw.ncpu 2>/dev/null || nproc) install \
        > "$WORK_DIR/qpdf-build.log" 2>&1 || {
        echo "[build-qpdf-wasm] qpdf build failed; tail of qpdf-build.log:" >&2
        tail -80 "$WORK_DIR/qpdf-build.log" >&2
        exit 1
    }
    popd > /dev/null
    echo "[build-qpdf-wasm]   qpdf → $QPDF_INSTALL"
else
    echo "[build-qpdf-wasm] qpdf cached"
fi

# ---- 4. Final emcc link with full C-API export set --------------------------
echo "[build-qpdf-wasm] linking qpdf.wasm + qpdf.js"

# PDF assembly and inspection entry points used by the TypeScript adapter.
EXPORTED_FUNCTIONS='[
"_qpdf_init",
"_qpdf_cleanup",
"_qpdf_silence_errors",
"_qpdf_empty_pdf",
"_qpdf_read_memory",
"_qpdf_init_write_memory",
"_qpdf_write",
"_qpdf_get_buffer",
"_qpdf_get_buffer_length",
"_qpdf_get_error",
"_qpdf_get_error_full_text",
"_qpdf_get_root",
"_qpdf_get_num_pages",
"_qpdf_get_trailer",
"_qpdf_set_compress_streams",
"_qpdf_set_newline_before_endstream",
"_qpdf_set_deterministic_ID",
"_qpdf_force_pdf_version",
"_qpdf_make_indirect_object",
"_qpdf_oh_is_null",
"_qpdf_oh_is_integer",
"_qpdf_oh_is_name_and_equals",
"_qpdf_oh_is_dictionary",
"_qpdf_oh_is_array",
"_qpdf_oh_is_stream",
"_qpdf_oh_make_direct",
"_qpdf_oh_new_null",
"_qpdf_oh_new_dictionary",
"_qpdf_oh_new_array",
"_qpdf_oh_new_integer",
"_qpdf_oh_new_name",
"_qpdf_oh_new_string",
"_qpdf_oh_new_unicode_string",
"_qpdf_oh_new_binary_string",
"_qpdf_oh_new_stream",
"_qpdf_oh_get_key",
"_qpdf_oh_get_dict",
"_qpdf_oh_get_array_item",
"_qpdf_oh_get_array_n_items",
"_qpdf_oh_get_stream_data",
"_qpdf_oh_get_int_value_as_int",
"_qpdf_oh_get_value_as_name",
"_qpdf_oh_get_value_as_string",
"_qpdf_oh_replace_key",
"_qpdf_oh_replace_stream_data",
"_qpdf_oh_append_item",
"_qpdf_oh_free_buffer",
"_qpdf_get_qpdf_version",
"_malloc",
"_free"
]'

# Runtime methods needed by the TS shim:
#   cwrap/ccall   - call C functions with type marshaling
#   HEAPU8        - typed-array view of the WASM heap (for byte buffers)
#   HEAP32        - i32 view (for size_t in cwrap pointer-output args)
#   getValue/setValue - read/write i32, i64, etc. from heap pointers
#   UTF8ToString  - decode null-terminated C strings from heap
#   stringToUTF8  - encode JS strings into pre-allocated heap memory
#   lengthBytesUTF8 - size a string for stringToUTF8 allocation
EXPORTED_RUNTIME_METHODS='[
"cwrap","ccall","HEAPU8","HEAP32","getValue","setValue","UTF8ToString","stringToUTF8","lengthBytesUTF8"
]'

# Link with em++ (not emcc): libqpdf is C++, and since Emscripten 6.x the
# emcc driver no longer implicitly links libc++/libc++abi. Using emcc here
# fails with "undefined symbol: operator new(unsigned long)" and friends.
# em++ is upstream's recommended driver for C++ objects; -sDEFAULT_TO_CXX
# is the equivalent escape hatch if emcc must be used.
em++ \
    -O3 -fexceptions \
    -sEXPORTED_FUNCTIONS="$EXPORTED_FUNCTIONS" \
    -sEXPORTED_RUNTIME_METHODS="$EXPORTED_RUNTIME_METHODS" \
    -sALLOW_MEMORY_GROWTH=1 \
    -sINITIAL_MEMORY=16777216 \
    -sMAXIMUM_MEMORY=134217728 \
    -sMODULARIZE=1 \
    -sEXPORT_NAME=createQPDFModule \
    -sEXPORT_ES6=1 \
    -sENVIRONMENT=web,worker,node \
    -sUSE_ZLIB=1 \
    -o "$OUT_DIR/qpdf.mjs" \
    "$QPDF_INSTALL/lib/libqpdf.a" \
    "$JPEG_INSTALL/lib/libjpeg.a" \
    > "$WORK_DIR/link.log" 2>&1 || {
    echo "[build-qpdf-wasm] link failed; full link.log:" >&2
    cat "$WORK_DIR/link.log" >&2
    exit 1
}

# ---- 5. Report results -----------------------------------------------------
WASM_SIZE=$(stat -f%z "$OUT_DIR/qpdf.wasm" 2>/dev/null || stat -c%s "$OUT_DIR/qpdf.wasm")
JS_SIZE=$(stat -f%z "$OUT_DIR/qpdf.mjs" 2>/dev/null || stat -c%s "$OUT_DIR/qpdf.mjs")
WASM_GZIP=$(gzip -c "$OUT_DIR/qpdf.wasm" | wc -c | tr -d ' ')
WASM_BROTLI="brotli-not-installed"
if command -v brotli >/dev/null 2>&1; then
    WASM_BROTLI="$(brotli -c "$OUT_DIR/qpdf.wasm" | wc -c | tr -d ' ')"
fi

cat > "$OUT_DIR/.qpdf-wasm-version" <<EOF
qpdf=$QPDF_VERSION
libjpeg-turbo=$LIBJPEG_TURBO_VERSION
qpdf-sha256=$QPDF_TARBALL_SHA256
libjpeg-turbo-sha256=$LIBJPEG_TURBO_TARBALL_SHA256
emscripten=$EMSCRIPTEN_VERSION
built-at=$(date -u +%Y-%m-%dT%H:%M:%SZ)
wasm-bytes=$WASM_SIZE
wasm-gzip-bytes=$WASM_GZIP
wasm-brotli-bytes=$WASM_BROTLI
EOF

echo
echo "=========================================================="
echo "[build-qpdf-wasm] OK"
echo "  qpdf.wasm:        $WASM_SIZE bytes ($((WASM_SIZE / 1024)) KB)"
echo "  qpdf.wasm gzip:   $WASM_GZIP bytes ($((WASM_GZIP / 1024)) KB)"
echo "  qpdf.wasm brotli: $WASM_BROTLI bytes"
echo "  qpdf.mjs:         $JS_SIZE bytes ($((JS_SIZE / 1024)) KB)"
echo "  Output:           $OUT_DIR"
echo "=========================================================="
