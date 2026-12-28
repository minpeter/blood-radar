import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  ensureLiveSnapshot,
  resetLiveStoreForTest,
} from "../src/data/bloodQuery";
import rawClientBuildersExtra from "../src/data/client/builders-extra.json";
import rawClientCore from "../src/data/client/core.json";
import rawClientDispatches from "../src/data/client/dispatches.json";
import rawClientDossiers from "../src/data/client/dossiers.json";
import rawClientPulse from "../src/data/client/pulse.json";
import rawClientStack from "../src/data/client/stack.json";
import {
  decodeCoreCatalog,
  decodeDispatches,
  encodeSplitClientCatalog,
  hydrateBuildersWithExtra,
  type CompactBuildersExtraMap,
  type CompactCoreCatalog,
  type CompactDispatch,
} from "../src/data/compactTypes";
import {
  EXCLUDED_REPOS,
  QUARANTINED_REPOS,
  isExcludedRepo,
} from "../src/data/curation";
import rawDataset from "../src/data/generated.json";
import rawWorkerCatalog from "../src/data/workerCatalog.json";
import type {
  BloodDataset,
  BuilderProfile,
  EcosystemPulse,
  LiveSnapshot,
  ProjectDossierMap,
  StackLayer,
  WorkerCatalog,
} from "../src/data/types";
import {
  buildConstellationGraph,
  buildDependencyGraph,
} from "../src/lib/graphModel";
import { mergeLiveSnapshot } from "../src/lib/liveMerge";
import {
  canPopTrackedDrawerEntry,
  decideProductCloseMode,
  decideProductOpenMode,
} from "../src/lib/productHistory";
import {
  matchesDispatchFacets,
  matchesProjectFacets,
  normalizeStatusFilter,
  parseSearchFacets,
} from "../src/lib/searchFacets";
import workerHandler, { isHtmlPageRequest } from "../worker/index";
import {
  isRecordStale,
  resetMemoryFallbackForTest,
  runLiveSync,
  type WorkerEnv,
} from "../worker/live";
import {
  renderDynamicOgSvgForPath,
  resolveOgMeta,
  resolveSiteOrigin,
} from "../worker/og";

const dataset = rawDataset as BloodDataset;
const workerCatalog = rawWorkerCatalog as WorkerCatalog;
const ROOT = path.resolve(import.meta.dir, "..");

function createFakeKv(initial?: Record<string, string>) {
  const store = new Map<string, string>(Object.entries(initial ?? {}));
  return {
    store,
    kv: {
      async get(key: string, type?: string) {
        const val = store.get(key);
        if (val === undefined) return null;
        return type === "json" ? JSON.parse(val) : val;
      },
      async put(key: string, value: string) {
        store.set(key, value);
      },
      async delete(key: string) {
        store.delete(key);
      },
      async list() {
        return { keys: [], list_complete: true, cacheStatus: null };
      },
      async getWithMetadata() {
        return { value: null, metadata: null, cacheStatus: null };
      },
    } as unknown as KVNamespace,
  };
}

describe("Blood Index dataset integrity & curation hygiene", () => {
  test("contains expected core and community standout repos", () => {
    expect(dataset.projects.length).toBeGreaterThanOrEqual(140);
    expect(dataset.stats.officialProjects).toBeGreaterThanOrEqual(15);
    expect(dataset.builders.length).toBeGreaterThanOrEqual(100);
    expect(dataset.dispatches.length).toBeGreaterThanOrEqual(100);
    expect(dataset.stackLayers.length).toBe(7);

    const slugs = new Set(dataset.projects.map((p) => p.slug));
    for (const required of [
      "blood",
      "batuin",
      "bloodpack",
      "vampyr",
      "bloodless-shave",
      "blood-native",
      "llama-blood",
      "blooddb",
      "batatui",
      "hemoglobin",
      "blade",
      "bloodfetch",
      "blood-mcp",
      "bloodwork",
      "bloody",
      "stlaplus",
      "bloodhouse",
    ]) {
      expect(slugs.has(required)).toBe(true);
    }
  });

  test("contains ZERO excluded false-positive / incidental / stub repositories", () => {
    expect(EXCLUDED_REPOS.size).toBeGreaterThanOrEqual(25);
    for (const p of dataset.projects) {
      expect(isExcludedRepo(p.fullName)).toBe(false);
    }
    for (const p of workerCatalog.projects) {
      expect(isExcludedRepo(p.fullName)).toBe(false);
    }
  });

  test("100% of pages, curated projects, builders, and required static public assets exist", () => {
    for (const page of ["index", "feed", "team", "pulse", "stack", "graph"]) {
      expect(existsSync(path.join(ROOT, "public/og/page", `${page}.png`))).toBe(
        true,
      );
    }
    for (const project of dataset.projects) {
      expect(
        existsSync(
          path.join(ROOT, "public/og/product", `${project.slug}.png`),
        ),
      ).toBe(true);
    }
    for (const builder of dataset.builders) {
      expect(
        existsSync(
          path.join(
            ROOT,
            "public/og/builder",
            `${builder.handle.toLowerCase()}.png`,
          ),
        ),
      ).toBe(true);
    }
    expect(existsSync(path.join(ROOT, "public/favicon.ico"))).toBe(true);
    expect(existsSync(path.join(ROOT, "public/apple-touch-icon.png"))).toBe(
      true,
    );
    expect(existsSync(path.join(ROOT, "public/robots.txt"))).toBe(true);
  });

  test("macro pulse telemetry is populated", () => {
    expect(dataset.pulse.totalTrackedRepos).toBeGreaterThan(3000);
    expect(dataset.pulse.awesomeGrossLoc).toBeGreaterThan(100_000_000);
    expect(dataset.pulse.coreStars).toBeGreaterThan(10_000);
    expect(dataset.pulse.repoCreation.length).toBeGreaterThan(5);
    expect(dataset.pulse.starHistory.length).toBeGreaterThan(20);
    expect(dataset.pulse.coreAreas.length).toBeGreaterThan(4);
    expect(dataset.pulse.topLocRepos.length).toBeGreaterThan(10);
  });
});

