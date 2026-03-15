import { resolve } from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const interfaceRoot = resolve(__dirname, "ui");

export default defineConfig({
  root: interfaceRoot,
  plugins: [react()],
  server: {
    fs: {
      allow: [resolve(__dirname, "..", "..")],
    },
  },
  build: {
    outDir: resolve(__dirname, "..", "..", "dist", "local-interface"),
    emptyOutDir: false,
  },
});
