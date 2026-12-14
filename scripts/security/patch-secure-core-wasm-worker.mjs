import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(".output/server");
const wasmOutput = path.join(root, "secure-core.wasm");
const marker = "cloudflare-compiled-wasm:secure-core";

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walk(fullPath)));
    else if (entry.isFile()) files.push(fullPath);
  }
  return files;
}

const files = await walk(root);
const bundles = files.filter((file) => /\.(?:mjs|js)$/.test(file));
let wasmBytes;
let patched = 0;

for (const file of bundles) {
  let source = await readFile(file, "utf8");
  if (!source.includes("wasm_helper_default") || !source.includes("data:application/wasm;base64,")) continue;

  const dataUrl = /data:application\/wasm;base64,([A-Za-z0-9+/=]+)/.exec(source);
  if (!dataUrl) throw new Error(`Could not extract secure-core WASM from ${path.relative(root, file)}`);
  const currentBytes = Buffer.from(dataUrl[1], "base64");
  if (wasmBytes && !wasmBytes.equals(currentBytes)) {
    throw new Error("Multiple different secure-core WASM binaries were found in the SSR output.");
  }
  wasmBytes = currentBytes;

  const helperPattern = /var wasm_helper_default = async \(opts = \{\}, url\) => \{[\s\S]*?\n\};/;
  if (!helperPattern.test(source)) {
    throw new Error(`Unsupported wasm-bindgen loader shape in ${path.relative(root, file)}`);
  }

  source = source.replace(dataUrl[0], marker);
  source = source.replace(
    helperPattern,
    `var wasm_helper_default = async (opts = {}, url) => {
\tif (url !== "${marker}") throw new Error("Unexpected secure-core WASM source");
\treturn new WebAssembly.Instance(secureCoreWasmModule, opts);
};`,
  );

  const relativeWasm = path.relative(path.dirname(file), wasmOutput).split(path.sep).join("/");
  const specifier = relativeWasm.startsWith(".") ? relativeWasm : `./${relativeWasm}`;
  source = `import secureCoreWasmModule from ${JSON.stringify(specifier + "?module")};\n` + source;
  await writeFile(file, source);
  patched++;
}

if (!wasmBytes || patched === 0) {
  throw new Error("Secure-core WASM loader was not found in the SSR output; refusing to deploy.");
}

await writeFile(wasmOutput, wasmBytes);
process.stdout.write(
  `Patched ${patched} SSR module(s): secure-core WASM is now a Cloudflare CompiledWasm module (${wasmBytes.length} bytes).\n`,
);
