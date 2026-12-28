import type { LiveSnapshot } from "../src/data/types";
import {
  buildBaselineSnapshot,
  getLiveSnapshot,
  readCachedRecord,
  readCachedSnapshot,
  runLiveSync,
  workerCatalog,
  type WorkerEnv,
} from "./live";
import {
  renderDynamicOgSvgForPath,
  resolveOgMeta,
  resolveSiteOrigin,
  rewriteHtmlWithOg,
} from "./og";

const LIVE_EDGE_CACHE_TTL = 300; // 5 minutes at Cloudflare edge

export function isHtmlPageRequest(request: Request, pathname: string): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (
    pathname.startsWith("/api/") ||
    pathname.startsWith("/og/") ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/chunks/") ||
    pathname === "/llms.txt" ||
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
      "Access-Control-Allow-Origin": "*",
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
): Promise<Response> {
  const pathname = url.pathname;

  if (pathname.endsWith(".svg")) {
    const live = await readCachedSnapshot(env);
    const svg = renderDynamicOgSvgForPath(pathname, live);
    if (!svg) return new Response("OG card not found", { status: 404 });
    return new Response(svg, {
      status: 200,
      headers: {
        "Content-Type": "image/svg+xml; charset=utf-8",
        "Cache-Control": "public, max-age=1800, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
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
  };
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
  const coreLive = live?.repos?.["anomalyco/blood"];
  const coreStars = coreLive?.stars ?? workerCatalog.projects.find((p) => p.slug === "blood")?.stars ?? 0;
  const coreRelease = coreLive?.latestRelease ?? workerCatalog.projects.find((p) => p.slug === "blood")?.latestRelease ?? "unknown";
  const topProjects = workerCatalog.projects
    .slice()
    .sort((a, b) => {
      const sa = Math.max(a.stars, live?.repos?.[a.fullName.toLowerCase()]?.stars ?? 0);
      const sb = Math.max(b.stars, live?.repos?.[b.fullName.toLowerCase()]?.stars ?? 0);
      return sb - sa;
    })
    .slice(0, 8)
    .map((p) => {
      const stars = Math.max(p.stars, live?.repos?.[p.fullName.toLowerCase()]?.stars ?? 0);
      return `- [${p.name}](${origin}/p/${encodeURIComponent(p.slug)}) (\`${p.fullName}\`, ${stars.toLocaleString("en-US")} stars, ${p.category}): ${p.tagline}`;
    })
    .join("\n");

  return [
    "# BLOOD INDEX",
    "",
    `> Live ecosystem radar, builder constellation graph, and telemetry index for the Blood programming language (\`anomalyco/blood\`).`,
    `> Base URL: ${origin}`,
    "> Auth: none (read-only internal service)",
    "",
    "## Live Ecosystem Telemetry",
    `- Curated Projects: ${workerCatalog.stats.indexedProjects}`,
    `- Builders Indexed: ${workerCatalog.stats.buildersCount}`,
    `- Dispatches / Releases: ${workerCatalog.stats.dispatchesCount}`,
    `- Tracked Public Repos: ${workerCatalog.stats.ecosystemRepos.toLocaleString("en-US")}+`,
    `- Tracked Blood LOC: ${(workerCatalog.stats.ecosystemLoc / 1_000_000).toFixed(2)}M`,
    `- Core Compiler (\`anomalyco/blood\`): ${coreRelease} (${coreStars.toLocaleString("en-US")} stars)`,
    `- Live Sync State: ${live?.syncedAt ? `synced at ${live.syncedAt}` : "baseline (triggers live sync on /api/live)"}`,
    "",
    "## Read-Only JSON & Machine Endpoints",
    `- \`GET ${origin}/api/health\`: Service status, indexed counts, and latest GitHub sync metadata`,
    `- \`GET ${origin}/api/live\`: Live GitHub snapshot (stars, forks, releases, newly discovered Blood repos; add \`?refresh=1\` to force sync past cooldown)`,
    `- \`GET ${origin}/api/projects\`: Filterable curated project catalog (\`?q=\`, \`?builder=\`, \`?category=\`, \`?official=1\`, \`?limit=\`)`,
    `- \`GET ${origin}/api/projects/{slug}\`: Single project telemetry dossier (e.g. \`${origin}/api/projects/bloodpack\`)`,
    `- \`GET ${origin}/api/builders\`: Filterable Blood builder directory (\`?q=\`, \`?limit=\`)`,
    `- \`GET ${origin}/og/product/{slug}.svg\`: On-demand live SVG telemetry card for a project`,
    `- \`GET ${origin}/og/page/{index|feed|team|pulse|stack|graph}.svg\`: Live SVG summary cards for each view`,
    `- \`GET ${origin}/.well-known/agent.json\`: Structured machine-readable service descriptor`,
    "",
    "## Web UI Views",
    `- \`${origin}/\`: Curated ledger, table view, and sticky telemetry plate`,
    `- \`${origin}/p/{slug}\`: Direct project dossier permalink`,
    `- \`${origin}/feed\`: Compiler releases and community dispatches`,
    `- \`${origin}/team\`: Builders directory (\`?builder={handle}\` deep link)`,
    `- \`${origin}/pulse\`: Growth velocity, star history, and Blood LOC analytics`,
    `- \`${origin}/stack\`: 7-layer vertical Blood stack`,
    `- \`${origin}/graph\`: Interactive Builder x Project constellation canvas`,
    "",
    "## Example Queries",
    "```bash",
    `curl -fsS "${origin}/api/health"`,
    `curl -fsS "${origin}/api/projects?q=wasm&limit=5"`,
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
  return {
    schema_version: "1.0",
    id: "blood",
    name: "Blood Index (Blood Ecosystem Radar)",
    category: "personal",
    base_url: origin,
    description:
      "Live ecosystem radar, constellation graph, and GitHub telemetry index for the Blood programming language (anomalyco/blood).",
    auth: "none (internal network)",
    protocols: ["web", "rest"],
    docs: {
      llms_txt: `${origin}/llms.txt`,
      agent_json: `${origin}/.well-known/agent.json`,
      health: `${origin}/api/health`,
    },
    stats: {
      indexed_projects: workerCatalog.stats.indexedProjects,
      builders: workerCatalog.stats.buildersCount,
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
      constellation_graph: true,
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
        description: "Search and filter curated Blood projects",
        query: ["q", "builder", "category", "official", "limit"],
      },
      {
        method: "GET",
        path: "/api/projects/{slug}",
        description: "Fetch detailed catalog and live telemetry for one project slug",
      },
      {
        method: "GET",
        path: "/api/builders",
        description: "Search and list Blood ecosystem builders",
        query: ["q", "limit"],
      },
      {
        method: "GET",
        path: "/og/product/{slug}.svg",
        description: "Live SVG telemetry OG card for a project",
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
  const limitRaw = Number(url.searchParams.get("limit") || "50");
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(200, Math.floor(limitRaw)))
    : 50;

  const projects = workerCatalog.projects
    .map((p) => {
      const liveRepo = live?.repos?.[p.fullName.toLowerCase()];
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
    })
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
    .sort((a, b) => b.stars - a.stars);

  return respondJson(
    request,
    {
      total: projects.length,
      limit,
      syncedAt: live?.syncedAt ?? workerCatalog.generatedAt,
      projects: projects.slice(0, limit),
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
    return respondJson(request, { error: "Invalid project slug" }, "no-store", 400);
  }
  const project = workerCatalog.projects.find(
    (p) => p.slug.toLowerCase() === slug || p.name.toLowerCase() === slug,
  );
  if (!project) {
    return respondJson(
      request,
      { error: "Project not found", slug },
      "no-store",
      404,
    );
  }
  const liveRepo = live?.repos?.[project.fullName.toLowerCase()];
  return respondJson(
    request,
    {
      ...project,
      stars: Math.max(project.stars, liveRepo?.stars ?? 0),
      forks: Math.max(project.forks, liveRepo?.forks ?? 0),
      latestRelease: liveRepo?.latestRelease || project.latestRelease,
      pushedAt: liveRepo?.pushedAt || project.pushedAt,
      official: project.fullName.toLowerCase().startsWith("anomalyco/"),
      syncedAt: live?.syncedAt ?? workerCatalog.generatedAt,
    },
    "public, max-age=60",
  );
}

function handleApiBuilders(request: Request, url: URL): Response {
  const q = (url.searchParams.get("q") || "").trim().replace(/^@/, "").toLowerCase();
  const limitRaw = Number(url.searchParams.get("limit") || "50");
  const limit = Number.isFinite(limitRaw)
    ? Math.max(1, Math.min(200, Math.floor(limitRaw)))
    : 50;

  const builders = workerCatalog.builders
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
      builders: builders.slice(0, limit),
    },
    "public, max-age=120",
  );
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

    if (pathname === "/llms.txt") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshot(env);
      return respondText(
        request,
        renderLlmsTxt(origin, live),
        "text/plain; charset=utf-8",
        "public, max-age=120",
      );
    }

    if (pathname === "/.well-known/agent.json") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return new Response("Method not allowed", { status: 405 });
      }
      const live = await readCachedSnapshot(env);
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
      const live = await readCachedSnapshot(env);
      return respondJson(request, {
        ok: true,
        service: "blood-index",
        version: "1.0.0",
        indexedProjects: workerCatalog.stats.indexedProjects,
        ecosystemRepos: workerCatalog.stats.ecosystemRepos,
        ecosystemLoc: workerCatalog.stats.ecosystemLoc,
        baselineGeneratedAt: workerCatalog.generatedAt,
        liveSyncedAt: live?.syncedAt || null,
        sources: live?.sources || null,
      });
    }

    if (pathname === "/api/projects") {
      const live = await readCachedSnapshot(env);
      return handleApiProjects(request, url, live);
    }

    if (pathname.startsWith("/api/projects/")) {
      const slug = pathname.slice("/api/projects/".length).replace(/\/+$/, "");
      if (slug) {
        const live = await readCachedSnapshot(env);
        return handleApiProjectBySlug(request, slug, live);
      }
    }

    if (pathname === "/api/builders") {
      return handleApiBuilders(request, url);
    }

    if (pathname.startsWith("/og/")) {
      return handleOgRequest(request, url, env);
    }

    if (isHtmlPageRequest(request, pathname)) {
      const indexRequest = new Request(new URL("/index.html", url.origin), {
        method: "GET",
        headers: request.headers,
      });
      const assetRes = await env.ASSETS.fetch(indexRequest);
      if (!assetRes.ok) return assetRes;
      const live = await readCachedSnapshot(env);
      const meta = resolveOgMeta(url, live);
      return rewriteHtmlWithOg(assetRes, meta);
    }

    return env.ASSETS.fetch(request);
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