describe("Search facets parser and matchers", () => {
  test("parses by:, cat:, target:, is:official, is:live, has:demo without double-setting status", () => {
    const parsed = parseSearchFacets(
      "by:@ananjaemin cat:native target:macos is:official has:demo bundler",
    );
    expect(parsed.by).toBe("ananjaemin");
    expect(parsed.cat).toBe("Native & Mobile");
    expect(parsed.target).toBe("macos");
    expect(parsed.isOfficial).toBe(true);
    expect(parsed.status).toBeNull();
    expect(parsed.hasDemo).toBe(true);
    expect(parsed.text).toBe("bundler");
    expect(parsed.tokens.length).toBe(5);
  });

  test("has:demo matches only projects with a homepage", () => {
    const withDemo = dataset.projects.find((p) => Boolean(p.homepage))!;
    const withoutDemo = dataset.projects.find((p) => !p.homepage)!;
    const facet = parseSearchFacets("has:demo");
    expect(matchesProjectFacets(withDemo, facet)).toBe(true);
    expect(matchesProjectFacets(withoutDemo, facet)).toBe(false);
  });

  test("matches bloodpack via builder and free text", () => {
    const bloodpack = dataset.projects.find((p) => p.slug === "bloodpack")!;
    expect(
      matchesProjectFacets(bloodpack, parseSearchFacets("by:ananjaemin bundler")),
    ).toBe(true);
    expect(
      matchesProjectFacets(bloodpack, parseSearchFacets("by:minpeter")),
    ).toBe(false);
    expect(
      matchesProjectFacets(bloodpack, parseSearchFacets("is:official")),
    ).toBe(false);
  });

  test("matches official core projects and normalizes statuses", () => {
    const blood = dataset.projects.find((p) => p.slug === "blood")!;
    expect(matchesProjectFacets(blood, parseSearchFacets("is:official"))).toBe(
      true,
    );
    expect(normalizeStatusFilter("hot")).toBe("breakout");
    expect(normalizeStatusFilter("labs")).toBe("experimental");
    expect(normalizeStatusFilter("core")).toBe("official");
  });

  test("matches dispatches by builder and summary text", () => {
    const d = dataset.dispatches[0]!;
    expect(
      matchesDispatchFacets(d, parseSearchFacets(`by:${d.builderHandle}`)),
    ).toBe(true);
    expect(matchesDispatchFacets(d, parseSearchFacets("cat:ai"))).toBe(false);
  });
});

describe("Live snapshot merging", () => {
  test("computes star deltas, new releases, newly discovered repos, and blocks excluded repos", () => {
    const bloodpack = dataset.projects.find((p) => p.slug === "bloodpack")!;
    const blood = dataset.projects.find((p) => p.slug === "blood")!;
    const excludedRepo = Array.from(EXCLUDED_REPOS)[0]!;

    const live: LiveSnapshot = {
      version: 1,
      syncedAt: "2026-12-28T12:00:00Z",
      baselineGeneratedAt: dataset.generatedAt,
      topicBloodLangTotal: 1500,
      repos: {
        [bloodpack.fullName.toLowerCase()]: {
          fullName: bloodpack.fullName,
          name: bloodpack.name,
          owner: "ananjaemin",
          stars: bloodpack.stars + 42,
          forks: bloodpack.forks + 3,
          pushedAt: "2026-12-28T11:30:00Z",
          htmlUrl: bloodpack.githubUrl,
          latestRelease: "v0.2.0",
        },
        "anomalyco/blood": {
          fullName: "anomalyco/blood",
          name: "blood",
          owner: "anomalyco",
          stars: blood.stars + 500,
          forks: blood.forks + 20,
          pushedAt: "2026-12-28T11:00:00Z",
          htmlUrl: blood.githubUrl,
          latestRelease: "v0.0.26",
        },
      },
      newRepos: [
        {
          fullName: "someone/fresh-blood-tool",
          name: "fresh-blood-tool",
          owner: "someone",
          stars: 33,
          forks: 2,
          pushedAt: "2026-12-28T10:00:00Z",
          description: "Brand new Blood CLI tool.",
          htmlUrl: "https://github.com/someone/fresh-blood-tool",
        },
        {
          fullName: excludedRepo,
          name: excludedRepo.split("/")[1] || "excluded",
          owner: excludedRepo.split("/")[0] || "nobody",
          stars: 999,
          forks: 10,
          pushedAt: "2026-12-28T10:00:00Z",
          description: "Should be blocked by curation denylist.",
          htmlUrl: `https://github.com/${excludedRepo}`,
        },
      ],
      sources: {
        github: {
          state: "ok",
          checkedAt: "2026-12-28T12:00:00Z",
        },
      },
    };

    const merged = mergeLiveSnapshot(dataset, live);
    expect(merged.liveChangeCount).toBe(3);
    expect(merged.dataset.projects.length).toBe(dataset.projects.length + 1);
    expect(
      merged.dataset.projects.some(
        (p) => p.fullName.toLowerCase() === excludedRepo,
      ),
    ).toBe(false);
    expect(merged.dataset.pulse.coreStars).toBe(blood.stars + 500);
    expect(merged.dataset.pulse.coreLatestRelease).toBe("v0.0.26");
    expect(merged.dataset.pulse.topicBloodLangCount).toBe(1500);

    const updatedBloodpack = merged.dataset.projects.find(
      (p) => p.slug === "bloodpack",
    )!;
    expect(updatedBloodpack.stars).toBe(bloodpack.stars + 42);
    expect(updatedBloodpack.live?.starDelta).toBe(42);
    expect(updatedBloodpack.live?.hasNewRelease).toBe(true);
    expect(updatedBloodpack.latestRelease).toBe("v0.2.0");

    const discovered = merged.dataset.projects.find(
      (p) => p.slug === "fresh-blood-tool",
    )!;
    expect(discovered.live?.isNewlyDiscovered).toBe(true);
    expect(discovered.stackLayer).toBe("toolchain");
  });
});

