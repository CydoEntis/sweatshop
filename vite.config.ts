/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Tauri expects a fixed port and fails if it's not available.
export default defineConfig({
  plugins: [react()],
  resolve: {
    // Voice orders run Whisper on the CPU. The speech library asks for the WebGPU build of the
    // runtime, whose WebAssembly is twice the size; the plain build does the same job here.
    alias: [{ find: /^onnxruntime-web\/webgpu$/, replacement: "onnxruntime-web/wasm" }],
  },
  worker: { format: "es" },
  optimizeDeps: { exclude: ["@huggingface/transformers", "onnxruntime-web"] },
  clearScreen: false,
  server: { port: 1430, strictPort: true },
  envPrefix: ["VITE_", "TAURI_ENV_"],
  // Tests read the stylesheet as text to check the themes cover it; by default they see it empty.
  test: { css: { include: [/styles\.css/] } },
});
