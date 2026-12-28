import type {
  LiveSnapshot,
  ProjectDossierMap,
  WorkerCatalogBuilder,
  WorkerCatalogProject,
} from "../src/data/types";

export function renderOpenApiSpec(origin: string) {
  return {
    openapi: "3.1.0",
    info: {
      title: "BLOOD INDEX API",
      version: "1.2.0",
      description:
        "Public read-only ecosystem index, search, syndication, SVG badges, and live GitHub telemetry API for the Blood programming language (anomalyco/blood).",
      license: { name: "MIT" },
    },
    servers: [{ url: origin }],
    paths: {
      "/api/health": {
        get: {
          summary: "Service health and live catalog telemetry",
          responses: {
            "200": { description: "Health JSON payload" },
          },
        },
      },
      "/api/live": {
        get: {
          summary: "Live GitHub telemetry snapshot (stars, releases, new repos)",
          parameters: [
            {
              name: "refresh",
              in: "query",
              schema: { type: "string", enum: ["1"] },
              description: "Force refresh past edge cache (subject to cooldown)",
            },
          ],
          responses: {
            "200": { description: "LiveSnapshot JSON" },
          },
        },
      },
      "/api/projects": {
        get: {
          summary: "List and filter curated Blood projects",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" } },
            { name: "builder", in: "query", schema: { type: "string" } },
            { name: "category", in: "query", schema: { type: "string" } },
            {
              name: "official",
              in: "query",
              schema: { type: "string", enum: ["1", "true"] },
            },
            {
              name: "sort",
              in: "query",
              schema: {
                type: "string",
                enum: ["stars", "loc", "recent", "name"],
              },
            },
            {
              name: "offset",
              in: "query",
              schema: { type: "integer", minimum: 0 },
            },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", minimum: 1, maximum: 200 },
            },
            {
              name: "fields",
              in: "query",
              schema: { type: "string", enum: ["full", "compact"] },
            },
          ],
          responses: {
            "200": { description: "Filtered project list with total count" },
            "304": { description: "Not Modified (weak ETag match)" },
          },
        },
      },
      "/api/search": {
        get: {
          summary: "Search alias for /api/projects with sort, offset, and compact fields",
          responses: {
            "200": { description: "Filtered project search results" },
          },
        },
      },
      "/api/projects/{slug}": {
        get: {
          summary: "Fetch single project dossier by slug or owner/repo",
          parameters: [
            {
              name: "slug",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            "200": { description: "Project dossier JSON" },
            "404": { description: "Project not found" },
          },
        },
      },
      "/api/builders": {
        get: {
          summary: "Search and list Blood ecosystem builders",
          parameters: [
            { name: "q", in: "query", schema: { type: "string" } },
            {
              name: "limit",
              in: "query",
              schema: { type: "integer", minimum: 1, maximum: 200 },
            },
          ],
          responses: {
            "200": { description: "Filtered builder list" },
          },
        },
      },
      "/feed.xml": {
        get: {
          summary: "RSS 2.0 feed of recent Blood ecosystem releases and projects",
          responses: { "200": { description: "application/rss+xml" } },
        },
      },
      "/feed.json": {
        get: {
          summary: "JSON Feed 1.1 of recent Blood ecosystem releases and projects",
          responses: { "200": { description: "application/feed+json" } },
        },
      },
      "/sitemap.xml": {
        get: {
          summary: "XML sitemap of all Blood Index routes, projects, and builders",
          responses: { "200": { description: "application/xml" } },
        },
      },
      "/badge/ecosystem.svg": {
        get: {
          summary: "Live SVG ecosystem summary badge for READMEs",
          responses: { "200": { description: "image/svg+xml" } },
        },
      },
      "/badge/{owner}/{repo}.svg": {
        get: {
          summary: "Live SVG telemetry badge for an indexed Blood repository",
          parameters: [
            { name: "owner", in: "path", required: true, schema: { type: "string" } },
            { name: "repo", in: "path", required: true, schema: { type: "string" } },
          ],
          responses: {
            "200": { description: "image/svg+xml" },
            "404": { description: "Project not indexed" },
          },
        },
      },
      "/llms.txt": {
        get: {
          summary: "Concise agent/LLM discovery manifest",
          responses: { "200": { description: "text/plain" } },
        },
      },
      "/llms-full.txt": {
        get: {
          summary: "Complete categorized directory of all curated Blood projects for LLM ingestion",
          responses: { "200": { description: "text/plain" } },
        },
      },
    },
  };
}

