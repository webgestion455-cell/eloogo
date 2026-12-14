import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(".output/server");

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
const wasmFiles = files.filter((file) =>
  /^eloogo_secure_core_bg.*\.wasm$/i.test(path.basename(file)),
);
if (wasmFiles.length > 0) {
  throw new Error(
    `Secure-core WASM was emitted as external files instead of being inlined: ${wasmFiles.map((file) => path.relative(root, file)).join(", ")}`,
  );
}

const bundles = files.filter((file) => /\.(?:mjs|js)$/.test(file));
let embedded = false;
for (const file of bundles) {
  const source = await readFile(file, "utf8");
  if (/new URL\(["'][^"']*eloogo_secure_core_bg[^"']*\.wasm["']\s*,\s*import\.meta\.url\)/.test(source)) {
    throw new Error(
      `Secure-core WASM still depends on import.meta.url in ${path.relative(root, file)}`,
    );
  }
  if (source.includes("data:application/wasm;base64,")) embedded = true;
}

if (!embedded) {
  throw new Error("Secure-core WASM data URL was not found in the SSR bundle.");
}

process.stdout.write("Secure-core WASM is embedded for the Cloudflare Workers runtime.\n");
