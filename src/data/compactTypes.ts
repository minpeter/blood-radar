import type {
  BloodDataset,
  BloodProjectItem,
  BuilderCredit,
  BuilderProfile,
  DispatchItem,
  EcosystemPulse,
  ProjectCategory,
  ProjectStatus,
  StackLayer,
} from "./types";

const GITHUB_PREFIX = "https://github.com/";
const AVATAR_PREFIX = "https://avatars.githubusercontent.com/u/";
const AVATAR_SUFFIX = "?v=4";

const RE_GROSS_HIGHLIGHT =
  /^([\d,]+) gross lines of Blood across ([\d,]+) \.blood files \(Awesome Blood LOC audit\)\.$/;
const RE_DEDUP_HIGHLIGHT =
  /^([\d,]+) deduplicated Blood code lines \((\d+)% Blood share across ([\d,]+) files\)\.$/;
const RE_RELEASE_HIGHLIGHT =
  /^Latest published release: (.+) \((\d{4}-\d{2}-\d{2})\)\.$/;
const RE_LICENSE_HIGHLIGHT = /^Licensed under (.+)\.$/;

export type CompactBuilderCredit =
  | string
  | [handle: string, nameOrEmpty: string]
  | [handle: string, nameOrEmpty: string, commits: number];

export type CompactHighlight =
  | string
  | ["g", files: number]
  | ["g", files: number, loc: number]
  | ["u", loc: number, pct: number, files: number]
  | ["r", date: string]
  | ["r", date: string, tag: string]
  | ["l", license: string];

export interface CompactProject {
  s: string; // slug
  f: string; // fullName
  n: string; // name
  t: string; // tagline
  d?: string; // description (omitted when === tagline)
  c: ProjectCategory;
  st: ProjectStatus;
  ft?: 1; // featured
  of?: 1; // official
  stars: number;
  forks: number;
  loc?: number; // bloodLoc
  bs?: number; // bloodShare
  rel?: string; // latestRelease
  pa: string; // pushedAt
  hp?: string; // homepage
  gh?: string; // githubUrl (omitted when === https://github.com/${fullName})
  b: CompactBuilderCredit[];
  hi?: CompactHighlight[]; // highlights (template-packed when standard)
  tp?: string[]; // topics
  sl: string; // stackLayer
  tg: string[]; // targets
}

export interface CompactCoreBuilder {
  h: string; // handle
  n?: string; // name (omitted when === handle)
  gl?: string; // githubLogin (omitted when === handle)
  gh?: string; // githubUrl (omitted when === https://github.com/${githubLogin})
  av: string; // packed avatar ("u:<id>" or full URL)
  ps: string[]; // projectSlugs
  ts: number; // totalStars
  tl: number; // totalLoc
  org?: 1; // isOrg
  dc?: number; // dispatchCount (so /team doesn't need dispatches.json)
}

export interface CompactBuilderExtra {
  r: string; // role
  bio: string;
  fl?: number; // followers
  w?: string; // website
  l?: string; // location
  x?: string; // xUrl
}

export type CompactBuildersExtraMap = Record<string, CompactBuilderExtra>;

export interface CompactDispatch {
  id: string;
  dt: string; // date
  k: DispatchItem["kind"];
  bh: string; // builderHandle
  bn?: string; // builderName (omitted when matching core builder)
  ba?: string; // packed builderAvatar (omitted when matching core builder)
  ps?: string; // projectSlug
  pn: string; // projectName
  tg?: string; // tag
  sm: string; // summary
  u: string; // url ("gh:..." when under https://github.com/)
}

export interface CompactPulseSummary {
  capturedAt: string;
  awesomeSnapshotDate: string;
  totalTrackedRepos: number;
  awesomeGrossLoc: number;
  topicBloodLangCount: number;
  coreStars: number;
  coreForks: number;
  coreLatestRelease: string;
}

export interface CompactCoreCatalog {
  g: string; // generatedAt
  d: string; // asOfDate
  s: BloodDataset["stats"] & { stackLayersCount: number };
  ps: CompactPulseSummary;
  b: CompactCoreBuilder[];
  p: CompactProject[];
}

export interface SplitClientCatalog {
  core: CompactCoreCatalog;
  buildersExtra: CompactBuildersExtraMap;
  dispatches: CompactDispatch[];
  pulse: EcosystemPulse;
  stack: StackLayer[];
}

