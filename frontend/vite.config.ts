// Product frontend build (React 19 + TypeScript, Tailwind CSS v4, shadcn/ui on Base UI). Output: frontend/dist/app-next/, served by the
// Worker through the Static Assets binding at /app-next/ (same origin as /api/app/*; see src/product/static.ts). The existing /app page is
// unchanged until an explicit migration decision.
//   npm run app:build   production build (what the Worker serves)
//   npm run app:dev     Vite dev server; /api/app and /preview are proxied to the local synthetic preview (npm run product:preview)
import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export const BASE = "/app-next/";
const preview = process.env.MIRA_PREVIEW_ORIGIN ?? "http://127.0.0.1:8788";

export default defineConfig({
  root: import.meta.dirname,
  base: BASE,
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": resolve(import.meta.dirname, "src") } },
  build: {
    outDir: resolve(import.meta.dirname, "dist/app-next"),
    emptyOutDir: true,
    // No data: URIs for fonts or scripts (the CSP has no font-src and script-src 'self' only); every asset is a same-origin file.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    sourcemap: false
  },
  server: {
    host: "127.0.0.1",
    proxy: { "/api/app": preview, "/preview": preview }
  }
});
