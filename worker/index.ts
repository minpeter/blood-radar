import dossiersJson from "../src/data/client/dossiers.json";
import { isExcludedRepo } from "../src/data/curation";
import type {
  LiveSnapshot,
  ProjectDossierMap,
  WorkerCatalogBuilder,
  WorkerCatalogProject,
} from "../src/data/types";
import { renderEcosystemBadgeSvg, renderProjectBadgeSvg } from "./badges";
import { renderJsonFeed, renderRssFeed, renderSitemapXml } from "./feeds";
import {
  buildBaselineSnapshot,
  getLiveSnapshot,
  readCachedRecord,
  readCachedSnapshotWithSwr,
  runLiveSync,
  workerCatalog,
  type WorkerEnv,
} from "./live";
import {
  findProjectByIdentifier,
  renderDynamicOgSvgForPath,
  resolveOgMeta,
  resolveSiteOrigin,
  rewriteHtmlWithOg,
} from "./og";
import { renderLlmsFullTxt, renderOpenApiSpec } from "./openapi";

const projectDossiers = dossiersJson as unknown as ProjectDossierMap;

const DOSSIER_SECURITY_SUMMARY = (() => {
  let totalPinned = 0;
  let preV0023Count = 0;
  for (const d of Object.values(projectDossiers)) {
    if (!d.toolchain) continue;
    totalPinned++;
    if (d.preSecurityHardening) preV0023Count++;
  }
  return {
    totalDossiers: Object.keys(projectDossiers).length,
    totalPinned,
    preV0023Count,
    preV0023Pct:
      totalPinned > 0
        ? Math.round((preV0023Count / totalPinned) * 1000) / 10
        : 0,
  };
})();

const LIVE_EDGE_CACHE_TTL = 300; // 5 minutes at Cloudflare edge
const STATIC_ASSET_EXT_RE =
  /\.(?:ico|txt|png|jpe?g|webp|gif|svg|json|xml|js|mjs|css|map|woff2?|ttf|webmanifest)$/i;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, If-None-Match",
};

function computeWeakEtag(payload: string): string {
  // Fast deterministic FNV-1a 64-bit split hash for edge weak ETag generation
  let h1 = 2166136261;
  let h2 = 33554467;
  for (let i = 0; i < payload.length; i++) {
    const c = payload.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 16777619);
    h2 ^= c ^ (i & 0xff);
    h2 = Math.imul(h2, 16777619);
  }
  return `W/"${(h1 >>> 0).toString(36)}-${(h2 >>> 0).toString(36)}-${payload.length.toString(36)}"`;
}

export function isHtmlPageRequest(request: Request, pathname: string): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/og/") ||
    pathname.startsWith("/badge/") ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/chunks/") ||
    pathname.startsWith("/fonts/") ||
    pathname === "/llms.txt" ||
    pathname === "/llms-full.txt" ||
    pathname === "/feed.xml" ||
    pathname === "/feed.json" ||
    pathname === "/sitemap.xml" ||
    pathname === "/openapi.json" ||
    pathname === "/mcp" ||
    pathname.startsWith("/mcp/") ||
    pathname.startsWith("/.well-known/")
  ) {
    return false;
  }
  if (pathname.startsWith("/p/")) {
    return true;
  }
  if (/\.[a-z0-9]{2,6}$/i.test(pathname) && !pathname.endsWith(".html")) {
    return false;
  }
  return true;
}

type MergedWorkerProject = WorkerCatalogProject & {
  official: boolean;
  isNewlyDiscovered?: boolean;
};