export function packAvatarUrl(url: string): string {
  if (url.startsWith(AVATAR_PREFIX) && url.endsWith(AVATAR_SUFFIX)) {
    const id = url.slice(AVATAR_PREFIX.length, -AVATAR_SUFFIX.length);
    if (/^\d+$/.test(id)) return `u:${id}`;
  }
  return url;
}

export function unpackAvatarUrl(packed: string): string {
  if (packed.startsWith("u:")) {
    return `${AVATAR_PREFIX}${packed.slice(2)}${AVATAR_SUFFIX}`;
  }
  return packed;
}

export function packGithubUrl(url: string): string {
  if (url.startsWith(GITHUB_PREFIX)) {
    return `gh:${url.slice(GITHUB_PREFIX.length)}`;
  }
  return url;
}

export function unpackGithubUrl(packed: string): string {
  if (packed.startsWith("gh:")) {
    return `${GITHUB_PREFIX}${packed.slice(3)}`;
  }
  return packed;
}

function packHighlight(
  h: string,
  bloodLoc: number | null,
  latestRelease: string | null,
): CompactHighlight {
  let m = h.match(RE_GROSS_HIGHLIGHT);
  if (m) {
    const loc = Number(m[1].replace(/,/g, ""));
    const files = Number(m[2].replace(/,/g, ""));
    return loc === bloodLoc ? ["g", files] : ["g", files, loc];
  }
  m = h.match(RE_DEDUP_HIGHLIGHT);
  if (m) {
    const loc = Number(m[1].replace(/,/g, ""));
    const pct = Number(m[2]);
    const files = Number(m[3].replace(/,/g, ""));
    return ["u", loc, pct, files];
  }
  m = h.match(RE_RELEASE_HIGHLIGHT);
  if (m) {
    return m[1] === latestRelease ? ["r", m[2]] : ["r", m[2], m[1]];
  }
  m = h.match(RE_LICENSE_HIGHLIGHT);
  if (m) {
    return ["l", m[1]];
  }
  return h;
}

function unpackHighlight(
  entry: CompactHighlight,
  bloodLoc: number | null,
  latestRelease: string | null,
): string {
  if (typeof entry === "string") return entry;
  switch (entry[0]) {
    case "g": {
      const files = entry[1];
      const loc = entry[2] ?? bloodLoc ?? 0;
      return `${loc.toLocaleString("en-US")} gross lines of Blood across ${files.toLocaleString("en-US")} .blood files (Awesome Blood LOC audit).`;
    }
    case "u": {
      const [, loc, pct, files] = entry;
      return `${loc.toLocaleString("en-US")} deduplicated Blood code lines (${pct}% Blood share across ${files.toLocaleString("en-US")} files).`;
    }
    case "r": {
      const date = entry[1];
      const tag = entry[2] ?? latestRelease ?? "";
      return `Latest published release: ${tag} (${date}).`;
    }
    case "l":
      return `Licensed under ${entry[1]}.`;
  }
}

