import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const backend = process.env.NEXORA_BACKEND ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Browser Sources often run an older Chromium than desktop browsers.
  // Fonts stay separate files: the CSP does not allow data: fonts.
  build: { target: "chrome103", assetsInlineLimit: 0, chunkSizeWarningLimit: 600 },
  server: {
    port: 5173,
    proxy: { "/api": backend, "/ws": { target: backend, ws: true } },
  },
});
