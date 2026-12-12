import { readFile, mkdir, writeFile } from "node:fs/promises";
import Ajv2020 from "ajv/dist/2020.js";
import standalone from "ajv/dist/standalone/index.js";

const schema = JSON.parse(await readFile(new URL("../../spec/ppp-manifest.schema.json", import.meta.url), "utf8"));
const ajv = new Ajv2020({ strict: false, validateFormats: false, code: { source: true, esm: true, unicodeRegExp: true } });
const validator = ajv.compile(schema);
const code = standalone(ajv, validator);
const runtime = /require\("ajv\/dist\/runtime\/ucs2length"\)\.default/g;
const generated = new URL("../src/generated/", import.meta.url);
await mkdir(generated, { recursive: true });
await writeFile(new URL("manifest.mts", generated),
    "// @ts-nocheck\n// Generated from the public PPP 1 schema.\n" +
    "const unicodeLength = value => [...value].length;\n" + code.replace(runtime, "unicodeLength"));