export function mergeCatalogProjectsWithLive(
  live: LiveSnapshot | null,
): MergedWorkerProject[] {
  const seenFull = new Set<string>();
  const seenSlug = new Set<string>();

  const merged: MergedWorkerProject[] = workerCatalog.projects.map((p) => {
    const fullKey = p.fullName.toLowerCase();
    seenFull.add(fullKey);
    seenSlug.add(p.slug.toLowerCase());
    const liveRepo = live?.repos?.[fullKey];
    const stars = Math.max(p.stars, liveRepo?.stars ?? 0);
    const forks = Math.max(p.forks, liveRepo?.forks ?? 0);
    return {
      ...p,
      stars,
      forks,
      latestRelease: liveRepo?.latestRelease || p.latestRelease,
      pushedAt: liveRepo?.pushedAt || p.pushedAt,
      official: p.fullName.toLowerCase().startsWith("anomalyco/"),
    };
  });

  for (const nr of live?.newRepos || []) {
    if (isExcludedRepo(nr.fullName)) continue;
    const fullKey = nr.fullName.toLowerCase();
    if (seenFull.has(fullKey)) continue;
    const baseSlug = nr.name
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const qualifiedSlug = `${nr.owner}-${nr.name}`
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "");
    const slug =
      baseSlug && !seenSlug.has(baseSlug) ? baseSlug : qualifiedSlug;
    if (!slug || seenSlug.has(slug)) continue;
    seenFull.add(fullKey);
    seenSlug.add(slug);
    const isOfficial = nr.owner.toLowerCase() === "anomalyco";
    merged.push({
      slug,
      fullName: nr.fullName,
      name: nr.name,
      tagline:
        nr.description ||
        `Newly discovered public Blood repository by @${nr.owner}.`,
      category: isOfficial ? "Official & Core" : "DevTools & Awesome",
      status: isOfficial ? "official" : "new",
      official: isOfficial,
      stars: nr.stars,
      forks: nr.forks,
      bloodLoc: null,
      language: "Blood",
      latestRelease: nr.latestRelease || null,
      pushedAt: nr.pushedAt,
      githubUrl: nr.htmlUrl,
      homepage: nr.homepage || null,
      builders: [{ handle: nr.owner, name: nr.owner }],
      stackLayer: isOfficial ? "compiler" : "toolchain",
      isNewlyDiscovered: true,
    });
  }

  return merged;
}

function mergeCatalogBuildersWithLive(
  live: LiveSnapshot | null,
): WorkerCatalogBuilder[] {
  const mergedProjects = mergeCatalogProjectsWithLive(live);
  const byHandle = new Map<string, WorkerCatalogBuilder>();

  for (const b of workerCatalog.builders) {
    byHandle.set(b.handle.toLowerCase(), {
      ...b,
      projectSlugs: [...b.projectSlugs],
    });
  }

  const starTotals = new Map<string, number>();
  for (const p of mergedProjects) {
    for (const credit of p.builders) {
      const key = credit.handle.toLowerCase();
      starTotals.set(key, (starTotals.get(key) || 0) + p.stars);
      const existing = byHandle.get(key);
      if (existing) {
        if (!existing.projectSlugs.includes(p.slug)) {
          existing.projectSlugs.push(p.slug);
        }
      } else {
        byHandle.set(key, {
          handle: credit.handle,
          name: credit.name || credit.handle,
          githubLogin: credit.handle,
          role: "Blood ecosystem builder",
          bio: `Shipping ${p.name} in Blood.`,
          avatar: `https://github.com/${encodeURIComponent(credit.handle)}.png?size=96`,
          projectSlugs: [p.slug],
          totalStars: p.stars,
        });
      }
    }
  }

  return Array.from(byHandle.values()).map((b) => {
    const liveStars = starTotals.get(b.handle.toLowerCase()) ?? 0;
    return {
      ...b,
      totalStars: Math.max(b.totalStars, liveStars),
    };
  });
}

async function handleApiLive(
  request: Request,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  const url = new URL(request.url);
  const forceRefresh = url.searchParams.get("refresh") === "1";

  const cache = caches.default;
  const cacheKey = new Request(`${url.origin}/api/live`, { method: "GET" });

  if (!forceRefresh) {
    try {
      const cached = await cache.match(cacheKey);
      if (cached) {
        const hitHeaders = new Headers(cached.headers);
        hitHeaders.set("X-Blood-Cache", "EDGE-HIT");
        return new Response(cached.body, {
          status: cached.status,
          headers: hitHeaders,
        });
      }
    } catch {
      // Cache API may be unavailable in test runners
    }
  }

  let snapshot;
  let cacheState: "HIT" | "MISS" | "STALE" = "MISS";
  let usedErrorFallback = false;
  try {
    const result = await getLiveSnapshot(env, ctx, forceRefresh);
    snapshot = result.snapshot;
    cacheState = result.cacheState;
  } catch {
    snapshot = buildBaselineSnapshot();
    cacheState = "STALE";
    usedErrorFallback = true;
  }

  const isEdgeCacheable =
    !usedErrorFallback && snapshot.sources?.github?.state !== "degraded";

  const response = new Response(JSON.stringify(snapshot), {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": isEdgeCacheable
        ? `public, max-age=${LIVE_EDGE_CACHE_TTL}, stale-while-revalidate=1800`
        : "no-store",
      ...CORS_HEADERS,
      "X-Blood-Cache": `KV-${cacheState}`,
    },
  });

  if (isEdgeCacheable) {
    try {
      ctx.waitUntil(cache.put(cacheKey, response.clone()));
    } catch {
      // Non-fatal
    }
  }

  return response;
}