export function renderLlmsFullTxt(
  origin: string,
  projects: WorkerCatalogProject[],
  builders: WorkerCatalogBuilder[],
  live: LiveSnapshot | null,
  stats: { ecosystemRepos: number; ecosystemLoc: number; dispatchesCount: number },
  dossiers?: ProjectDossierMap,
): string {
  const byCategory = new Map<string, WorkerCatalogProject[]>();
  for (const p of projects) {
    const list = byCategory.get(p.category) || [];
    list.push(p);
    byCategory.set(p.category, list);
  }

  const sections: string[] = [
    "# BLOOD INDEX — Complete Curated Catalog (llms-full.txt)",
    "",
    `> Source: ${origin}`,
    `> Ecosystem: Blood programming language (anomalyco/blood — NOT jkindrix/blood)`,
    `> Synced: ${live?.syncedAt ?? "baseline"}`,
    `> Totals: ${projects.length} curated projects · ${builders.length} builders · ${stats.ecosystemRepos.toLocaleString("en-US")}+ tracked GitHub repos · ${(stats.ecosystemLoc / 1_000_000).toFixed(2)}M gross LOC`,
    "",
    "## Machine Endpoints",
    `- OpenAPI 3.1: ${origin}/openapi.json`,
    `- Agent Descriptor: ${origin}/.well-known/agent.json`,
    `- Search API: ${origin}/api/search?q=wasm&sort=stars&limit=20&fields=compact`,
    `- RSS 2.0 Feed: ${origin}/feed.xml`,
    `- JSON Feed 1.1: ${origin}/feed.json`,
    `- Sitemap: ${origin}/sitemap.xml`,
    `- Ecosystem Badge: ${origin}/badge/ecosystem.svg`,
    `- Repo Badge: ${origin}/badge/{owner}/{repo}.svg`,
    "",
  ];

  for (const [category, items] of byCategory.entries()) {
    const sorted = items.slice().sort((a, b) => b.stars - a.stars);
    sections.push(`## ${category} (${sorted.length})`);
    for (const p of sorted) {
      const loc = p.bloodLoc ? `, ${p.bloodLoc.toLocaleString("en-US")} LOC` : "";
      const rel = p.latestRelease ? `, ${p.latestRelease}` : "";
      const d = dossiers?.[p.slug];
      const dossierParts: string[] = [];
      if (d?.bwUniqueLines != null && d.bwUniqueRatio != null) {
        const origPct = Math.round(d.bwUniqueRatio * 100);
        const sharedPct = 100 - origPct;
        dossierParts.push(
          `${d.bwUniqueLines.toLocaleString("en-US")} unique LOC (${origPct}% orig / ${sharedPct}% shared)`,
        );
      }
      if (d?.toolchain) {
        dossierParts.push(
          `toolchain ${d.toolchain}${d.preSecurityHardening ? " [pre-v0.0.23]" : ""}`,
        );
      }
      if (d?.ffiMode) dossierParts.push(`FFI:${d.ffiMode}`);
      const dossierNote = dossierParts.length > 0 ? ` [${dossierParts.join("; ")}]` : "";
      const site = p.homepage ? ` | Demo: ${p.homepage}` : "";
      sections.push(
        `- **${p.name}** (\`${p.fullName}\`, ${p.stars.toLocaleString("en-US")}★${loc}${rel})${dossierNote} — ${p.tagline} | [Dossier](${origin}/p/${encodeURIComponent(p.slug)}) | [GitHub](${p.githubUrl})${site}`,
      );
    }
    sections.push("");
  }

  sections.push("## Top Builders (by indexed stars)");
  for (const b of builders.slice().sort((a, b) => b.totalStars - a.totalStars).slice(0, 30)) {
    sections.push(
      `- **${b.name}** (\`@${b.handle}\`, ${b.projectSlugs.length} projects, ${b.totalStars.toLocaleString("en-US")}★): ${b.role}`,
    );
  }
  sections.push("");

  return sections.join("\n");
}
