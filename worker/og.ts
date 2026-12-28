import { isExcludedRepo } from "../src/data/curation";
import type {
  LiveSnapshot,
  WorkerCatalogBuilder,
  WorkerCatalogProject,
} from "../src/data/types";
import { workerCatalog } from "./live";
import {
  renderBuilderOgSvg,
  renderPageOgSvg,
  renderProjectOgSvg,
  type PageCardInput,
} from "./ogCardSvg";

const DEFAULT_SITE_ORIGIN = "https://blood.minpeter.com";

export function resolveSiteOrigin(url: URL): string {
  if (url.hostname.endsWith(".minpeter.internal")) {
    return `https://${url.hostname}`;
  }
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
    return url.origin;
  }
  if (url.hostname === "blood.minpeter.com") {
    return "https://blood.minpeter.com";
  }
  return DEFAULT_SITE_ORIGIN;
}

export interface ResolvedOgMeta {
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  url: string;
  type: "website" | "article";
  jsonLd: Record<string, unknown>;
  noscriptHtml: string;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

export function findProjectByIdentifier(
  identifier: string | null | undefined,
  live?: LiveSnapshot | null,
): { project: WorkerCatalogProject; hasStaticPng: boolean } | null {
  if (!identifier) return null;
  const clean = identifier.trim().toLowerCase();
  if (!clean) return null;

  // Pass 1: exact static slug
  const bySlug = workerCatalog.projects.find(
    (p) => p.slug.toLowerCase() === clean,
  );
  if (bySlug) return { project: bySlug, hasStaticPng: true };

  // Pass 2: exact owner/repo fullName (supports /?project=anomalyco/blood)
  const byFull = workerCatalog.projects.find(
    (p) => p.fullName.toLowerCase() === clean,
  );
  if (byFull) return { project: byFull, hasStaticPng: true };

  // Pass 3: live newly discovered repos (with collision-safe owner-name slug)
  if (live?.newRepos?.length) {
    const staticSlugs = new Set(
      workerCatalog.projects.map((p) => p.slug.toLowerCase()),
    );
    for (const r of live.newRepos) {
      if (isExcludedRepo(r.fullName)) continue;
      const baseSlug = r.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
      const qualifiedSlug = `${r.owner}-${r.name}`
        .toLowerCase()
        .replace(/[^a-z0-9._-]+/g, "-");
      const effectiveSlug = staticSlugs.has(baseSlug) ? qualifiedSlug : baseSlug;
      if (
        effectiveSlug === clean ||
        r.fullName.toLowerCase() === clean ||
        (!staticSlugs.has(baseSlug) && r.name.toLowerCase() === clean)
      ) {
        const isOfficial = r.owner.toLowerCase() === "anomalyco";
        return {
          hasStaticPng: false,
          project: {
            slug: effectiveSlug,
            fullName: r.fullName,
            name: r.name,
            tagline:
              r.description ||
              `Newly discovered public Blood repository by @${r.owner}.`,
            category: isOfficial ? "Official & Core" : "DevTools & Awesome",
            status: isOfficial ? "official" : "new",
            official: isOfficial,
            stars: r.stars,
            forks: r.forks,
            bloodLoc: null,
            language: "Blood",
            latestRelease: r.latestRelease || null,
            pushedAt: r.pushedAt,
            githubUrl: r.htmlUrl,
            homepage: r.homepage || null,
            builders: [{ handle: r.owner, name: r.owner }],
            stackLayer: isOfficial ? "compiler" : "toolchain",
          },
        };
      }
    }
  }

  return null;
}

function findBuilder(
  handle: string | null | undefined,
): WorkerCatalogBuilder | null {
  if (!handle) return null;
  const clean = handle.trim().replace(/^@/, "").toLowerCase();
  return (
    workerCatalog.builders.find((b) => b.handle.toLowerCase() === clean) || null
  );
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function cleanSingleLine(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function countLiveMergedStats(live?: LiveSnapshot | null): {
  projectsCount: number;
  buildersCount: number;
} {
  const seenFull = new Set(
    workerCatalog.projects.map((p) => p.fullName.toLowerCase()),
  );
  const seenBuilders = new Set(
    workerCatalog.builders.map((b) => b.handle.toLowerCase()),
  );
  let extraProjects = 0;
  let extraBuilders = 0;
  for (const nr of live?.newRepos || []) {
    if (isExcludedRepo(nr.fullName)) continue;
    const fk = nr.fullName.toLowerCase();
    if (seenFull.has(fk)) continue;
    seenFull.add(fk);
    extraProjects++;
    const ok = nr.owner.toLowerCase();
    if (!seenBuilders.has(ok)) {
      seenBuilders.add(ok);
      extraBuilders++;
    }
  }
  return {
    projectsCount: workerCatalog.stats.indexedProjects + extraProjects,
    buildersCount: workerCatalog.stats.buildersCount + extraBuilders,
  };
}

function buildDirectoryNoscript(
  origin: string,
  heading: string,
  summary: string,
): string {
  const topLinks = workerCatalog.projects
    .slice(0, 12)
    .map(
      (p) =>
        `<li><a href="${escapeHtml(origin)}/p/${encodeURIComponent(p.slug)}">${escapeHtml(p.name)}</a> (${escapeHtml(p.fullName)}, ${p.stars.toLocaleString("en-US")}★) — ${escapeHtml(p.tagline)}</li>`,
    )
    .join("");
  return `<noscript><main style="max-width:720px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif;color:#f8f6f5;background:#000"><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(summary)}</p><p>Machine endpoints: <a href="${escapeHtml(origin)}/llms.txt">llms.txt</a> · <a href="${escapeHtml(origin)}/llms-full.txt">llms-full.txt</a> · <a href="${escapeHtml(origin)}/openapi.json">openapi.json</a> · <a href="${escapeHtml(origin)}/feed.xml">RSS</a> · <a href="${escapeHtml(origin)}/api/projects">JSON API</a></p><ul>${topLinks}</ul></main></noscript>`;
}

export function resolveOgMeta(
  url: URL,
  live?: LiveSnapshot | null,
): ResolvedOgMeta {
  const origin = resolveSiteOrigin(url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const liveStats = countLiveMergedStats(live);

  // 1. Project via /p/<slug>, /?product=<slug>, /?item=<slug>, or /?project=<owner/repo|slug>
  const pathProductMatch = path.match(/^\/p\/([^/]+)$/i);
  const queryProductSlug =
    url.searchParams.get("product") ||
    url.searchParams.get("item") ||
    url.searchParams.get("project");
  const projectSlug = pathProductMatch?.[1]
    ? safeDecodeURIComponent(pathProductMatch[1])
    : queryProductSlug;

  const projectMatch = findProjectByIdentifier(projectSlug, live);
  if (projectMatch) {
    const { project, hasStaticPng } = projectMatch;
    const liveRepo = live?.repos?.[project.fullName.toLowerCase()];
    const stars = Math.max(project.stars, liveRepo?.stars ?? 0);
    const release = liveRepo?.latestRelease || project.latestRelease;
    const extras = [
      project.category,
      stars > 0 ? `${formatCompact(stars)} stars` : null,
      project.bloodLoc ? `${formatCompact(project.bloodLoc)} LOC` : null,
      release || null,
    ]
      .filter(Boolean)
      .join(" · ");

    const ext = hasStaticPng ? "png" : "svg";
    const canonicalUrl = `${origin}/p/${encodeURIComponent(project.slug)}`;
    const title = `${project.name} — BLOOD INDEX`;
    const description = cleanSingleLine(
      `${project.tagline}${extras ? ` (${extras})` : ""}`,
    );
    return {
      title,
      description,
      image: `${origin}/og/product/${encodeURIComponent(project.slug)}.${ext}`,
      imageAlt: `${project.name} (${project.fullName}) Blood Index telemetry card`,
      url: canonicalUrl,
      type: "article",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "SoftwareSourceCode",
        name: project.name,
        description: project.tagline,
        url: canonicalUrl,
        codeRepository: project.githubUrl,
        programmingLanguage: "Blood",
        ...(release ? { version: release } : {}),
        author: project.builders.map((b) => ({
          "@type": "Person",
          name: b.name,
          url: `https://github.com/${encodeURIComponent(b.handle)}`,
        })),
      },
      noscriptHtml: `<noscript><main style="max-width:720px;margin:2rem auto;padding:1rem;font-family:system-ui,sans-serif;color:#f8f6f5;background:#000"><h1>${escapeHtml(project.name)}</h1><p>${escapeHtml(description)}</p><p><a href="${escapeHtml(project.githubUrl)}">GitHub: ${escapeHtml(project.fullName)}</a> · <a href="${escapeHtml(origin)}/api/projects/${encodeURIComponent(project.slug)}">JSON Dossier</a> · <a href="${escapeHtml(origin)}/">All Blood Projects</a></p></main></noscript>`,
    };
  }

  // 2. Builder via /team?builder=<handle>
  const builderParam = url.searchParams.get("builder");
  if (
    (path === "/team" || path === "/") &&
    builderParam &&
    builderParam !== "all"
  ) {
    const builder = findBuilder(builderParam);
    if (builder) {
      const title = `${builder.name} (@${builder.handle}) — BLOOD INDEX`;
      const description = cleanSingleLine(
        `${builder.role} · ${builder.projectSlugs.length} indexed Blood projects (${formatCompact(builder.totalStars)} stars). ${builder.bio}`,
      ).slice(0, 220);
      const canonicalUrl = `${origin}/team?builder=${encodeURIComponent(builder.handle)}`;
      return {
        title,
        description,
        image: `${origin}/og/builder/${encodeURIComponent(builder.handle.toLowerCase())}.png`,
        imageAlt: `${builder.name} (@${builder.handle}) Blood Index builder profile card`,
        url: canonicalUrl,
        type: "article",
        jsonLd: {
          "@context": "https://schema.org",
          "@type": builder.isOrg ? "Organization" : "Person",
          name: builder.name,
          alternateName: `@${builder.handle}`,
          url: canonicalUrl,
          sameAs: [`https://github.com/${encodeURIComponent(builder.handle)}`],
        },
        noscriptHtml: buildDirectoryNoscript(origin, title, description),
      };
    }
  }

  // 3. Dedicated pages (with live-synced project & builder counts)
  const pageMap: Record<
    string,
    { page: PageCardInput["page"]; title: string; description: string }
  > = {
    "/graph": {
      page: "graph",
      title: "Constellation Graph — BLOOD INDEX",
      description: `Interactive builder × project and package dependency constellation exploring ${liveStats.buildersCount} Blood builders across ${liveStats.projectsCount} curated projects.`,
    },
    "/feed": {
      page: "feed",
      title: "Field Log — BLOOD INDEX",
      description: `${workerCatalog.stats.dispatchesCount} chronological compiler releases, community launches, and ecosystem milestones across Blood.`,
    },
    "/team": {
      page: "team",
      title: "Builders — BLOOD INDEX",
      description: `Directory of ${liveStats.buildersCount} engineers and indie builders shipping compilers, AI engines, native apps, and games in Blood.`,
    },
    "/pulse": {
      page: "pulse",
      title: "Ecosystem Pulse — BLOOD INDEX",
      description: `${workerCatalog.stats.ecosystemRepos.toLocaleString("en-US")}+ public repos and ${(workerCatalog.stats.ecosystemLoc / 1_000_000).toFixed(1)}M lines of Blood — unique vs. vendored LOC purity, compiler hardening, and star velocity.`,
    },
    "/stack": {
      page: "stack",
      title: "The Blood Stack — BLOOD INDEX",
      description:
        "From the self-hosting Blood compiler and Thorn toolchain up to BloodDB, Blood Native, llama.blood, and Bloodpack — plus capability readiness across std/ and pkg/.",
    },
    "/table": {
      page: "index",
      title: "Catalog Table — BLOOD INDEX",
      description: `Sortable tabular index of ${liveStats.projectsCount} curated Blood projects by stars, LOC, release tag, and target platforms.`,
    },
  };

  const matchedPage = pageMap[path];
  if (matchedPage) {
    const canonicalUrl = `${origin}${path}`;
    return {
      title: matchedPage.title,
      description: matchedPage.description,
      image: `${origin}/og/page/${matchedPage.page}.png`,
      imageAlt: `${matchedPage.title} preview card`,
      url: canonicalUrl,
      type: "website",
      jsonLd: {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: matchedPage.title,
        description: matchedPage.description,
        url: canonicalUrl,
      },
      noscriptHtml: buildDirectoryNoscript(
        origin,
        matchedPage.title,
        matchedPage.description,
      ),
    };
  }

  const homeTitle = "BLOOD INDEX — Everything Built in Blood";
  const homeDesc = `Live field radar tracking ${liveStats.projectsCount} curated Blood projects, ${workerCatalog.stats.ecosystemRepos.toLocaleString("en-US")}+ public repos, and ${(workerCatalog.stats.ecosystemLoc / 1_000_000).toFixed(1)}M lines of Blood.`;
  return {
    title: homeTitle,
    description: homeDesc,
    image: `${origin}/og/page/index.png`,
    imageAlt: "BLOOD INDEX — Live field radar of the Blood programming language ecosystem",
    url: `${origin}/`,
    type: "website",
    jsonLd: {
      "@context": "https://schema.org",
      "@graph": [
        {
          "@type": "WebSite",
          name: "BLOOD INDEX",
          url: `${origin}/`,
          description: homeDesc,
          potentialAction: {
            "@type": "SearchAction",
            target: `${origin}/?q={search_term_string}`,
            "query-input": "required name=search_term_string",
          },
        },
        {
          "@type": "Dataset",
          name: "Blood Programming Language Ecosystem Index",
          description: homeDesc,
          url: `${origin}/api/projects`,
          license: "https://opensource.org/licenses/MIT",
          distribution: [
            {
              "@type": "DataDownload",
              encodingFormat: "application/json",
              contentUrl: `${origin}/api/projects`,
            },
            {
              "@type": "DataDownload",
              encodingFormat: "application/rss+xml",
              contentUrl: `${origin}/feed.xml`,
            },
          ],
        },
      ],
    },
    noscriptHtml: buildDirectoryNoscript(origin, homeTitle, homeDesc),
  };
}

export function rewriteHtmlWithOg(
  response: Response,
  meta: ResolvedOgMeta,
): Response {
  const safeJsonLd = JSON.stringify(meta.jsonLd).replace(/</g, "\\u003c");

  const rewriter = new HTMLRewriter()
    .on("title", {
      element(el) {
        el.setInnerContent(meta.title);
      },
    })
    .on('meta[name="description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('meta[property="og:title"]', {
      element(el) {
        el.setAttribute("content", meta.title);
      },
    })
    .on('meta[property="og:description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('meta[property="og:image"]', {
      element(el) {
        el.setAttribute("content", meta.image);
      },
    })
    .on('meta[property="og:image:alt"]', {
      element(el) {
        el.setAttribute("content", meta.imageAlt);
      },
    })
    .on('meta[property="og:url"]', {
      element(el) {
        el.setAttribute("content", meta.url);
      },
    })
    .on('meta[property="og:type"]', {
      element(el) {
        el.setAttribute("content", meta.type);
      },
    })
    .on('meta[name="twitter:card"]', {
      element(el) {
        el.setAttribute("content", "summary_large_image");
      },
    })
    .on('meta[name="twitter:title"]', {
      element(el) {
        el.setAttribute("content", meta.title);
      },
    })
    .on('meta[name="twitter:description"]', {
      element(el) {
        el.setAttribute("content", meta.description);
      },
    })
    .on('meta[name="twitter:image"]', {
      element(el) {
        el.setAttribute("content", meta.image);
      },
    })
    .on('meta[name="twitter:image:alt"]', {
      element(el) {
        el.setAttribute("content", meta.imageAlt);
      },
    })
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", meta.url);
      },
    })
    .on("head", {
      element(el) {
        el.append(
          `<script type="application/ld+json">${safeJsonLd}</script>`,
          { html: true },
        );
      },
    })
    .on("#root", {
      element(el) {
        el.append(meta.noscriptHtml, { html: true });
      },
    });

  const rewritten = rewriter.transform(response);
  const headers = new Headers(rewritten.headers);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set(
    "Cache-Control",
    "public, max-age=120, stale-while-revalidate=600",
  );
  return new Response(rewritten.body, {
    status: 200,
    headers,
  });
}