export function encodeSplitClientCatalog(
  dataset: BloodDataset,
): SplitClientCatalog {
  const builderByHandle = new Map<string, BuilderProfile>();
  for (const b of dataset.builders) {
    builderByHandle.set(b.handle.toLowerCase(), b);
  }

  const dispatchCountByBuilder = new Map<string, number>();
  for (const d of dataset.dispatches) {
    const key = d.builderHandle.toLowerCase();
    dispatchCountByBuilder.set(key, (dispatchCountByBuilder.get(key) || 0) + 1);
  }

  const compactBuilders: CompactCoreBuilder[] = dataset.builders.map((b) => {
    const entry: CompactCoreBuilder = {
      h: b.handle,
      av: packAvatarUrl(b.avatar),
      ps: b.projectSlugs,
      ts: b.totalStars,
      tl: b.totalLoc,
    };
    if (b.name !== b.handle) entry.n = b.name;
    if (b.githubLogin !== b.handle) entry.gl = b.githubLogin;
    if (b.githubUrl !== `${GITHUB_PREFIX}${b.githubLogin}`) {
      entry.gh = b.githubUrl;
    }
    if (b.isOrg) entry.org = 1;
    const dc = dispatchCountByBuilder.get(b.handle.toLowerCase()) || 0;
    if (dc > 0) entry.dc = dc;
    return entry;
  });

  const buildersExtra: CompactBuildersExtraMap = {};
  for (const b of dataset.builders) {
    const extra: CompactBuilderExtra = {
      r: b.role,
      bio: b.bio,
    };
    if (b.followers !== null) extra.fl = b.followers;
    if (b.website !== null) extra.w = b.website;
    if (b.location !== null) extra.l = b.location;
    if (b.xUrl !== null) extra.x = b.xUrl;
    buildersExtra[b.handle.toLowerCase()] = extra;
  }

  const compactProjects: CompactProject[] = dataset.projects.map((p) => {
    const entry: CompactProject = {
      s: p.slug,
      f: p.fullName,
      n: p.name,
      t: p.tagline,
      c: p.category,
      st: p.status,
      stars: p.stars,
      forks: p.forks,
      pa: p.pushedAt,
      sl: p.stackLayer,
      tg: p.targets,
      b: p.builders.map((credit): CompactBuilderCredit => {
        const prof = builderByHandle.get(credit.handle.toLowerCase());
        const sameName = Boolean(prof && prof.name === credit.name);
        if (sameName && credit.commits === undefined) {
          return credit.handle;
        }
        if (credit.commits !== undefined) {
          return [credit.handle, sameName ? "" : credit.name, credit.commits];
        }
        return [credit.handle, credit.name];
      }),
    };
    if (p.description !== p.tagline) entry.d = p.description;
    if (p.featured) entry.ft = 1;
    if (p.official) entry.of = 1;
    if (p.bloodLoc !== null) entry.loc = p.bloodLoc;
    if (p.bloodShare !== null) entry.bs = p.bloodShare;
    if (p.latestRelease !== null) entry.rel = p.latestRelease;
    if (p.homepage !== null) entry.hp = p.homepage;
    if (p.githubUrl !== `${GITHUB_PREFIX}${p.fullName}`) entry.gh = p.githubUrl;
    if (p.highlights.length > 0) {
      entry.hi = p.highlights.map((h) =>
        packHighlight(h, p.bloodLoc, p.latestRelease),
      );
    }
    if (p.topics.length > 0) entry.tp = p.topics;
    return entry;
  });

  const compactDispatches: CompactDispatch[] = dataset.dispatches.map((d) => {
    const prof = builderByHandle.get(d.builderHandle.toLowerCase());
    const entry: CompactDispatch = {
      id: d.id,
      dt: d.date,
      k: d.kind,
      bh: d.builderHandle,
      pn: d.projectName,
      sm: d.summary,
      u: packGithubUrl(d.url),
    };
    if (!prof || prof.name !== d.builderName) entry.bn = d.builderName;
    if (!prof || prof.avatar !== d.builderAvatar) {
      entry.ba = packAvatarUrl(d.builderAvatar);
    }
    if (d.projectSlug !== null) entry.ps = d.projectSlug;
    if (d.tag !== undefined && d.tag !== null) entry.tg = d.tag;
    return entry;
  });

  const core: CompactCoreCatalog = {
    g: dataset.generatedAt,
    d: dataset.asOfDate,
    s: {
      ...dataset.stats,
      stackLayersCount: dataset.stackLayers.length,
    },
    ps: {
      capturedAt: dataset.pulse.capturedAt,
      awesomeSnapshotDate: dataset.pulse.awesomeSnapshotDate,
      totalTrackedRepos: dataset.pulse.totalTrackedRepos,
      awesomeGrossLoc: dataset.pulse.awesomeGrossLoc,
      topicBloodLangCount: dataset.pulse.topicBloodLangCount,
      coreStars: dataset.pulse.coreStars,
      coreForks: dataset.pulse.coreForks,
      coreLatestRelease: dataset.pulse.coreLatestRelease,
    },
    b: compactBuilders,
    p: compactProjects,
  };

  return {
    core,
    buildersExtra,
    dispatches: compactDispatches,
    pulse: dataset.pulse,
    stack: dataset.stackLayers,
  };
}

export interface DecodedCoreCatalog {
  dataset: BloodDataset;
  dispatchCountByBuilder: Map<string, number>;
  stackLayersCount: number;
}

