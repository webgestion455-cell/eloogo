// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  // Never publish source maps or unminified application bundles in production.
  vite: {
    build: {
      sourcemap: false,
      minify: true,
      // The Rust secure-core WASM is only 134 KB. Embed it in the SSR module as
      // a data URL so Workers never need to resolve it through import.meta.url.
      assetsInlineLimit: (filePath) => filePath.endsWith(".wasm"),
    },
  },
});