async function handleOgRequest(
  request: Request,
  url: URL,
  env: WorkerEnv,
  ctx: ExecutionContext,
): Promise<Response> {
  const pathname = url.pathname;

  if (pathname.endsWith(".svg")) {
    const live = await readCachedSnapshotWithSwr(env, ctx);
    const svg = renderDynamicOgSvgForPath(pathname, live, url.host);
    if (!svg) return new Response("OG card not found", { status: 404 });
    return new Response(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=1800, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
        ...CORS_HEADERS,
      },
    });
  }

  if (pathname.endsWith(".png")) {
    const assetRes = await env.ASSETS.fetch(request);
    const contentType = assetRes.headers.get("content-type") || "";
    if (assetRes.ok && contentType.includes("image/png")) {
      const headers = new Headers(assetRes.headers);
      headers.set("Content-Type", "image/png");
      headers.set(
        "Cache-Control",
        "public, max-age=86400, stale-while-revalidate=604800",
      );
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(assetRes.body, { status: 200, headers });
    }

    const fallbackReq = new Request(new URL("/og/page/index.png", url.origin), {
      method: "GET",
    });
    const fallbackRes = await env.ASSETS.fetch(fallbackReq);
    if (
      fallbackRes.ok &&
      (fallbackRes.headers.get("content-type") || "").includes("image/png")
    ) {
      const headers = new Headers(fallbackRes.headers);
      headers.set("Content-Type", "image/png");
      headers.set("Cache-Control", "public, max-age=3600");
      return new Response(fallbackRes.body, { status: 200, headers });
    }
  }

  return new Response("Not found", { status: 404 });
}

function respondText(
  request: Request,
  body: string,
  contentType: string,
  cacheControl = "public, max-age=120",
  status = 200,
): Response {
  const headers: Record<string, string> = {
    "Content-Type": contentType,
    "Cache-Control": cacheControl,
    "X-Content-Type-Options": "nosniff",
    ...CORS_HEADERS,
  };
  if (status === 200 && cacheControl !== "no-store") {
    const etag = computeWeakEtag(body);
    headers.ETag = etag;
    const inm = request.headers.get("if-none-match");
    if (inm && inm.split(",").map((s) => s.trim()).includes(etag)) {
      return new Response(null, { status: 304, headers });
    }
  }
  if (request.method === "HEAD") {
    return new Response(null, { status, headers });
  }
  return new Response(body, { status, headers });
}

function respondJson(
  request: Request,
  data: unknown,
  cacheControl = "no-store",
  status = 200,
): Response {
  return respondText(
    request,
    JSON.stringify(data),
    "application/json; charset=utf-8",
    cacheControl,
    status,
  );
}

