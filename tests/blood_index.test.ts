import { beforeEach, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import { EXCLUDED_REPOS, isExcludedRepo } from "../src/data/curation";
import rawDataset from "../src/data/generated.json";
import rawWorkerCatalog from "../src/data/workerCatalog.json";
import type {
  BloodDataset,
  LiveSnapshot,
  WorkerCatalog,
} from "../src/data/types";
import { buildConstellationGraph } from "../src/lib/graphModel";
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
      "https://blood.minpeter.internal",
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

    // Missing static file extension returns real HTTP 404 (not 200 SPA HTML)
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
});
