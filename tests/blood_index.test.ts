import { describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import path from "node:path";
import rawDataset from "../src/data/generated.json";
import type { BloodDataset, LiveSnapshot } from "../src/data/types";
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
import { renderDynamicOgSvgForPath, resolveOgMeta } from "../worker/og";

const dataset = rawDataset as BloodDataset;
const ROOT = path.resolve(import.meta.dir, "..");

describe("Blood Index dataset integrity", () => {
  test("contains expected core and community standout repos", () => {
    expect(dataset.projects.length).toBeGreaterThanOrEqual(130);
    expect(dataset.stats.officialProjects).toBeGreaterThanOrEqual(15);
    expect(dataset.builders.length).toBeGreaterThanOrEqual(80);
    expect(dataset.dispatches.length).toBeGreaterThanOrEqual(50);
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
    ]) {
      expect(slugs.has(required)).toBe(true);
    }
  });

  test("pre-rendered OG PNGs exist for all 6 pages and key projects", () => {
    for (const page of ["index", "feed", "team", "pulse", "stack", "graph"]) {
      expect(existsSync(path.join(ROOT, "public/og/page", `${page}.png`))).toBe(
        true,
      );
    }
    for (const slug of ["blood", "batuin", "bloodpack", "blood-native"]) {
      expect(
        existsSync(path.join(ROOT, "public/og/product", `${slug}.png`)),
      ).toBe(true);
    }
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
  test("parses by:, cat:, target:, is:official, is:live, has:demo", () => {
    const parsed = parseSearchFacets(
      "by:@ananjaemin cat:native target:macos is:official has:demo bundler",
    );
    expect(parsed.by).toBe("ananjaemin");
    expect(parsed.cat).toBe("Native & Mobile");
    expect(parsed.target).toBe("macos");
    expect(parsed.isOfficial).toBe(true);
    expect(parsed.hasDemo).toBe(true);
    expect(parsed.text).toBe("bundler");
    expect(parsed.tokens.length).toBe(5);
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
    expect(
      matchesDispatchFacets(d, parseSearchFacets("cat:ai")),
    ).toBe(false);
  });
});

describe("Live snapshot merging", () => {
  test("computes star deltas, new releases, and newly discovered repos", () => {
    const bloodpack = dataset.projects.find((p) => p.slug === "bloodpack")!;
    const blood = dataset.projects.find((p) => p.slug === "blood")!;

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
    expect(graph.nodes.length).toBeGreaterThan(200);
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

describe("Worker OG routing and HTML detection", () => {
  test("detects HTML routes vs API/asset/OG paths", () => {
    const get = (p: string) => new Request(`https://blood.minpeter.com${p}`);
    expect(isHtmlPageRequest(get("/"), "/")).toBe(true);
    expect(isHtmlPageRequest(get("/p/bloodpack"), "/p/bloodpack")).toBe(true);
    expect(isHtmlPageRequest(get("/p/llama.blood"), "/p/llama.blood")).toBe(true);
    expect(isHtmlPageRequest(get("/pulse"), "/pulse")).toBe(true);
    expect(isHtmlPageRequest(get("/graph"), "/graph")).toBe(true);
    expect(isHtmlPageRequest(get("/api/live"), "/api/live")).toBe(false);
    expect(isHtmlPageRequest(get("/llms.txt"), "/llms.txt")).toBe(false);
    expect(
      isHtmlPageRequest(get("/.well-known/agent.json"), "/.well-known/agent.json"),
    ).toBe(false);
    expect(isHtmlPageRequest(get("/og/page/index.png"), "/og/page/index.png")).toBe(
      false,
    );
    expect(isHtmlPageRequest(get("/assets/brand/blood.svg"), "/assets/brand/blood.svg")).toBe(
      false,
    );
  });

  test("resolves dynamic OG metadata for routes, projects, and builders", () => {
    const bloodpackMeta = resolveOgMeta(
      new URL("https://blood.minpeter.com/p/bloodpack"),
    );
    expect(bloodpackMeta.title).toBe("Bloodpack — BLOOD INDEX");
    expect(bloodpackMeta.image).toBe(
      "https://blood.minpeter.com/og/product/bloodpack.png",
    );
    expect(bloodpackMeta.type).toBe("article");

    const llamaMeta = resolveOgMeta(
      new URL("https://blood.minpeter.com/p/llama-blood"),
    );
    expect(llamaMeta.title).toBe("llama.blood — BLOOD INDEX");

    const queryMeta = resolveOgMeta(
      new URL("https://blood.minpeter.com/?product=batuin"),
    );
    expect(queryMeta.title).toBe("Batuin — BLOOD INDEX");

    const builderMeta = resolveOgMeta(
      new URL("https://blood.minpeter.com/team?builder=ananjaemin"),
    );
    expect(builderMeta.title).toContain("@ananjaemin");
    expect(builderMeta.image).toBe(
      "https://blood.minpeter.com/og/builder/ananjaemin.png",
    );

    const pulseMeta = resolveOgMeta(
      new URL("https://blood.minpeter.com/pulse"),
    );
    expect(pulseMeta.title).toBe("Ecosystem Pulse — BLOOD INDEX");
    expect(pulseMeta.image).toBe(
      "https://blood.minpeter.com/og/page/pulse.png",
    );

    const internalMeta = resolveOgMeta(
      new URL("https://blood.minpeter.internal/p/bloodpack"),
    );
    expect(internalMeta.url).toBe("https://blood.minpeter.internal/p/bloodpack");
    expect(internalMeta.image).toBe(
      "https://blood.minpeter.internal/og/product/bloodpack.png",
    );
  });

  test("renders live SVG OG cards on demand", () => {
    const projectSvg = renderDynamicOgSvgForPath("/og/product/bloodpack.svg");
    expect(projectSvg).toBeTruthy();
    expect(projectSvg).toContain("<svg");
    expect(projectSvg).toContain("bloodpack");

    const pageSvg = renderDynamicOgSvgForPath("/og/page/pulse.svg");
    expect(pageSvg).toBeTruthy();
    expect(pageSvg).toContain("Blood Pulse.");

    const builderSvg = renderDynamicOgSvgForPath("/og/builder/ananjaemin.svg");
    expect(builderSvg).toBeTruthy();
    expect(builderSvg).toContain("@ANANJAEMIN");
    expect(builderSvg).toContain("Bloodpack");

    expect(renderDynamicOgSvgForPath("/og/product/nonexistent.svg")).toBeNull();
  });

  test("Worker /api/health and /og/*.svg respond with 200", async () => {
    const fakeEnv = {
      ASSETS: {
        fetch: async () => new Response("<html></html>", { status: 200 }),
      } as unknown as Fetcher,
    };
    const fakeCtx = {
      waitUntil() {},
      passThroughOnException() {},
    } as unknown as ExecutionContext;

    const healthRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/api/health"),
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
    expect(body.indexedProjects).toBe(dataset.stats.indexedProjects);

    const svgRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.com/og/product/blood.svg"),
      fakeEnv,
      fakeCtx,
    );
    expect(svgRes.status).toBe(200);
    expect(svgRes.headers.get("content-type")).toContain("image/svg+xml");

    const llmsRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/llms.txt"),
      fakeEnv,
      fakeCtx,
    );
    expect(llmsRes.status).toBe(200);
    expect(llmsRes.headers.get("content-type")).toContain("text/plain");
    const llmsText = await llmsRes.text();
    expect(llmsText.startsWith("# BLOOD INDEX")).toBe(true);
    expect(llmsText).toContain("https://blood.minpeter.internal/api/projects");
    expect(llmsText).not.toContain("curl -k");

    const llmsHead = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/llms.txt", { method: "HEAD" }),
      fakeEnv,
      fakeCtx,
    );
    expect(llmsHead.status).toBe(200);

    const agentRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/.well-known/agent.json"),
      fakeEnv,
      fakeCtx,
    );
    expect(agentRes.status).toBe(200);
    const agentDoc = (await agentRes.json()) as {
      id: string;
      base_url: string;
      capabilities: Record<string, boolean>;
      endpoints: unknown[];
    };
    expect(agentDoc.id).toBe("blood");
    expect(agentDoc.base_url).toBe("https://blood.minpeter.internal");
    expect(agentDoc.capabilities.read_only).toBe(true);
    expect(agentDoc.endpoints.length).toBeGreaterThanOrEqual(5);

    const agentHead = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/.well-known/agent.json", {
        method: "HEAD",
      }),
      fakeEnv,
      fakeCtx,
    );
    expect(agentHead.status).toBe(200);

    const projRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/api/projects?builder=ananjaemin"),
      fakeEnv,
      fakeCtx,
    );
    expect(projRes.status).toBe(200);
    const projDoc = (await projRes.json()) as {
      total: number;
      projects: Array<{ slug: string }>;
    };
    expect(projDoc.total).toBeGreaterThanOrEqual(1);
    expect(projDoc.projects.some((p) => p.slug === "bloodpack")).toBe(true);

    const singleRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/api/projects/bloodpack"),
      fakeEnv,
      fakeCtx,
    );
    expect(singleRes.status).toBe(200);

    const buildersRes = await workerHandler.fetch(
      new Request("https://blood.minpeter.internal/api/builders?q=minpeter"),
      fakeEnv,
      fakeCtx,
    );
    expect(buildersRes.status).toBe(200);
    const buildersDoc = (await buildersRes.json()) as { total: number };
    expect(buildersDoc.total).toBeGreaterThanOrEqual(1);
  });
});