function renderLlmsTxt(origin: string, live: LiveSnapshot | null): string {
  const mergedProjects = mergeCatalogProjectsWithLive(live);
  const mergedBuilders = mergeCatalogBuildersWithLive(live);
  const coreLive = live?.repos?.["anomalyco/blood"];
  const coreStars =
    coreLive?.stars ??
    mergedProjects.find((p) => p.slug === "blood")?.stars ??
    0;
  const coreRelease =
    coreLive?.latestRelease ??
    mergedProjects.find((p) => p.slug === "blood")?.latestRelease ??
    "unknown";
  const topProjects = mergedProjects
    .slice()
    .sort((a, b) => b.stars - a.stars)
    .slice(0, 8)
    .map(
      (p) =>
        `- [${p.name}](${origin}/p/${encodeURIComponent(p.slug)}) (\`${p.fullName}\`, ${p.stars.toLocaleString("en-US")} stars, ${p.category}): ${p.tagline}`,
    )
    .join("\n");

  const isInternal = origin.includes(".minpeter.internal");
  return [
    "# BLOOD INDEX",
    "",
    `> Live ecosystem radar, builder constellation graph, and telemetry index for the Blood programming language (\`anomalyco/blood\`; not \`jkindrix/blood\`).`,
    `> Base URL: ${origin}`,
    isInternal
      ? "> Auth: none (read-only internal service)"
      : "> Auth: none (public read-only service)",
    "",
    "## Live Ecosystem Telemetry",
    `- Curated Projects: ${mergedProjects.length}`,
    `- Builders Indexed: ${mergedBuilders.length}`,
    `- Dispatches / Releases: ${workerCatalog.stats.dispatchesCount}`,
    `- Tracked Public Repos: ${workerCatalog.stats.ecosystemRepos.toLocaleString("en-US")}+`,
    `- Tracked Blood LOC: ${(workerCatalog.stats.ecosystemLoc / 1_000_000).toFixed(2)}M`,
    `- Core Compiler (\`anomalyco/blood\`): ${coreRelease} (${coreStars.toLocaleString("en-US")} stars)`,
    `- Manifest & Security Audit: ${DOSSIER_SECURITY_SUMMARY.totalDossiers} dossiers, ${DOSSIER_SECURITY_SUMMARY.preV0023Count}/${DOSSIER_SECURITY_SUMMARY.totalPinned} (${DOSSIER_SECURITY_SUMMARY.preV0023Pct}%) toolchain-pinned repos still <= v0.0.22 (pre-7-GHSA v0.0.23 fix)`,
    `- Live Sync State: ${live?.syncedAt ? `synced at ${live.syncedAt}` : "baseline (triggers live sync on /api/live)"}`,
    "",
    "## Read-Only JSON, Feed & Machine Endpoints",
    `- \`GET ${origin}/api/health\`: Service status, indexed counts, and latest GitHub sync metadata`,
    `- \`GET ${origin}/api/live\`: Live GitHub snapshot (stars, forks, releases, newly discovered Blood repos; add \`?refresh=1\` to force sync past cooldown)`,
    `- \`GET ${origin}/api/projects\` (alias \`/api/search\`): Filterable curated project catalog (\`?q=\`, \`?builder=\`, \`?category=\`, \`?official=1\`, \`?sort=stars|loc|recent|name\`, \`?offset=\`, \`?limit=\`, \`?fields=compact|full\`)`,
    `- \`GET ${origin}/api/projects/{slug}\`: Single project telemetry dossier (exact slug or \`owner/repo\`, e.g. \`${origin}/api/projects/bloodpack\`)`,
    `- \`GET ${origin}/api/builders\`: Filterable Blood builder directory (\`?q=\`, \`?limit=\`)`,
    `- \`GET ${origin}/feed.xml\`: RSS 2.0 syndication feed of latest releases and projects`,
    `- \`GET ${origin}/feed.json\`: JSON Feed 1.1 syndication feed`,
    `- \`GET ${origin}/sitemap.xml\`: Complete XML sitemap`,
    `- \`GET ${origin}/openapi.json\`: OpenAPI 3.1 machine schema`,
    `- \`GET ${origin}/llms-full.txt\`: Full categorized catalog dump for single-shot LLM grounding`,
    `- \`GET ${origin}/badge/ecosystem.svg\` & \`/badge/{owner}/{repo}.svg\`: Monochrome-crimson SVG badges for READMEs`,
    `- \`GET ${origin}/og/product/{slug}.svg\`: On-demand live SVG telemetry card for a project`,
    `- \`GET ${origin}/.well-known/agent.json\`: Structured machine-readable service descriptor`,
    "",
    "## Web UI Views",
    `- \`${origin}/\`: Curated ledger, table view, and sticky telemetry plate`,
    `- \`${origin}/p/{slug}\`: Direct project dossier permalink (with manifest/purity/authority telemetry)`,
    `- \`${origin}/feed\`: Compiler releases and community dispatches`,
    `- \`${origin}/team\`: Builders directory (\`?builder={handle}\` deep link)`,
    `- \`${origin}/pulse\`: Growth velocity, unique-vs-vendored LOC purity, compiler hardening, and leaderboard`,
    `- \`${origin}/stack\`: Capability readiness strip & 7-layer vertical Blood stack`,
    `- \`${origin}/graph\`: Interactive Builder × Project and Package Dependency (\`?lens=deps\`) constellation canvas`,
    "",
    "## Example Queries",
    "```bash",
    `curl -fsS "${origin}/api/health"`,
    `curl -fsS "${origin}/api/search?q=wasm&sort=stars&fields=compact&limit=5"`,
    `curl -fsS "${origin}/api/projects/bloodpack"`,
    `curl -fsS "${origin}/api/builders?q=ananjaemin"`,
    "```",
    "",
    "## Top Indexed Projects",
    topProjects,
    "",
  ].join("\n");
}

