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

const DEFAULT_SITE_ORIGIN = "https://blood.minpeter.internal";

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
  url: string;
  type: "website" | "article";
}

function safeDecodeURIComponent(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

function findProject(
  slug: string | null | undefined,
): WorkerCatalogProject | null {
  if (!slug) return null;
  const clean = slug.trim().toLowerCase();
  return (
    workerCatalog.projects.find((p) => p.slug.toLowerCase() === clean) || null
  );
}

function findProjectWithLive(
  slug: string | null | undefined,
  live?: LiveSnapshot | null,
): { project: WorkerCatalogProject; hasStaticPng: boolean } | null {
  const staticMatch = findProject(slug);
  if (staticMatch) return { project: staticMatch, hasStaticPng: true };
  if (!slug || !live?.newRepos?.length) return null;
  const clean = slug.trim().toLowerCase();
  const liveNew = live.newRepos.find(
    (r) =>
      !isExcludedRepo(r.fullName) &&
      (r.name.toLowerCase() === clean ||
        r.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-") === clean),
  );
  if (!liveNew) return null;
  const normalizedSlug = liveNew.name
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-");
  const isOfficial = liveNew.owner.toLowerCase() === "anomalyco";
  return {
    hasStaticPng: false,
    project: {
      slug: normalizedSlug,
      fullName: liveNew.fullName,
      name: liveNew.name,
      tagline:
        liveNew.description ||
        `Newly discovered public Blood repository by @${liveNew.owner}.`,
      category: isOfficial ? "Official & Core" : "DevTools & Awesome",
      status: isOfficial ? "official" : "new",
      official: isOfficial,
      stars: liveNew.stars,
      forks: liveNew.forks,
      bloodLoc: null,
      language: "Blood",
      latestRelease: liveNew.latestRelease || null,
      pushedAt: liveNew.pushedAt,
      githubUrl: liveNew.htmlUrl,
      homepage: liveNew.homepage || null,
      builders: [{ handle: liveNew.owner, name: liveNew.owner }],
      stackLayer: isOfficial ? "compiler" : "toolchain",
    },
  };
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

export function resolveOgMeta(
  url: URL,
  live?: LiveSnapshot | null,
): ResolvedOgMeta {
  const origin = resolveSiteOrigin(url);
  const path = url.pathname.replace(/\/+$/, "") || "/";

  // 1. Project via /p/<slug>, /?product=<slug>, or /?item=<slug>
  const pathProductMatch = path.match(/^\/p\/([^/]+)$/i);
  const queryProductSlug =
    url.searchParams.get("product") || url.searchParams.get("item");
  const projectSlug = pathProductMatch?.[1]
    ? safeDecodeURIComponent(pathProductMatch[1])
    : queryProductSlug;

  const projectMatch = findProjectWithLive(projectSlug, live);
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
    return {
      title: `${project.name} — BLOOD INDEX`,
      description: cleanSingleLine(
        `${project.tagline}${extras ? ` (${extras})` : ""}`,
      ),
      image: `${origin}/og/product/${encodeURIComponent(project.slug)}.${ext}`,
      url: `${origin}/p/${encodeURIComponent(project.slug)}`,
      type: "article",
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
      return {
        title: `${builder.name} (@${builder.handle}) — BLOOD INDEX`,
        description: cleanSingleLine(
          `${builder.role} · ${builder.projectSlugs.length} indexed Blood projects (${formatCompact(builder.totalStars)} stars). ${builder.bio}`,
        ).slice(0, 220),
        image: `${origin}/og/builder/${encodeURIComponent(builder.handle.toLowerCase())}.png`,
        url: `${origin}/team?builder=${encodeURIComponent(builder.handle)}`,
        type: "article",
      };
    }
  }

  // 3. Dedicated pages
  const pageMap: Record<
    string,
    { page: PageCardInput["page"]; title: string; description: string }
  > = {
    "/graph": {
      page: "graph",
      title: "Constellation Graph — BLOOD INDEX",
      description: `Interactive builder × project constellation exploring ${workerCatalog.stats.buildersCount} Blood builders across ${workerCatalog.stats.indexedProjects} curated projects.`,
    },
    "/feed": {
      page: "feed",
      title: "Field Log — BLOOD INDEX",
      description: `${workerCatalog.stats.dispatchesCount} chronological compiler releases, community launches, and ecosystem milestones across Blood.`,
    },
    "/team": {
      page: "team",
      title: "Builders — BLOOD INDEX",
      description: `Directory of ${workerCatalog.stats.buildersCount} engineers and indie builders shipping compilers, AI engines, native apps, and games in Blood.`,
    },
    "/pulse": {
      page: "pulse",
      title: "Ecosystem Pulse — BLOOD INDEX",
      description: `${workerCatalog.stats.ecosystemRepos.toLocaleString("en-US")}+ public repos and ${(workerCatalog.stats.ecosystemLoc / 1_000_000).toFixed(1)}M lines of Blood — velocity, star growth, and LOC leaderboard.`,
    },
    "/stack": {
      page: "stack",
      title: "The Blood Stack — BLOOD INDEX",
      description:
        "From the self-hosting Blood compiler and Thorn toolchain up to BloodDB, Blood Native, llama.blood, and Bloodpack.",
    },
  };

  const matchedPage = pageMap[path];
  if (matchedPage) {
    return {
      title: matchedPage.title,
      description: matchedPage.description,
      image: `${origin}/og/page/${matchedPage.page}.png`,
      url: `${origin}${path}`,
      type: "website",
    };
  }

  return {
    title: "BLOOD INDEX — Everything Built in Blood",
    description: `Live field radar tracking ${workerCatalog.stats.indexedProjects} curated Blood projects, ${workerCatalog.stats.ecosystemRepos.toLocaleString("en-US")}+ public repos, and ${(workerCatalog.stats.ecosystemLoc / 1_000_000).toFixed(1)}M lines of Blood.`,
    image: `${origin}/og/page/index.png`,
    url: `${origin}/`,
    type: "website",
  };
}

export function rewriteHtmlWithOg(
  response: Response,
  meta: ResolvedOgMeta,
): Response {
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
    .on('link[rel="canonical"]', {
      element(el) {
        el.setAttribute("href", meta.url);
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
    const match = findProjectWithLive(slug, live);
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
      .map((s) => findProject(s)?.name || s)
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
