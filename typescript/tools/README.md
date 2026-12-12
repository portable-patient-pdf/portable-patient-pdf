# qpdf WebAssembly backend

Run `typescript/tools/build-qpdf-wasm.sh` with Emscripten, CMake, curl, tar, gzip, and shasum installed. The script verifies the qpdf and libjpeg-turbo source archives against the pins in this directory before building. It was exercised with Emscripten 6.0.9.

The build writes the factory, WASM binary, and build metadata to `typescript/vendor/qpdf-wasm/`. Those local artifacts are ignored by Git. The public reader preview uses PDF.js and does not bundle them. The PDF assembly adapter will consume this backend. Distribution of that backend needs the applicable upstream notices.

qpdf and libjpeg-turbo are separate upstream projects. This build uses pinned release archives and the same C API as the CareBrief Web assembler.