function renderAgentJson(origin: string, live: LiveSnapshot | null) {
  const mergedProjects = mergeCatalogProjectsWithLive(live);
  const mergedBuilders = mergeCatalogBuildersWithLive(live);
  const isInternal = origin.includes(".minpeter.internal");
  return {
    schema_version: "1.1",
    id: "blood",
    name: "Blood Index (Blood Ecosystem Radar)",
    category: "personal",
    base_url: origin,
    description:
      "Live ecosystem radar, constellation graph, syndication feeds, and GitHub telemetry index for the Blood programming language (anomalyco/blood).",
    auth: isInternal ? "none (internal network)" : "none (public read-only)",
    protocols: ["web", "rest", "rss", "jsonfeed", "openapi"],
    docs: {
      llms_txt: `${origin}/llms.txt`,
      llms_full_txt: `${origin}/llms-full.txt`,
      openapi: `${origin}/openapi.json`,
      agent_json: `${origin}/.well-known/agent.json`,
      sitemap: `${origin}/sitemap.xml`,
      rss: `${origin}/feed.xml`,
      json_feed: `${origin}/feed.json`,
      health: `${origin}/api/health`,
    },
    stats: {
      indexed_projects: mergedProjects.length,
      builders: mergedBuilders.length,
      dispatches: workerCatalog.stats.dispatchesCount,
      ecosystem_repos: workerCatalog.stats.ecosystemRepos,
      ecosystem_loc: workerCatalog.stats.ecosystemLoc,
      live_synced_at: live?.syncedAt ?? null,
    },
    capabilities: {
      read_only: true,
      project_search: true,
      builder_directory: true,
      live_github_sync: true,
      dynamic_og_cards: true,
      svg_badges: true,
      rss_and_json_feed: true,
      constellation_graph: true,
      mcp: false,
    },
    endpoints: [
      {
        method: "GET",
        path: "/api/health",
        description: "Service health, catalog counts, and live sync timestamp",
      },
      {
        method: "GET",
        path: "/api/live",
        description: "Live GitHub telemetry snapshot for Blood repositories",
        query: ["refresh"],
      },
      {
        method: "GET",
        path: "/api/projects",
        description: "Search, filter, and sort curated Blood projects (alias /api/search)",
        query: [
          "q",
          "builder",
          "category",
          "official",
          "sort",
          "offset",
          "limit",
          "fields",
        ],
      },
      {
        method: "GET",
        path: "/api/projects/{slug}",
        description:
          "Fetch detailed catalog and live telemetry for one project slug or owner/repo",
      },
      {
        method: "GET",
        path: "/api/builders",
        description: "Search and list Blood ecosystem builders",
        query: ["q", "limit"],
      },
      {
        method: "GET",
        path: "/feed.xml",
        description: "RSS 2.0 feed of recent Blood releases and curated drops",
      },
      {
        method: "GET",
        path: "/feed.json",
        description: "JSON Feed 1.1 of recent Blood releases and curated drops",
      },
      {
        method: "GET",
        path: "/badge/{owner}/{repo}.svg",
        description: "Live monochrome-crimson SVG README badge",
      },
      {
        method: "GET",
        path: "/openapi.json",
        description: "OpenAPI 3.1 specification",
      },
    ],
  };
}

