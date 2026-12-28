import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
  plugins: [react(), tailwindcss(), cloudflare()],
  server: {
    port: 5174,
    allowedHosts: true,
  },
  preview: {
    allowedHosts: true,
  },
  environments: {
    client: {
      build: {
        target: "es2022",
        assetsDir: "chunks",
        cssCodeSplit: true,
        sourcemap: false,
        modulePreload: {
          polyfill: false,
        },
        rollupOptions: {
          output: {
            experimentalMinChunkSize: 3000,
            manualChunks(id) {
              if (id.includes("src/data/client/core.json")) {
                return "blood-data-core";
              }
              if (id.includes("src/data/client/dispatches.json")) {
                return "blood-data-dispatches";
              }
              if (id.includes("src/data/client/builders-extra.json")) {
                return "blood-data-builders";
              }
              if (id.includes("src/data/client/pulse.json")) {
                return "blood-data-pulse";
              }
              if (id.includes("src/data/client/stack.json")) {
                return "blood-data-stack";
              }
              if (id.includes("src/data/client/dossiers.json")) {
                return "blood-data-dossiers";
              }
              if (
                id.includes("node_modules/@tanstack/react-table") ||
                id.includes("node_modules/@tanstack/table-core")
              ) {
                return "vendor-tanstack-table";
              }
              if (
                id.includes("node_modules/@tanstack/react-router") ||
                id.includes("node_modules/@tanstack/router-core") ||
                id.includes("node_modules/@tanstack/history") ||
                id.includes("node_modules/@tanstack/store")
              ) {
                return "vendor-tanstack-router";
              }
              if (
                id.includes("node_modules/react/") ||
                id.includes("node_modules/react-dom/") ||
                id.includes("node_modules/scheduler/")
              ) {
                return "vendor-react";
              }
              if (id.includes("node_modules/nuqs")) {
                return "vendor-nuqs";
              }
              if (
                id.includes("src/components/SmoothImage.tsx") ||
                id.includes("src/components/InlineCodeText.tsx") ||
                id.includes("src/components/Masthead.tsx") ||
                id.includes("src/components/SearchField.tsx") ||
                id.includes("src/components/LedgerRow.tsx") ||
                id.includes("src/components/ScaleStrip.tsx") ||
                id.includes("lucide-react/dist/esm/icons/arrow-up-right.js") ||
                id.includes("lucide-react/dist/esm/icons/external-link.js") ||
                id.includes("lucide-react/dist/esm/icons/check.js")
              ) {
                return "ui-shared";
              }
            },
          },
        },
      },
    },
  },
});