export function renderDynamicOgSvgForPath(
  pathname: string,
  live?: LiveSnapshot | null,
  siteHost?: string,
): string | null {
  const productMatch = pathname.match(/^\/og\/product\/([^/]+)\.svg$/i);
  if (productMatch?.[1]) {
    const slug = safeDecodeURIComponent(productMatch[1]);
    if (!slug) return null;
    const match = findProjectByIdentifier(slug, live);
    if (match) {
      const { project } = match;
      const liveRepo = live?.repos?.[project.fullName.toLowerCase()];
      return renderProjectOgSvg({
        project,
        liveStars: liveRepo?.stars,
        liveRelease: liveRepo?.latestRelease,
        siteHost,
      });
    }
    return null;
  }

  const builderMatch = pathname.match(/^\/og\/builder\/([^/]+)\.svg$/i);
  if (builderMatch?.[1]) {
    const handle = safeDecodeURIComponent(builderMatch[1]);
    if (!handle) return null;
    const builder = findBuilder(handle);
    if (!builder) return null;
    const projectNames = builder.projectSlugs
      .map((s) => findProjectByIdentifier(s)?.project.name || s)
      .filter(Boolean);
    return renderBuilderOgSvg({ builder, projectNames, siteHost });
  }

  const pageMatch = pathname.match(
    /^\/og\/page\/(index|graph|feed|team|pulse|stack)\.svg$/i,
  );
  if (pageMatch?.[1]) {
    return renderPageOgSvg({
      page: pageMatch[1].toLowerCase() as PageCardInput["page"],
      catalog: workerCatalog,
      siteHost,
    });
  }

  return null;
}