describe("Constellation graph model", () => {
  test("produces finite coordinates, valid edges, and 7 stack rings", () => {
    const graph = buildConstellationGraph(dataset);
    expect(graph.nodes.length).toBeGreaterThan(240);
    expect(graph.edges.length).toBeGreaterThan(140);
    expect(graph.stackRings.length).toBe(7);

    for (const n of graph.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(Number.isFinite(n.orbitX)).toBe(true);
      expect(Number.isFinite(n.orbitY)).toBe(true);
      expect(n.radius).toBeGreaterThan(0);
    }

    for (const e of graph.edges) {
      expect(graph.nodeById.has(e.source)).toBe(true);
      expect(graph.nodeById.has(e.target)).toBe(true);
    }

    expect(graph.nodeById.has("b:anomalyco")).toBe(true);
    expect(graph.nodeById.has("p:bloodpack")).toBe(true);
  });
});

describe("Product drawer history state machine", () => {
  test("chooses correct open and close transitions", () => {
    expect(
      decideProductOpenMode({
        slug: "bloodpack",
        currentPathSlug: null,
        currentEffectiveSlug: null,
      }),
    ).toEqual({ kind: "query-push", slug: "bloodpack" });

    expect(
      decideProductOpenMode({
        slug: "batuin",
        currentPathSlug: null,
        currentEffectiveSlug: "bloodpack",
      }),
    ).toEqual({ kind: "query-replace", slug: "batuin" });

    expect(
      decideProductOpenMode({
        slug: "batuin",
        currentPathSlug: "bloodpack",
        currentEffectiveSlug: "bloodpack",
      }),
    ).toEqual({ kind: "path-replace", slug: "batuin" });

    expect(
      canPopTrackedDrawerEntry({
        pushedFromIndex: 2,
        currentHistoryIndex: 3,
        pushedPathname: "/",
        currentPathname: "/",
      }),
    ).toBe(true);

    expect(
      decideProductCloseMode({
        currentPathSlug: "bloodpack",
        canPopDrawerHistory: true,
      }),
    ).toEqual({ kind: "path-to-index" });

    expect(
      decideProductCloseMode({
        currentPathSlug: null,
        canPopDrawerHistory: true,
      }),
    ).toEqual({ kind: "history-back" });
  });
});

