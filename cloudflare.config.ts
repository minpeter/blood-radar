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
      notFoundHandling: "single-page-application",
      runWorkerFirst: [
        "/",
        "/p/*",
        "/feed",
        "/team",
        "/pulse",
        "/stack",
        "/graph",
        "/llms.txt",
        "/.well-known/*",
        "/api/*",
        "/og/*",
      ],
    },
    env: {
      ASSETS: bindings.assets(),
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