export function decodeCoreCatalog(core: CompactCoreCatalog): DecodedCoreCatalog {
  const dispatchCountByBuilder = new Map<string, number>();
  const builderNameByHandle = new Map<string, string>();

  const builders: BuilderProfile[] = core.b.map((b) => {
    const login = b.gl ?? b.h;
    const name = b.n ?? b.h;
    const key = b.h.toLowerCase();
    builderNameByHandle.set(key, name);
    if (b.dc && b.dc > 0) {
      dispatchCountByBuilder.set(key, b.dc);
    }
    return {
      handle: b.h,
      githubLogin: login,
      name,
      role: "",
      bio: "",
      avatar: unpackAvatarUrl(b.av),
      followers: null,
      website: null,
      location: null,
      xUrl: null,
      githubUrl: b.gh ?? `${GITHUB_PREFIX}${login}`,
      projectSlugs: b.ps,
      totalStars: b.ts,
      totalLoc: b.tl,
      isOrg: Boolean(b.org),
    };
  });

  const projects: BloodProjectItem[] = core.p.map((p) => {
    const credits: BuilderCredit[] = p.b.map((c) => {
      if (typeof c === "string") {
        return {
          handle: c,
          name: builderNameByHandle.get(c.toLowerCase()) ?? c,
        };
      }
      const [handle, nameOrEmpty, commits] = c;
      const resolvedName =
        nameOrEmpty || builderNameByHandle.get(handle.toLowerCase()) || handle;
      return commits !== undefined
        ? { handle, name: resolvedName, commits }
        : { handle, name: resolvedName };
    });

    const bloodLoc = p.loc ?? null;
    const latestRelease = p.rel ?? null;

    return {
      slug: p.s,
      fullName: p.f,
      name: p.n,
      tagline: p.t,
      description: p.d ?? p.t,
      category: p.c,
      status: p.st,
      ...(p.ft ? { featured: true } : {}),
      ...(p.of ? { official: true } : {}),
      stars: p.stars,
      forks: p.forks,
      bloodLoc,
      bloodFiles: null,
      bloodShare: p.bs ?? null,
      language: "Blood",
      license: null,
      latestRelease,
      pushedAt: p.pa,
      createdAt: "",
      homepage: p.hp ?? null,
      githubUrl: p.gh ?? `${GITHUB_PREFIX}${p.f}`,
      builders: credits,
      highlights: p.hi
        ? p.hi.map((h) => unpackHighlight(h, bloodLoc, latestRelease))
        : [],
      topics: p.tp ?? [],
      stackLayer: p.sl,
      targets: p.tg,
    };
  });

  const { stackLayersCount, ...stats } = core.s;
  const pulse: EcosystemPulse = {
    capturedAt: core.ps.capturedAt,
    awesomeSnapshotDate: core.ps.awesomeSnapshotDate,
    totalTrackedRepos: core.ps.totalTrackedRepos,
    bloodWatchRepos: 0,
    bloodWatchOwners: 0,
    bloodWatchUniqueFiles: 0,
    bloodWatchUniqueLoc: 0,
    awesomeEntries: 0,
    awesomeGrossLoc: core.ps.awesomeGrossLoc,
    awesomeFiles: 0,
    topicBloodLangCount: core.ps.topicBloodLangCount,
    coreStars: core.ps.coreStars,
    coreForks: core.ps.coreForks,
    coreLatestRelease: core.ps.coreLatestRelease,
    coreAreas: [],
    repoCreation: [],
    starHistory: [],
    topLocRepos: [],
  };

  return {
    dataset: {
      generatedAt: core.g,
      asOfDate: core.d,
      stats,
      pulse,
      projects,
      builders,
      dispatches: [],
      stackLayers: [],
    },
    dispatchCountByBuilder,
    stackLayersCount: stackLayersCount || 7,
  };
}

export function hydrateBuildersWithExtra(
  builders: BuilderProfile[],
  extra: CompactBuildersExtraMap | null,
): BuilderProfile[] {
  if (!extra) return builders;
  return builders.map((b) => {
    const detail = extra[b.handle.toLowerCase()];
    if (!detail) return b;
    return {
      ...b,
      role: detail.r,
      bio: detail.bio,
      followers: detail.fl ?? null,
      website: detail.w ?? null,
      location: detail.l ?? null,
      xUrl: detail.x ?? null,
    };
  });
}

export function decodeDispatches(
  compact: CompactDispatch[],
  builderMap: Map<string, BuilderProfile>,
): DispatchItem[] {
  return compact.map((d) => {
    const prof = builderMap.get(d.bh.toLowerCase());
    return {
      id: d.id,
      date: d.dt,
      kind: d.k,
      builderHandle: d.bh,
      builderName: d.bn ?? prof?.name ?? d.bh,
      builderAvatar: d.ba
        ? unpackAvatarUrl(d.ba)
        : prof?.avatar ??
          `https://github.com/${encodeURIComponent(d.bh)}.png?size=96`,
      projectSlug: d.ps ?? null,
      projectName: d.pn,
      tag: d.tg ?? null,
      summary: d.sm,
      url: unpackGithubUrl(d.u),
    };
  });
}
