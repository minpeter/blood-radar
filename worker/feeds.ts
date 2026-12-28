import type {
  LiveSnapshot,
  WorkerCatalogBuilder,
  WorkerCatalogProject,
} from "../src/data/types";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function toRfc2822(iso: string | null | undefined): string {
  const ms = iso ? Date.parse(iso) : NaN;
  return new Date(Number.isNaN(ms) ? Date.now() : ms).toUTCString();
}

function toIsoDate(iso: string | null | undefined, fallback: string): string {
  if (!iso) return fallback;
  const trimmed = iso.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : fallback;
}

function sortRecentProjects(
  projects: WorkerCatalogProject[],
): WorkerCatalogProject[] {
  return projects.slice().sort((a, b) => {
    const ta = Date.parse(a.pushedAt || "") || 0;
    const tb = Date.parse(b.pushedAt || "") || 0;
    if (tb !== ta) return tb - ta;
    return b.stars - a.stars;
  });
}

export function renderRssFeed(
  origin: string,
  projects: WorkerCatalogProject[],
  live: LiveSnapshot | null,
  baselineDate: string,
): string {
  const items = sortRecentProjects(projects).slice(0, 40);
  const lastBuild = toRfc2822(live?.syncedAt || items[0]?.pushedAt || baselineDate);

  const itemXml = items
    .map((p) => {
      const link = `${origin}/p/${encodeURIComponent(p.slug)}`;
      const releasePart = p.latestRelease ? ` (${p.latestRelease})` : "";
      const locPart = p.bloodLoc
        ? ` · ${p.bloodLoc.toLocaleString("en-US")} LOC`
        : "";
      const title = `${p.name}${releasePart} — ${p.stars.toLocaleString("en-US")}★`;
      const desc = `${p.tagline} [${p.fullName} · ${p.category}${locPart}]`;
      const guid = `${link}#${encodeURIComponent(p.latestRelease || p.pushedAt.slice(0, 10))}`;
      return [
        "    <item>",
        `      <title>${escapeXml(title)}</title>`,
        `      <link>${escapeXml(link)}</link>`,
        `      <guid isPermaLink="false">${escapeXml(guid)}</guid>`,
        `      <pubDate>${escapeXml(toRfc2822(p.pushedAt))}</pubDate>`,
        `      <category>${escapeXml(p.category)}</category>`,
        `      <description>${escapeXml(desc)}</description>`,
        "    </item>",
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>BLOOD INDEX — Everything Built in Blood</title>",
    `    <link>${escapeXml(origin)}/</link>`,
    `    <atom:link href="${escapeXml(origin)}/feed.xml" rel="self" type="application/rss+xml" />`,
    "    <description>Live field index tracking releases, breakouts, and projects across the Blood programming language ecosystem (anomalyco/blood).</description>",
    "    <language>en-us</language>",
    `    <lastBuildDate>${escapeXml(lastBuild)}</lastBuildDate>`,
    "    <ttl>30</ttl>",
    itemXml,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");
}

export function renderJsonFeed(
  origin: string,
  projects: WorkerCatalogProject[],
  live: LiveSnapshot | null,
) {
  const items = sortRecentProjects(projects).slice(0, 40);
  return {
    version: "https://jsonfeed.org/version/1.1",
    title: "BLOOD INDEX — Everything Built in Blood",
    home_page_url: `${origin}/`,
    feed_url: `${origin}/feed.json`,
    description:
      "Live field index tracking releases, breakouts, and projects across the Blood programming language ecosystem (anomalyco/blood).",
    icon: `${origin}/apple-touch-icon.png`,
    favicon: `${origin}/favicon.ico`,
    language: "en-US",
    _blood_index: {
      synced_at: live?.syncedAt ?? null,
      indexed_projects: projects.length,
    },
    items: items.map((p) => {
      const url = `${origin}/p/${encodeURIComponent(p.slug)}`;
      const releasePart = p.latestRelease ? ` (${p.latestRelease})` : "";
      const locPart = p.bloodLoc
        ? ` · ${p.bloodLoc.toLocaleString("en-US")} LOC`
        : "";
      return {
        id: `${url}#${p.latestRelease || p.pushedAt.slice(0, 10)}`,
        url,
        external_url: p.githubUrl,
        title: `${p.name}${releasePart} — ${p.stars.toLocaleString("en-US")}★`,
        content_text: `${p.tagline} [${p.fullName} · ${p.category}${locPart}]`,
        date_modified: p.pushedAt,
        tags: [p.category, p.status, p.stackLayer].filter(Boolean),
        authors: p.builders.map((b) => ({
          name: b.name,
          url: `https://github.com/${encodeURIComponent(b.handle)}`,
        })),
      };
    }),
  };
}

export function renderSitemapXml(
  origin: string,
  projects: WorkerCatalogProject[],
  builders: WorkerCatalogBuilder[],
  asOfDate: string,
): string {
  const urls: Array<{ loc: string; lastmod: string; priority: string }> = [
    { loc: `${origin}/`, lastmod: asOfDate, priority: "1.0" },
    { loc: `${origin}/pulse`, lastmod: asOfDate, priority: "0.9" },
    { loc: `${origin}/stack`, lastmod: asOfDate, priority: "0.8" },
    { loc: `${origin}/graph`, lastmod: asOfDate, priority: "0.8" },
    { loc: `${origin}/feed`, lastmod: asOfDate, priority: "0.8" },
    { loc: `${origin}/team`, lastmod: asOfDate, priority: "0.8" },
  ];

  for (const p of projects) {
    urls.push({
      loc: `${origin}/p/${encodeURIComponent(p.slug)}`,
      lastmod: toIsoDate(p.pushedAt, asOfDate),
      priority: p.official ? "0.9" : p.stars >= 50 ? "0.7" : "0.6",
    });
  }

  for (const b of builders.slice(0, 200)) {
    urls.push({
      loc: `${origin}/team?builder=${encodeURIComponent(b.handle)}`,
      lastmod: asOfDate,
      priority: "0.5",
    });
  }

  const body = urls
    .map(
      (u) =>
        `  <url><loc>${escapeXml(u.loc)}</loc><lastmod>${escapeXml(u.lastmod)}</lastmod><priority>${u.priority}</priority></url>`,
    )
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    body,
    "</urlset>",
    "",
  ].join("\n");
}
