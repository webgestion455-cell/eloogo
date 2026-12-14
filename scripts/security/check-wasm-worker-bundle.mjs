import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(".output/server");
const wasmModule = path.join(root, "secure-core.wasm");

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

await access(wasmModule);
const files = await walk(root);
const bundles = files.filter((file) => /\.(?:mjs|js)$/.test(file));
let compiledImport = false;

for (const file of bundles) {
  const source = await readFile(file, "utf8");
  if (source.includes("data:application/wasm;base64,")) {
    throw new Error(`Inline WASM remains in ${path.relative(root, file)}; runtime compilation is forbidden in Workers.`);
  }
  if (/new URL\([^)]*eloogo_secure_core_bg[^)]*import\.meta\.url/.test(source)) {
    throw new Error(`Secure-core WASM still resolves through import.meta.url in ${path.relative(root, file)}`);
  }
  if (source.includes('from "../secure-core.wasm"') || source.includes('from "./secure-core.wasm"')) compiledImport = true;
}

if (!compiledImport) {
  throw new Error("Cloudflare CompiledWasm import was not found in the SSR bundle.");
}

process.stdout.write("Secure-core WASM is emitted as a Cloudflare CompiledWasm module.\n");
