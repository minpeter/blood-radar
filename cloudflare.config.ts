import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./worker/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "blood-index",
    entrypoint,
    compatibilityDate: "2026-12-07",
    workersDev: false,
    previewUrls: false,
    observability: {
      enabled: true,
      headSamplingRate: 0.1,
      logs: {
        enabled: true,
        headSamplingRate: 0.1,
        invocationLogs: true,
        persist: true,
      },
    },
    assets: {
      notFoundHandling: "none",
      runWorkerFirst: [
        "/",
        "/index.html",
        "/table",
        "/p/*",
        "/feed",
        "/feed.xml",
        "/feed.json",
        "/team",
        "/pulse",
        "/stack",
        "/graph",
        "/sitemap.xml",
        "/openapi.json",
        "/llms.txt",
        "/llms-full.txt",
        "/badge/*",
        "/mcp",
        "/mcp/*",
        "/.well-known/*",
        "/api/*",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
      LIVE_KV: bindings.kv({
        id: "a60ce531ec1a4703aee9b30427602db1",
      }),
    },
    triggers: [
      triggers.fetch({
        pattern: "blood.minpeter.com/*",
      }),
      triggers.scheduled({
        schedule: "0 */6 * * *",
      }),
    ],
  },
});