describe("Worker OG routing, HTML detection, and APIs", () => {
  beforeEach(() => {
    resetMemoryFallbackForTest();
  });

  test("resolves site origins cleanly across internal, local, and public hosts", () => {
    expect(
      resolveSiteOrigin(new URL("https://blood.minpeter.internal/pulse")),
    ).toBe("https://blood.minpeter.internal");
    expect(resolveSiteOrigin(new URL("http://localhost:8801/pulse"))).toBe(
      "http://localhost:8801",
    );
    expect(resolveSiteOrigin(new URL("https://blood.minpeter.com/pulse"))).toBe(
      "https://blood.minpeter.com",
    );
    expect(resolveSiteOrigin(new URL("https://example.org/pulse"))).toBe(
      "https://blood.minpeter.com",
    );
  });

  test("detects HTML routes vs API/asset/OG paths", () => {
    const get = (p: string) =>
      new Request(`https://blood.minpeter.internal${p}`);
    expect(isHtmlPageRequest(get("/"), "/")).toBe(true);
    expect(isHtmlPageRequest(get("/p/bloodpack"), "/p/bloodpack")).toBe(true);
    expect(isHtmlPageRequest(get("/p/llama.blood"), "/p/llama.blood")).toBe(
      true,
    );
    expect(isHtmlPageRequest(get("/pulse"), "/pulse")).toBe(true);
    expect(isHtmlPageRequest(get("/graph"), "/graph")).toBe(true);
    expect(isHtmlPageRequest(get("/api/live"), "/api/live")).toBe(false);
    expect(isHtmlPageRequest(get("/llms.txt"), "/llms.txt")).toBe(false);
    expect(
      isHtmlPageRequest(
        get("/.well-known/agent.json"),
        "/.well-known/agent.json",
      ),
    ).toBe(false);
    expect(
      isHtmlPageRequest(get("/og/page/index.png"), "/og/page/index.png"),
    ).toBe(false);
    expect(
      isHtmlPageRequest(
        get("/assets/brand/blood.svg"),
        "/assets/brand/blood.svg",
      ),
    ).toBe(false);
    expect(
      isHtmlPageRequest(get("/nonexistent.png"), "/nonexistent.png"),
    ).toBe(false);
  });

  test("resolves dynamic OG metadata for routes, projects, live-discovered repos, builders, and malformed slugs", () => {
    const bloodpackMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/p/bloodpack"),
    );
    expect(bloodpackMeta.title).toBe("Bloodpack — BLOOD INDEX");
    expect(bloodpackMeta.image).toBe(
      "https://blood.minpeter.internal/og/product/bloodpack.png",
    );
    expect(bloodpackMeta.type).toBe("article");

    const publicMeta = resolveOgMeta(
      new URL("https://blood.minpeter.com/p/bloodpack"),
    );
    expect(publicMeta.url).toBe("https://blood.minpeter.com/p/bloodpack");
    expect(publicMeta.image).toBe(
      "https://blood.minpeter.com/og/product/bloodpack.png",
    );

    const llamaMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/p/llama-blood"),
    );
    expect(llamaMeta.title).toBe("llama.blood — BLOOD INDEX");

    const queryMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/?product=batuin"),
    );
    expect(queryMeta.title).toBe("Batuin — BLOOD INDEX");

    const builderMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/team?builder=ananjaemin"),
    );
    expect(builderMeta.title).toContain("@ananjaemin");
    expect(builderMeta.image).toBe(
      "https://blood.minpeter.internal/og/builder/ananjaemin.png",
    );

    const pulseMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/pulse"),
    );
    expect(pulseMeta.title).toBe("Ecosystem Pulse — BLOOD INDEX");
    expect(pulseMeta.image).toBe(
      "https://blood.minpeter.internal/og/page/pulse.png",
    );

    // Live-discovered repo must emit .svg (no pre-rendered PNG exists yet)
    const liveWithNew: LiveSnapshot = {
      version: 1,
      syncedAt: "2026-12-28T12:00:00Z",
      baselineGeneratedAt: dataset.generatedAt,
      topicBloodLangTotal: 1500,
      repos: {},
      newRepos: [
        {
          fullName: "newdev/blood-orbit",
          name: "blood-orbit",
          owner: "newdev",
          stars: 21,
          forks: 1,
          pushedAt: "2026-12-28T11:00:00Z",
          description: "Orbital renderer in Blood.",
          htmlUrl: "https://github.com/newdev/blood-orbit",
        },
      ],
      sources: { github: { state: "ok", checkedAt: "2026-12-28T12:00:00Z" } },
    };
    const liveNewMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/p/blood-orbit"),
      liveWithNew,
    );
    expect(liveNewMeta.title).toBe("blood-orbit — BLOOD INDEX");
    expect(liveNewMeta.image).toBe(
      "https://blood.minpeter.internal/og/product/blood-orbit.svg",
    );

    // Malformed percent-encoding must not throw
    const malformedMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/p/%E0%A4%A"),
    );
    expect(malformedMeta.title).toBe("BLOOD INDEX — Everything Built in Blood");
  });

  test("renders live SVG OG cards on demand with dynamic host footer", () => {
    const projectSvg = renderDynamicOgSvgForPath(
      "/og/product/bloodpack.svg",
      null,
      "blood.minpeter.internal",
    );
    expect(projectSvg).toBeTruthy();
    expect(projectSvg).toContain("<svg");
    expect(projectSvg).toContain("bloodpack");
    expect(projectSvg).toContain("blood.minpeter.internal");

    const pageSvg = renderDynamicOgSvgForPath(
      "/og/page/pulse.svg",
      null,
      "blood.minpeter.internal",
    );
    expect(pageSvg).toBeTruthy();
    expect(pageSvg).toContain("Blood Pulse.");
    expect(pageSvg).toContain("blood.minpeter.internal");

    const builderSvg = renderDynamicOgSvgForPath(
      "/og/builder/ananjaemin.svg",
      null,
      "blood.minpeter.internal",
    );
    expect(builderSvg).toBeTruthy();
    expect(builderSvg).toContain("@ANANJAEMIN");
    expect(builderSvg).toContain("Bloodpack");

    expect(renderDynamicOgSvgForPath("/og/product/nonexistent.svg")).toBeNull();
    expect(renderDynamicOgSvgForPath("/og/product/%E0%A4%A.svg")).toBeNull();
  });

  test("Worker endpoints merge live newRepos & stars, reject malformed slugs, and return 404 on missing static extensions", async () => {
    const liveSnapshot: LiveSnapshot = {
      version: 1,
      syncedAt: new Date().toISOString(),
      baselineGeneratedAt: workerCatalog.generatedAt,
      topicBloodLangTotal: 1600,
      repos: {
        "ananjaemin/bloodpack": {
          fullName: "ananjaemin/bloodpack",
          name: "bloodpack",
          owner: "ananjaemin",
          stars: 999,
          forks: 15,
          pushedAt: new Date().toISOString(),
          htmlUrl: "https://github.com/ananjaemin/bloodpack",
          latestRelease: "v9.9.9",
        },
      },
      newRepos: [
        {
          fullName: "livebuilder/blood-fresh-kv",
          name: "blood-fresh-kv",
          owner: "livebuilder",
          stars: 77,
          forks: 4,
          pushedAt: new Date().toISOString(),
          description: "Live-discovered Blood KV store.",
          htmlUrl: "https://github.com/livebuilder/blood-fresh-kv",
        },
      ],
      sources: {
        github: { state: "ok", checkedAt: new Date().toISOString() },
      },
    };

    const { kv } = createFakeKv({
      "blood-index:live:v1": JSON.stringify({
        version: 2,
        snapshot: liveSnapshot,
        etags: {},
      }),
    });

    const fakeEnv: WorkerEnv = {
      LIVE_KV: kv,
      ASSETS: {
        fetch: async (req: Request) => {
          const p = new URL(req.url).pathname;
          if (p === "/nonexistent.png") {
            return new Response("<html>SPA fallback</html>", {
              status: 200,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            });
          }
          return new Response("<html><title>X</title></html>", {
            status: 200,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          });
        },
      } as unknown as Fetcher,
    };
    const fakeCtx = {
      waitUntil() {},
      passThroughOnException() {},
    } as unknown as ExecutionContext;

    const healthRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/api/health"),
      fakeEnv,
      fakeCtx,
    );
    expect(healthRes.status).toBe(200);
    const body = (await healthRes.json()) as {
      ok: boolean;
      service: string;
      indexedProjects: number;
    };
    expect(body.ok).toBe(true);
    expect(body.service).toBe("blood-index");
    expect(body.indexedProjects).toBe(dataset.stats.indexedProjects + 1);

    const svgRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/og/product/blood.svg"),
      fakeEnv,
      fakeCtx,
    );
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get("content-type")).toContain("image/svg+xml");
    const svgText = await svgRes.text();
    expect(svgText).toContain("blood.minpeter.internal");

    const llmsRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/llms.txt"),
      fakeEnv,
      fakeCtx,
    );
    expect(llmsRes.status).toBe(200);
    const llmsText = await llmsRes.text();
    expect(llmsText.startsWith("# BLOOD INDEX")).toBe(true);
    expect(llmsText).toContain("https://blood.minpeter.internal/api/projects");
    expect(llmsText).not.toContain("curl -k");

    const agentRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/.well-known/agent.json"),
      fakeEnv,
      fakeCtx,
    );
    expect(agentRes.status).toBe(200);
    const agentDoc = (await agentRes.json()) as {
      id: string;
      base_url: string;
      stats: { indexed_projects: number; builders: number };
      capabilities: Record<string, boolean>;
      endpoints: unknown[];
    };
    expect(agentDoc.id).toBe("blood");
    expect(agentDoc.base_url).toBe("https://blood.minpeter.internal");
    expect(agentDoc.stats.indexed_projects).toBe(
      dataset.stats.indexedProjects + 1,
    );
    expect(agentDoc.stats.builders).toBe(dataset.stats.buildersCount + 1);
    expect(agentDoc.capabilities.read_only).toBe(true);

    // /api/projects merges live newRepos and live stars
    const projRes = await workerHandler.fetch(
      new Request(
        "https://blood.minpeter.internal/api/projects?q=blood-fresh-kv",
      ),
      fakeEnv,
      fakeCtx,
    );
    expect(projRes.status).toBe(200);
    const projDoc = (await projRes.json()) as {
      total: number;
      projects: Array<{ slug: string; stars: number }>;
    };
    expect(projDoc.total).toBe(1);
    expect(projDoc.projects[0]?.slug).toBe("blood-fresh-kv");

    // /api/projects/:slug serves live-discovered repo and updated stars
    const singleLiveRes = await workerHandler.fetch(
      new Request(
        "https://blood.minpeter.internal/api/projects/blood-fresh-kv",
      ),
      fakeEnv,
      fakeCtx,
    );
    expect(singleLiveRes.status).toBe(200);

    const singleUpdatedRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/api/projects/bloodpack"),
      fakeEnv,
      fakeCtx,
    );
    const singleUpdated = (await singleUpdatedRes.json()) as {
      stars: number;
      latestRelease: string;
    };
    expect(singleUpdated.stars).toBeGreaterThanOrEqual(999);
    expect(singleUpdated.latestRelease).toBe("v9.9.9");

    // Malformed percent-encoding returns 400 (does not throw)
    const malformedRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/api/projects/%E0%A4%A"),
      fakeEnv,
      fakeCtx,
    );
    expect(malformedRes.status).toBe(400);

    // /api/builders merges live-discovered builder & updated star totals
    const buildersRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/api/builders?q=livebuilder"),
      fakeEnv,
      fakeCtx,
    );
    expect(buildersRes.status).toBe(200);
    const buildersDoc = (await buildersRes.json()) as {
      total: number;
      builders: Array<{ handle: string; totalStars: number }>;
    };
    expect(buildersDoc.total).toBe(1);
    expect(buildersDoc.builders[0]?.handle).toBe("livebuilder");
    expect(buildersDoc.builders[0]?.totalStars).toBe(77);

    const publicLlmsRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/llms.txt"),
      fakeEnv,
      fakeCtx,
    );
    expect(publicLlmsRes.status).toBe(200);
    const publicLlmsText = await publicLlmsRes.text();
    expect(publicLlmsText).toContain("https://blood.minpeter.com/api/projects");
    expect(publicLlmsText).toContain("public read-only service");
    expect(publicLlmsText).not.toContain("minpeter.internal");

    const publicAgentRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/.well-known/agent.json"),
      fakeEnv,
      fakeCtx,
    );
    expect(publicAgentRes.status).toBe(200);
    const publicAgentDoc = (await publicAgentRes.json()) as {
      base_url: string;
      auth: string;
    };
    expect(publicAgentDoc.base_url).toBe("https://blood.minpeter.com");
    expect(publicAgentDoc.auth).toBe("none (public read-only)");

    const missingPngRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/nonexistent.png"),
      fakeEnv,
      fakeCtx,
    );
    expect(missingPngRes.status).toBe(404);
  });

  test("cold-start degraded sync does not pin KV, and stale degraded record expires quickly", async () => {
    const { kv, store } = createFakeKv();
    const fakeEnv: WorkerEnv = {
      LIVE_KV: kv,
      ASSETS: {
        fetch: async () => new Response("ok"),
      } as unknown as Fetcher,
    };

    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response("rate limited", { status: 403 })) as typeof fetch;

    try {
      const snap = await runLiveSync(fakeEnv, null, null);
      expect(snap.sources.github.state).toBe("degraded");
      expect(store.size).toBe(0);
    } finally {
      globalThis.fetch = origFetch;
    }

    const sixMinsAgo = new Date(Date.now() - 6 * 60 * 1000).toISOString();
    expect(
      isRecordStale({
        version: 1,
        syncedAt: sixMinsAgo,
        baselineGeneratedAt: workerCatalog.generatedAt,
        topicBloodLangTotal: null,
        repos: {},
        newRepos: [],
        sources: { github: { state: "degraded", checkedAt: sixMinsAgo } },
      }),
    ).toBe(true);
    expect(
      isRecordStale({
        version: 1,
        syncedAt: sixMinsAgo,
        baselineGeneratedAt: workerCatalog.generatedAt,
        topicBloodLangTotal: null,
        repos: {},
        newRepos: [],
        sources: { github: { state: "ok", checkedAt: sixMinsAgo } },
      }),
    ).toBe(false);
  });

  test("sets immutable Cache-Control headers for /chunks/* and /fonts/* assets", async () => {
    const { kv } = createFakeKv();
    const fakeEnv: WorkerEnv = {
      LIVE_KV: kv,
      ASSETS: {
        fetch: async (req: Request) => {
          const p = new URL(req.url).pathname;
          if (p.endsWith(".woff2")) {
            return new Response(new Uint8Array([1, 2, 3]), {
              status: 200,
              headers: { "Content-Type": "font/woff2" },
            });
          }
          return new Response("export {};", {
            status: 200,
            headers: { "Content-Type": "application/javascript" },
          });
        },
      } as unknown as Fetcher,
    };
    const fakeCtx = {
      waitUntil() {},
      passThroughOnException() {},
    } as unknown as ExecutionContext;

    const chunkRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/chunks/index-test.js"),
      fakeEnv,
      fakeCtx,
    );
    expect(chunkRes.status).toBe(200);
    expect(chunkRes.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );

    const fontRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/fonts/inter-latin.woff2"),
      fakeEnv,
      fakeCtx,
    );
    expect(fontRes.status).toBe(200);
    expect(fontRes.headers.get("cache-control")).toBe(
      "public, max-age=31536000, immutable",
    );
  });
});