function handleApiProjects(
  request: Request,
  url: URL,
  live: LiveSnapshot | null,
): Response {
  const q = (url.searchParams.get("q") || "").trim().toLowerCase();
  const builder = (url.searchParams.get("builder") || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  const category = (url.searchParams.get("category") || "").trim().toLowerCase();
  const officialParam = url.searchParams.get("official");
  const sort = (url.searchParams.get("sort") || "stars").trim().toLowerCase();
  const fields = (url.searchParams.get("fields") || "full").trim().toLowerCase();
  const offsetRaw = Number(url.searchParams.get("offset") || "0");
  const offset = Number.isFinite(offsetRaw)
    ? Math.max(0, Math.floor(offsetRaw))
    : 0;
  const limitRaw = Number(url.searchParams.get("limit") || "50");
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(200, Math.floor(limitRaw)))
    : 50;

  const projects = mergeCatalogProjectsWithLive(live)
    .filter((p) => {
      if (officialParam === "1" || officialParam === "true") {
        if (!p.official) return false;
      }
      if (builder) {
        const hit = p.builders.some((b) => b.handle.toLowerCase() === builder);
        if (!hit) return false;
      }
      if (category && !p.category.toLowerCase().includes(category)) {
        return false;
      }
      if (q) {
        const haystack = [
          p.slug,
          p.name,
          p.fullName,
          p.tagline,
          p.category,
          p.stackLayer,
          ...p.builders.map((b) => `${b.handle} ${b.name}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (sort === "loc") return (b.bloodLoc ?? 0) - (a.bloodLoc ?? 0) || b.stars - a.stars;
      if (sort === "recent") return (b.pushedAt || "").localeCompare(a.pushedAt || "") || b.stars - a.stars;
      if (sort === "name") return a.name.localeCompare(b.name);
      return b.stars - a.stars;
    });

  const sliced = projects.slice(offset, offset + limit);
  const payloadProjects =
    fields === "compact"
      ? sliced.map((p) => ({
          slug: p.slug,
          fullName: p.fullName,
          name: p.name,
          category: p.category,
          stars: p.stars,
          bloodLoc: p.bloodLoc,
          latestRelease: p.latestRelease,
          url: `${resolveSiteOrigin(url)}/p/${encodeURIComponent(p.slug)}`,
        }))
      : sliced;

  return respondJson(
    request,
    {
      total: projects.length,
      offset,
      limit,
      sort,
      syncedAt: live?.syncedAt ?? workerCatalog.generatedAt,
      projects: payloadProjects,
    },
    "public, max-age=60",
  );
}

function handleApiProjectBySlug(
  request: Request,
  slugRaw: string,
  live: LiveSnapshot | null,
): Response {
  let slug: string;
  try {
    slug = decodeURIComponent(slugRaw).trim().toLowerCase();
  } catch {
    return respondJson(
      request,
      { error: "Invalid project slug" },
      "no-store",
      400,
    );
  }
  const merged = mergeCatalogProjectsWithLive(live);
  // Pass 1: exact slug match (prevents Heman10x-NGU/llama.blood from shadowing Traves-Theberge/llama.blood)
  let project = merged.find((p) => p.slug.toLowerCase() === slug);
  // Pass 2: exact owner/repo fullName match
  if (!project) {
    project = merged.find((p) => p.fullName.toLowerCase() === slug);
  }
  // Pass 3: unambiguous name match
  if (!project) {
    const byName = merged.filter((p) => p.name.toLowerCase() === slug);
    if (byName.length === 1) project = byName[0];
  }
  if (!project) {
    return respondJson(
      request,
      { error: "Project not found", slug },
      "no-store",
      404,
    );
  }
  const dossier = projectDossiers[project.slug] ?? null;
  return respondJson(
    request,
    {
      ...project,
      dossier,
      syncedAt: live?.syncedAt ?? workerCatalog.generatedAt,
    },
    "public, max-age=60",
  );
}

function handleApiBuilders(
  request: Request,
  url: URL,
  live: LiveSnapshot | null,
): Response {
  const q = (url.searchParams.get("q") || "")
    .trim()
    .replace(/^@/, "")
    .toLowerCase();
  const limitRaw = Number(url.searchParams.get("limit") || "50");
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(200, Math.floor(limitRaw)))
    : 50;

  const builders = mergeCatalogBuildersWithLive(live)
    .filter((b) => {
      if (!q) return true;
      const haystack = `${b.handle} ${b.name} ${b.role} ${b.bio}`.toLowerCase();
      return haystack.includes(q);
    })
    .sort((a, b) => b.totalStars - a.totalStars);

  return respondJson(
    request,
    {
      total: builders.length,
      limit,
      syncedAt: live?.syncedAt ?? workerCatalog.generatedAt,
      builders: builders.slice(0, limit),
    },
    "public, max-age=120",
  );
}

function handleBadgeRequest(
  request: Request,
  pathname: string,
  live: LiveSnapshot | null,
): Response {
  const merged = mergeCatalogProjectsWithLive(live);
  if (pathname === "/badge/ecosystem.svg") {
    const svg = renderEcosystemBadgeSvg(
      merged.length,
      workerCatalog.stats.ecosystemRepos,
      workerCatalog.stats.ecosystemLoc,
    );
    return respondText(
      request,
      svg,
      "image/svg+xml; charset=utf-8",
      "public, max-age=300, stale-while-revalidate=3600",
    );
  }

  const repoMatch = pathname.match(/^\/badge\/([^/]+)\/([^/]+)\.svg$/i);
  if (repoMatch?.[1] && repoMatch?.[2]) {
    let fullKey: string;
    try {
      fullKey = `${decodeURIComponent(repoMatch[1])}/${decodeURIComponent(repoMatch[2])}`.toLowerCase();
    } catch {
      return respondText(request, "Invalid badge path", "text/plain; charset=utf-8", "no-store", 400);
    }
    const project = merged.find((p) => p.fullName.toLowerCase() === fullKey);
    if (!project) {
      return respondText(request, "Badge not found", "text/plain; charset=utf-8", "no-store", 404);
    }
    const liveRepo = live?.repos?.[project.fullName.toLowerCase()];
    const svg = renderProjectBadgeSvg(project, liveRepo?.stars, liveRepo?.latestRelease);
    return respondText(
      request,
      svg,
      "image/svg+xml; charset=utf-8",
      "public, max-age=300, stale-while-revalidate=3600",
    );
  }

  const slugMatch = pathname.match(/^\/badge\/([^/]+)\.svg$/i);
  if (slugMatch?.[1]) {
    let slug: string;
    try {
      slug = decodeURIComponent(slugMatch[1]).toLowerCase();
    } catch {
      return respondText(request, "Invalid badge slug", "text/plain; charset=utf-8", "no-store", 400);
    }
    const project = merged.find((p) => p.slug.toLowerCase() === slug);
    if (!project) {
      return respondText(request, "Badge not found", "text/plain; charset=utf-8", "no-store", 404);
    }
    const liveRepo = live?.repos?.[project.fullName.toLowerCase()];
    const svg = renderProjectBadgeSvg(project, liveRepo?.stars, liveRepo?.latestRelease);
    return respondText(
      request,
      svg,
      "image/svg+xml; charset=utf-8",
      "public, max-age=300, stale-while-revalidate=3600",
    );
  }

  return respondText(request, "Badge not found", "text/plain; charset=utf-8", "no-store", 404);
}

export default {
  async fetch(
    request: Request,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname;
    const origin = resolveSiteOrigin(url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: { ...CORS_HEADERS, "Access-Control-Max-Age": "86400" },
      });
    }

    if (pathname === "/mcp" || pathname.startsWith("/mcp/")) {
      return respondJson(
        request,
        {
          error: "MCP transport is not hosted on this endpoint; use read-only REST or llms.txt.",
          docs: {
            llms_txt: `${origin}/llms.txt`,
            llms_full_txt: `${origin}/llms-full.txt`,
            openapi: `${origin}/openapi.json`,
            agent_json: `${origin}/.well-known/agent.json`,
          },
        },
        "public, max-age=300",
        404,
      );
    }

    if (pathname === "/llms.txt") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshotWithSwr(env, ctx);
      return respondText(
        request,
        renderLlmsTxt(origin, live),
        "text/plain; charset=utf-8",
        "public, max-age=120",
      );
    }

    if (pathname === "/llms-full.txt") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshotWithSwr(env, ctx);
      const mergedProjects = mergeCatalogProjectsWithLive(live);
      const mergedBuilders = mergeCatalogBuildersWithLive(live);
      return respondText(
        request,
        renderLlmsFullTxt(
          origin,
          mergedProjects,
          mergedBuilders,
          live,
          workerCatalog.stats,
          projectDossiers,
        ),
        "text/plain; charset=utf-8",
        "public, max-age=300",
      );
    }

    if (pathname === "/openapi.json") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      return respondJson(
        request,
        renderOpenApiSpec(origin),
        "public, max-age=600",
      );
    }

    if (pathname === "/feed.xml") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshotWithSwr(env, ctx);
      const mergedProjects = mergeCatalogProjectsWithLive(live);
      return respondText(
        request,
        renderRssFeed(origin, mergedProjects, live, workerCatalog.generatedAt),
        "application/rss+xml; charset=utf-8",
        "public, max-age=300",
      );
    }

    if (pathname === "/feed.json") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshotWithSwr(env, ctx);
      const mergedProjects = mergeCatalogProjectsWithLive(live);
      return respondText(
        request,
        JSON.stringify(renderJsonFeed(origin, mergedProjects, live)),
        "application/feed+json; charset=utf-8",
        "public, max-age=300",
      );
    }

    if (pathname === "/sitemap.xml") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshotWithSwr(env, ctx);
      const mergedProjects = mergeCatalogProjectsWithLive(live);
      const mergedBuilders = mergeCatalogBuildersWithLive(live);
      return respondText(
        request,
        renderSitemapXml(
          origin,
          mergedProjects,
          mergedBuilders,
          workerCatalog.asOfDate,
        ),
        "application/xml; charset=utf-8",
        "public, max-age=600",
      );
    }

    if (pathname.startsWith("/badge/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshotWithSwr(env, ctx);
      return handleBadgeRequest(request, pathname, live);
    }

    if (pathname === "/.well-known/agent.json") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshotWithSwr(env, ctx);
      return respondJson(
        request,
        renderAgentJson(origin, live),
        "public, max-age=120",
      );
    }

    if (pathname === "/api/live") {
      const res = await handleApiLive(request, env, ctx);
      if (request.method === "HEAD") {
        return new Response(null, { status: res.status, headers: res.headers });
      }
      return res;
    }

    if (pathname === "/api/health") {
      const live = await readCachedSnapshotWithSwr(env, ctx);
      const mergedProjects = mergeCatalogProjectsWithLive(live);
      return respondJson(request, {
        ok: true,
        service: "blood-index",
        version: "1.2.0",
        indexedProjects: mergedProjects.length,
        ecosystemRepos: workerCatalog.stats.ecosystemRepos,
        ecosystemLoc: workerCatalog.stats.ecosystemLoc,
        securityAudit: DOSSIER_SECURITY_SUMMARY,
        baselineGeneratedAt: workerCatalog.generatedAt,
        liveSyncedAt: live?.syncedAt || null,
        sources: live?.sources || null,
      });
    }

    if (pathname === "/api/projects" || pathname === "/api/search") {
      const live = await readCachedSnapshotWithSwr(env, ctx);
      return handleApiProjects(request, url, live);
    }

    if (pathname.startsWith("/api/projects/")) {
      const slug = pathname.slice("/api/projects/".length).replace(/\/+$/, "");
      if (slug) {
        const live = await readCachedSnapshotWithSwr(env, ctx);
        return handleApiProjectBySlug(request, slug, live);
      }
    }

    if (pathname === "/api/builders") {
      const live = await readCachedSnapshotWithSwr(env, ctx);
      return handleApiBuilders(request, url, live);
    }

    if (pathname.startsWith("/og/")) {
      return handleOgRequest(request, url, env, ctx);
    }

    // Canonicalize legacy/external /?project=<owner/repo|slug> query links to /p/<slug>
    if (
      (pathname === "/" || pathname === "") &&
      url.searchParams.has("project") &&
      (request.method === "GET" || request.method === "HEAD")
    ) {
      const live = await readCachedSnapshotWithSwr(env, ctx);
      const match = findProjectByIdentifier(
        url.searchParams.get("project"),
        live,
      );
      if (match) {
        return Response.redirect(
          `${origin}/p/${encodeURIComponent(match.project.slug)}`,
          301,
        );
      }
    }

    if (isHtmlPageRequest(request, pathname)) {
      const indexRequest = new Request(new URL("/index.html", url.origin), {
        method: "GET",
        headers: request.headers,
      });
      const assetRes = await env.ASSETS.fetch(indexRequest);
      if (!assetRes.ok) return assetRes;
      const live = await readCachedSnapshotWithSwr(env, ctx);
      const meta = resolveOgMeta(url, live);
      return rewriteHtmlWithOg(assetRes, meta);
    }

    const assetRes = await env.ASSETS.fetch(request);
    if (
      STATIC_ASSET_EXT_RE.test(pathname) &&
      assetRes.ok &&
      (assetRes.headers.get("content-type") || "").includes("text/html")
    ) {
      return respondText(
        request,
        "Not found",
        "text/plain; charset=utf-8",
        "no-store",
        404,
      );
    }
    if (
      assetRes.ok &&
      (pathname.startsWith("/chunks/") || pathname.startsWith("/fonts/"))
    ) {
      const headers = new Headers(assetRes.headers);
      headers.set("Cache-Control", "public, max-age=31536000, immutable");
      headers.set("X-Content-Type-Options", "nosniff");
      return new Response(assetRes.body, { status: assetRes.status, headers });
    }
    return assetRes;
  },

  async scheduled(
    _controller: ScheduledController,
    env: WorkerEnv,
    ctx: ExecutionContext,
  ): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const prev = await readCachedRecord(env);
        await runLiveSync(env, prev?.snapshot ?? null, prev?.etags ?? null);
      })(),
    );
  },
} satisfies ExportedHandler<WorkerEnv>;
