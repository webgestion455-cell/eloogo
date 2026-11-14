// Same-origin entry point required by browsers for the FFmpeg WebAssembly worker.
// The exact FFmpeg wrapper version is pinned to avoid runtime drift.
import "https://cdn.jsdelivr.net/npm/@ffmpeg/ffmpeg@0.12.10/dist/esm/worker.js";