describe("Compact split client catalog & zero-dependency live store", () => {
  test("losslessly round-trips generated.json across all 5 client chunks", () => {
    const encoded = encodeSplitClientCatalog(dataset);
    const decoded = decodeCoreCatalog(encoded.core);
    const fullBuilders = hydrateBuildersWithExtra(
      decoded.dataset.builders,
      encoded.buildersExtra,
    );
    const builderMap = new Map<string, BuilderProfile>();
    for (const b of fullBuilders) builderMap.set(b.handle.toLowerCase(), b);
    const decodedDispatches = decodeDispatches(encoded.dispatches, builderMap);

    expect(decoded.dataset.generatedAt).toBe(dataset.generatedAt);
    expect(decoded.dataset.asOfDate).toBe(dataset.asOfDate);
    expect(decoded.dataset.stats).toEqual(dataset.stats);
    expect(decoded.stackLayersCount).toBe(dataset.stackLayers.length);

    // Every UI-used project field including verbatim template-unpacked highlights
    expect(decoded.dataset.projects.length).toBe(dataset.projects.length);
    for (let i = 0; i < dataset.projects.length; i++) {
      const orig = dataset.projects[i]!;
      const hyd = decoded.dataset.projects[i]!;
      expect(hyd.slug).toBe(orig.slug);
      expect(hyd.fullName).toBe(orig.fullName);
      expect(hyd.name).toBe(orig.name);
      expect(hyd.tagline).toBe(orig.tagline);
      expect(hyd.description).toBe(orig.description);
      expect(hyd.category).toBe(orig.category);
      expect(hyd.status).toBe(orig.status);
      expect(Boolean(hyd.featured)).toBe(Boolean(orig.featured));
      expect(Boolean(hyd.official)).toBe(Boolean(orig.official));
      expect(hyd.stars).toBe(orig.stars);
      expect(hyd.forks).toBe(orig.forks);
      expect(hyd.bloodLoc).toBe(orig.bloodLoc);
      expect(hyd.bloodShare).toBe(orig.bloodShare);
      expect(hyd.latestRelease).toBe(orig.latestRelease);
      expect(hyd.pushedAt).toBe(orig.pushedAt);
      expect(hyd.homepage).toBe(orig.homepage);
      expect(hyd.githubUrl).toBe(orig.githubUrl);
      expect(hyd.builders).toEqual(orig.builders);
      expect(hyd.highlights).toEqual(orig.highlights);
      expect(hyd.topics).toEqual(orig.topics);
      expect(hyd.stackLayer).toBe(orig.stackLayer);
      expect(hyd.targets).toEqual(orig.targets);
    }

    // Builders + extra metadata + per-builder dispatch counts match 100%
    expect(fullBuilders).toEqual(dataset.builders);
    const expectedCounts = new Map<string, number>();
    for (const d of dataset.dispatches) {
      const k = d.builderHandle.toLowerCase();
      expectedCounts.set(k, (expectedCounts.get(k) || 0) + 1);
    }
    expect(decoded.dispatchCountByBuilder).toEqual(expectedCounts);

    // Dispatches, pulse, stack layers match 100%
    expect(decodedDispatches).toEqual(dataset.dispatches);
    expect(encoded.pulse).toEqual(dataset.pulse);
    expect(encoded.stack).toEqual(dataset.stackLayers);
  });

  test("on-disk src/data/client/*.json artifacts stay in sync with generated.json", () => {
    const decoded = decodeCoreCatalog(rawClientCore as CompactCoreCatalog);
    const builders = hydrateBuildersWithExtra(
      decoded.dataset.builders,
      rawClientBuildersExtra as CompactBuildersExtraMap,
    );
    const builderMap = new Map<string, BuilderProfile>();
    for (const b of builders) builderMap.set(b.handle.toLowerCase(), b);
    const dispatches = decodeDispatches(
      rawClientDispatches as CompactDispatch[],
      builderMap,
    );

    expect(decoded.dataset.projects.length).toBe(dataset.projects.length);
    expect(builders).toEqual(dataset.builders);
    expect(dispatches).toEqual(dataset.dispatches);
    expect(rawClientPulse as EcosystemPulse).toEqual(dataset.pulse);
    expect(rawClientStack as StackLayer[]).toEqual(dataset.stackLayers);
  });

  test("ensureLiveSnapshot deduplicates concurrent fetches and honors TTL", async () => {
    resetLiveStoreForTest();
    let fetchCount = 0;
    const origFetch = globalThis.fetch;
    globalThis.fetch = (async () => {
      fetchCount++;
      return new Response(
        JSON.stringify({
          version: 1,
          syncedAt: "2026-12-28T12:00:00Z",
          baselineGeneratedAt: dataset.generatedAt,
          topicBloodLangTotal: 1600,
          repos: {},
          newRepos: [],
          sources: {
            github: { state: "ok", checkedAt: "2026-12-28T12:00:00Z" },
          },
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }) as typeof fetch;

    try {
      const now = Date.now();
      const [a, b] = await Promise.all([
        ensureLiveSnapshot(now),
        ensureLiveSnapshot(now),
      ]);
      expect(fetchCount).toBe(1);
      expect(a?.syncedAt).toBe("2026-12-28T12:00:00Z");
      expect(b?.syncedAt).toBe("2026-12-28T12:00:00Z");

      // Within 5m TTL should not refetch
      await ensureLiveSnapshot(now + 60_000);
      expect(fetchCount).toBe(1);

      // Past 5m TTL should refetch
      await ensureLiveSnapshot(now + 6 * 60_000);
      expect(fetchCount).toBe(2);
    } finally {
      globalThis.fetch = origFetch;
      resetLiveStoreForTest();
    }
  });

  test("self-hosted font subsets exist, immutable headers cover /fonts/*, and built index.html enforces chunk isolation", () => {
    for (const font of [
      "inter-latin.woff2",
      "ibm-plex-mono-400-latin.woff2",
      "ibm-plex-mono-500-latin.woff2",
    ]) {
      expect(existsSync(path.join(ROOT, "public/fonts", font))).toBe(true);
    }

    const headersFile = readFileSync(path.join(ROOT, "public/_headers"), "utf8");
    expect(headersFile).toContain("/chunks/*");
    expect(headersFile).toContain("/fonts/*");
    expect(headersFile).toContain("Cache-Control: public, max-age=31536000, immutable");

    const sourceHtml = readFileSync(path.join(ROOT, "index.html"), "utf8");
    expect(sourceHtml).toContain('href="/fonts/ibm-plex-mono-400-latin.woff2"');
    expect(sourceHtml).toContain('href="/fonts/ibm-plex-mono-500-latin.woff2"');
    expect(sourceHtml).not.toContain("fonts.googleapis.com");

    const builtHtmlPath = path.join(
      ROOT,
      ".cloudflare/output/v1/workers/default/assets/index.html",
    );
    if (existsSync(builtHtmlPath)) {
      const html = readFileSync(builtHtmlPath, "utf8");
      expect(html).not.toContain("fonts.googleapis.com");
      expect(html).not.toContain("vendor-tanstack-query");
      expect(html).not.toContain("vendor-tanstack-table");
      expect(html).not.toContain("blood-data-dispatches");
      expect(html).not.toContain("blood-data-builders");
      expect(html).not.toContain("blood-data-pulse");
      expect(html).not.toContain("blood-data-stack");
      expect(html).not.toContain("blood-data-dossiers");
      expect(html).not.toContain("GraphPage");
      expect(html).not.toContain("PulsePage");
      expect(html).not.toContain("CommandPalette");
      expect(html).not.toContain("ProjectDrawer");
    }
  });
});

describe("50-Scout Synthesis Prototypes (P0–P3)", () => {
  test("P0: quarantine blocks homonyms and 4M-LOC compiler clones, while Tier-1 gems & dossiers are present", () => {
    expect(QUARANTINED_REPOS.size).toBeGreaterThanOrEqual(10);
    for (const bad of [
      "jkindrix/blood",
      "jekyllgrim/beautiful-doom",
      "anomalyco/tear",
      "helms-ai/ferro",
      "xray55/blood",
    ]) {
      expect(isExcludedRepo(bad)).toBe(true);
      expect(
        dataset.projects.some((p) => p.fullName.toLowerCase() === bad),
      ).toBe(false);
    }

    const slugs = new Set(dataset.projects.map((p) => p.slug));
    for (const gem of [
      "blood-browser",
      "bloodql",
      "bloodui",
      "flowscope",
      "dora",
      "kicad-blood",
      "basalt",
      "systole",
      "raylib-blood-bindings",
      "setup-blood",
    ]) {
      expect(slugs.has(gem)).toBe(true);
    }

    const dossiers = rawClientDossiers as ProjectDossierMap;
    expect(Object.keys(dossiers).length).toBeGreaterThan(120);
    expect(dossiers["blood-browser"]?.bwSharedLines).toBeGreaterThan(200_000);
    expect(dossiers["raylib-blood-bindings"]?.ffiSymbols).toBeGreaterThan(500);
    expect(dossiers["batuin"]?.caps).toContain("Fs");
  });

  test("P0/P1: Worker fixes slug collisions, llama.blood shadowing, /mcp 404, /?project= 301, feeds, badges, OpenAPI, ETag & CORS", async () => {
    const liveSnapshot: LiveSnapshot = {
      version: 1,
      syncedAt: new Date().toISOString(),
      baselineGeneratedAt: workerCatalog.generatedAt,
      topicBloodLangTotal: 1700,
      repos: {},
      newRepos: [
        // Bare name collides with existing slug "clot" -> must fall back to owner-name slug instead of dropping!
        {
          fullName: "otherbuilder/clot",
          name: "clot",
          owner: "otherbuilder",
          stars: 19,
          forks: 1,
          pushedAt: new Date().toISOString(),
          description: "Second clot repository testing collision fallback.",
          htmlUrl: "https://github.com/otherbuilder/clot",
        },
      ],
      sources: { github: { state: "ok", checkedAt: new Date().toISOString() } },
    };

    const { kv } = createFakeKv({
      "blood-index:live:v1": JSON.stringify({
        version: 2,
        snapshot: liveSnapshot,
        etags: {},
      }),
    });
    const fakeEnv: WorkerEnv = {
      LIVE_KV: kv,
      ASSETS: {
        fetch: async () =>
          new Response(
            '<html><head><title>BLOOD INDEX</title><meta name="description" content="" /><meta property="og:title" content="" /><meta property="og:description" content="" /><meta property="og:image" content="" /><meta property="og:image:alt" content="" /><meta property="og:url" content="" /><meta property="og:type" content="" /><meta name="twitter:card" content="" /><meta name="twitter:title" content="" /><meta name="twitter:description" content="" /><meta name="twitter:image" content="" /><meta name="twitter:image:alt" content="" /><link rel="canonical" href="" /></head><body><div id="root"></div></body></html>',
            { status: 200, headers: { "Content-Type": "text/html; charset=utf-8" } },
          ),
      } as unknown as Fetcher,
    };
    const fakeCtx = {
      waitUntil() {},
      passThroughOnException() {},
    } as unknown as ExecutionContext;

    // Collision fallback preserved otherbuilder/clot under slug "otherbuilder-clot"
    const colRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/projects/otherbuilder-clot"),
      fakeEnv,
      fakeCtx,
    );
    expect(colRes.status).toBe(200);
    const colDoc = (await colRes.json()) as { fullName: string; slug: string };
    expect(colDoc.fullName).toBe("otherbuilder/clot");

    // llama.blood slug lookup resolves Traves-Theberge/llama.blood without being shadowed by Heman10x-NGU/llama.blood (slug: llama-blood)
    const travesRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/projects/llama.blood"),
      fakeEnv,
      fakeCtx,
    );
    expect(travesRes.status).toBe(200);
    const travesDoc = (await travesRes.json()) as { fullName: string; slug: string };
    expect(travesDoc.slug).toBe("llama.blood");
    expect(travesDoc.fullName).toBe("Traves-Theberge/llama.blood");

    // /mcp returns clean JSON 404 (never SPA HTML)
    const mcpRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/mcp"),
      fakeEnv,
      fakeCtx,
    );
    expect(mcpRes.status).toBe(404);
    expect(mcpRes.headers.get("content-type")).toContain("application/json");

    // /?project=anomalyco/blood 301 canonical redirect to /p/blood
    const redirRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/?project=anomalyco/blood"),
      fakeEnv,
      fakeCtx,
    );
    expect(redirRes.status).toBe(301);
    expect(redirRes.headers.get("location")).toBe(
      "https://blood.minpeter.com/p/blood",
    );

    // RSS 2.0, JSON Feed 1.1, Sitemap XML, OpenAPI 3.1, llms-full.txt
    const rssRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/feed.xml"),
      fakeEnv,
      fakeCtx,
    );
    expect(rssRes.status).toBe(200);
    expect(rssRes.headers.get("content-type")).toContain("application/rss+xml");
    const rssBody = await rssRes.text();
    expect(rssBody).toContain("<rss version=\"2.0\"");
    expect(rssBody).toContain("<item>");

    const jsonFeedRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/feed.json"),
      fakeEnv,
      fakeCtx,
    );
    expect(jsonFeedRes.status).toBe(200);
    const jsonFeed = (await jsonFeedRes.json()) as { version: string; items: unknown[] };
    expect(jsonFeed.version).toBe("https://jsonfeed.org/version/1.1");
    expect(jsonFeed.items.length).toBeGreaterThan(10);

    const sitemapRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/sitemap.xml"),
      fakeEnv,
      fakeCtx,
    );
    expect(sitemapRes.status).toBe(200);
    const sitemapXml = await sitemapRes.text();
    expect(sitemapXml).toContain("<urlset");
    expect(sitemapXml).toContain("https://blood.minpeter.com/p/blood-browser");

    const openApiRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/openapi.json"),
      fakeEnv,
      fakeCtx,
    );
    expect(openApiRes.status).toBe(200);
    const openApi = (await openApiRes.json()) as { openapi: string; paths: Record<string, unknown> };
    expect(openApi.openapi).toBe("3.1.0");
    expect(openApi.paths["/api/search"]).toBeDefined();

    const llmsFullRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/llms-full.txt"),
      fakeEnv,
      fakeCtx,
    );
    expect(llmsFullRes.status).toBe(200);
    const llmsFull = await llmsFullRes.text();
    expect(llmsFull).toContain("anomalyco/blood");
    expect(llmsFull).toContain("blood-browser");

    // SVG badges (ecosystem & repo)
    const ecoBadge = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/badge/ecosystem.svg"),
      fakeEnv,
      fakeCtx,
    );
    expect(ecoBadge.status).toBe(200);
    expect(ecoBadge.headers.get("content-type")).toContain("image/svg+xml");
    expect(await ecoBadge.text()).toContain("BLOOD INDEX");

    const repoBadge = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/badge/anomalyco/blood.svg"),
      fakeEnv,
      fakeCtx,
    );
    expect(repoBadge.status).toBe(200);
    expect(await repoBadge.text()).toContain("CORE");

    // /api/search compact mode + ETag 304 + CORS OPTIONS
    const searchRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/search?q=blood&sort=loc&fields=compact&limit=5"),
      fakeEnv,
      fakeCtx,
    );
    expect(searchRes.status).toBe(200);
    expect(searchRes.headers.get("access-control-allow-origin")).toBe("*");
    const etag = searchRes.headers.get("etag");
    expect(etag).toBeTruthy();

    const notModRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/search?q=blood&sort=loc&fields=compact&limit=5", {
        headers: { "If-None-Match": etag! },
      }),
      fakeEnv,
      fakeCtx,
    );
    expect(notModRes.status).toBe(304);

    const optRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/projects", { method: "OPTIONS" }),
      fakeEnv,
      fakeCtx,
    );
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("access-control-allow-origin")).toBe("*");
    expect(optRes.headers.get("access-control-max-age")).toBe("86400");

    // /api/projects/:slug dossier + purity telemetry and /api/health securityAudit
    const browserRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/projects/blood-browser"),
      fakeEnv,
      fakeCtx,
    );
    expect(browserRes.status).toBe(200);
    const browserBody = (await browserRes.json()) as {
      slug: string;
      dossier: { bwUniqueLines: number | null; bwUniqueRatio: number | null } | null;
    };
    expect(browserBody.slug).toBe("blood-browser");
    expect(browserBody.dossier).not.toBeNull();
    expect(browserBody.dossier!.bwUniqueLines).toBeGreaterThan(0);
    expect(browserBody.dossier!.bwUniqueRatio).toBeLessThan(0.1);

    const healthRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/health"),
      fakeEnv,
      fakeCtx,
    );
    expect(healthRes.status).toBe(200);
    const healthBody = (await healthRes.json()) as {
      securityAudit: {
        totalDossiers: number;
        totalPinned: number;
        preV0023Count: number;
        preV0023Pct: number;
      };
    };
    expect(healthBody.securityAudit.totalDossiers).toBeGreaterThan(100);
    expect(healthBody.securityAudit.totalPinned).toBeGreaterThan(50);
    expect(healthBody.securityAudit.preV0023Count).toBeGreaterThan(0);

    // /mcp and /mcp/* return clean JSON 404 rather than SPA HTML
    for (const mcpPath of ["/mcp", "/mcp/", "/mcp/sse"]) {
      const mcpRes = await workerHandler.fetch(
        new Request(`https://blood.minpeter.com${mcpPath}`),
        fakeEnv,
        fakeCtx,
      );
      expect(mcpRes.status).toBe(404);
      expect(mcpRes.headers.get("content-type")).toContain("application/json");
    }

    // cloudflare.config.ts runWorkerFirst covers every Worker-handled path
    const cfConfigSrc = readFileSync(
      path.join(process.cwd(), "cloudflare.config.ts"),
      "utf8",
    );
    for (const route of [
      "/table",
      "/feed.xml",
      "/feed.json",
      "/sitemap.xml",
      "/openapi.json",
      "/llms-full.txt",
      "/badge/*",
      "/mcp",
      "/mcp/*",
    ]) {
      expect(cfConfigSrc).toContain(`"${route}"`);
    }
  });

  test("P3: Dependency graph lens builds finite package.blood pkg/* and .Git hubs", () => {
    const dossiers = rawClientDossiers as ProjectDossierMap;
    const depGraph = buildDependencyGraph(dataset, dossiers);
    expect(depGraph.nodes.length).toBeGreaterThan(80);
    expect(depGraph.edges.length).toBeGreaterThan(100);
    expect(depGraph.nodeById.has("pkg:ui")).toBe(true);
    expect(depGraph.nodeById.has("pkg:http")).toBe(true);
    for (const n of depGraph.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(Number.isFinite(n.orbitX)).toBe(true);
      expect(Number.isFinite(n.orbitY)).toBe(true);
    }
  });
});
