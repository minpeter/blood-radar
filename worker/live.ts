import rawCatalog from "../src/data/workerCatalog.json";
import type {
  LiveRepoSnapshot,
  LiveSnapshot,
  WorkerCatalog,
} from "../src/data/types";

export const workerCatalog = rawCatalog as WorkerCatalog;

export interface WorkerEnv {
  ASSETS: Fetcher;
  LIVE_KV?: KVNamespace;
  GITHUB_TOKEN?: string;
}

const KV_SNAPSHOT_KEY = "blood-index:live:v1";
const SNAPSHOT_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 days
const STALE_AFTER_MS = 1000 * 60 * 60 * 6; // 6 hours
const DEGRADED_STALE_AFTER_MS = 1000 * 60 * 5; // 5 minutes
const MANUAL_REFRESH_COOLDOWN_MS = 1000 * 60 * 5; // 5 minutes

type ETagMap = Record<string, string>;

interface StoredLiveRecord {
  version: 2;
  snapshot: LiveSnapshot;
  etags: ETagMap;
}

let inFlightSync: Promise<LiveSnapshot> | null = null;
let memoryFallbackRecord: StoredLiveRecord | null = null;

const RELEASE_WATCH_REPOS: Array<{ owner: string; repo: string }> = [
  { owner: "anomalyco", repo: "blood" },
  { owner: "anomalyco", repo: "bloodshot" },
  { owner: "anomalyco", repo: "thorn" },
  { owner: "anomalyco", repo: "blood-web" },
  { owner: "anomalyco", repo: "blood-watch" },
  { owner: "minpeter", repo: "batuin" },
  { owner: "ananjaemin", repo: "bloodpack" },
  { owner: "erkamyaman", repo: "blood-native" },
  { owner: "Heman10x-NGU", repo: "llama.blood" },
  { owner: "hashgraph-online", repo: "blood-scanner" },
  { owner: "orhun", repo: "batatui" },
];

const KNOWN_FULL_NAMES = new Set(
  workerCatalog.projects.map((p) => p.fullName.toLowerCase()),
);

function isLaterIso(
  a: string | null | undefined,
  b: string | null | undefined,
): boolean {
  if (!a) return false;
  if (!b) return true;
  const ta = Date.parse(a);
  const tb = Date.parse(b);
  if (!Number.isNaN(ta) && !Number.isNaN(tb)) return ta > tb;
  return a > b;
}

interface GithubFetchResult<T> {
  status: "ok" | "not_modified" | "error";
  data?: T;
  etag?: string;
  rateLimitRemaining?: number | null;
  error?: string;
}

async function fetchGithubJson<T>(
  url: string,
  etags: ETagMap,
  token?: string,
): Promise<GithubFetchResult<T>> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "blood-index-worker/1.0 (+https://blood.minpeter.com)",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (etags[url]) {
    headers["If-None-Match"] = etags[url];
  }

  try {
    const res = await fetch(url, {
      headers,
      signal: AbortSignal.timeout(8000),
    });
    const remainingHeader = res.headers.get("x-ratelimit-remaining");
    const rateLimitRemaining =
      remainingHeader !== null && !Number.isNaN(Number(remainingHeader))
        ? Number(remainingHeader)
        : null;
    const etag = res.headers.get("etag") || undefined;

    if (res.status === 304) {
      return {
        status: "not_modified",
        etag: etag || etags[url],
        rateLimitRemaining,
      };
    }
    if (!res.ok) {
      return {
        status: "error",
        rateLimitRemaining,
        error: `GitHub ${res.status}`,
      };
    }

    const data = (await res.json()) as T;
    if (etag) etags[url] = etag;
    return { status: "ok", data, etag, rateLimitRemaining };
  } catch (err) {
    return {
      status: "error",
      error: err instanceof Error ? err.message : "Network error",
    };
  }
}

interface RawGithubRepo {
  name: string;
  full_name: string;
  owner?: { login?: string };
  stargazers_count: number;
  forks_count: number;
  pushed_at: string;
  created_at?: string;
  description?: string | null;
  language?: string | null;
  homepage?: string | null;
  html_url: string;
  topics?: string[];
  fork?: boolean;
  archived?: boolean;
  private?: boolean;
}

function toLiveRepo(
  r: RawGithubRepo,
  prev?: LiveRepoSnapshot,
): LiveRepoSnapshot {
  const owner = r.owner?.login || r.full_name.split("/")[0] || "unknown";
  return {
    fullName: r.full_name,
    name: r.name,
    owner,
    stars: r.stargazers_count ?? prev?.stars ?? 0,
    forks: r.forks_count ?? prev?.forks ?? 0,
    pushedAt: r.pushed_at || prev?.pushedAt || new Date().toISOString(),
    createdAt: r.created_at || prev?.createdAt,
    description: r.description ?? prev?.description ?? null,
    language: r.language ?? prev?.language ?? null,
    homepage: r.homepage ?? prev?.homepage ?? null,
    htmlUrl: r.html_url,
    latestRelease: prev?.latestRelease ?? null,
    latestReleaseAt: prev?.latestReleaseAt ?? null,
    topics: Array.isArray(r.topics) ? r.topics : prev?.topics,
    archived: Boolean(r.archived),
  };
}

export function buildBaselineSnapshot(): LiveSnapshot {
  const repos: Record<string, LiveRepoSnapshot> = {};
  for (const p of workerCatalog.projects) {
    const [owner, name] = p.fullName.split("/");
    repos[p.fullName.toLowerCase()] = {
      fullName: p.fullName,
      name: name || p.name,
      owner: owner || "unknown",
      stars: p.stars,
      forks: p.forks,
      pushedAt: p.pushedAt,
      description: p.tagline,
      language: p.language,
      homepage: p.homepage,
      htmlUrl: p.githubUrl,
      latestRelease: p.latestRelease,
    };
  }

  return {
    version: 1,
    syncedAt: workerCatalog.generatedAt,
    baselineGeneratedAt: workerCatalog.generatedAt,
    topicBloodLangTotal: null,
    repos,
    newRepos: [],
    sources: {
      github: {
        state: "cached",
        checkedAt: workerCatalog.generatedAt,
        note: "Static baseline snapshot",
      },
    },
  };
}

export async function runLiveSync(
  env: WorkerEnv,
  previous?: LiveSnapshot | null,
  previousEtags?: ETagMap | null,
): Promise<LiveSnapshot> {
  if (inFlightSync) return inFlightSync;
  const run = executeLiveSync(env, previous, previousEtags).finally(() => {
    inFlightSync = null;
  });
  inFlightSync = run;
  return run;
}

async function executeLiveSync(
  env: WorkerEnv,
  previous?: LiveSnapshot | null,
  previousEtags?: ETagMap | null,
): Promise<LiveSnapshot> {
  const nowIso = new Date().toISOString();
  const base = previous || buildBaselineSnapshot();
  const repos: Record<string, LiveRepoSnapshot> = { ...base.repos };
  const etags: ETagMap =
    previous && previousEtags && typeof previousEtags === "object"
      ? { ...previousEtags }
      : {};

  let githubOkCount = 0;
  let githubCachedCount = 0;
  let githubErrorNote: string | undefined;
  let latestRateLimit: number | null = null;
  let topicBloodLangTotal: number | null = base.topicBloodLangTotal;
  const discoveredNew: LiveRepoSnapshot[] = [];

  // 1. Fetch top 100 topic:blood-lang repositories (also refreshes total_count)
  const topicUrl =
    "https://api.github.com/search/repositories?q=topic:blood-lang&sort=stars&order=desc&per_page=100";
  const topicRes = await fetchGithubJson<{
    total_count?: number;
    items?: RawGithubRepo[];
  }>(topicUrl, etags, env.GITHUB_TOKEN);
  if (topicRes.rateLimitRemaining !== undefined) {
    latestRateLimit = topicRes.rateLimitRemaining;
  }

  if (topicRes.status === "ok" && topicRes.data) {
    githubOkCount++;
    if (typeof topicRes.data.total_count === "number") {
      topicBloodLangTotal = topicRes.data.total_count;
    }
    for (const r of topicRes.data.items || []) {
      if (r.private || r.archived) continue;
      const key = r.full_name.toLowerCase();
      const mapped = toLiveRepo(r, repos[key]);
      repos[key] = mapped;

      if (!r.fork && !KNOWN_FULL_NAMES.has(key) && r.stargazers_count >= 15) {
        discoveredNew.push(mapped);
      }
    }
  } else if (topicRes.status === "not_modified") {
    githubCachedCount++;
  } else {
    githubErrorNote = topicRes.error;
  }

  // 2. Fetch @anomalyco repos to stay current on official Blood repos
  if (latestRateLimit === null || latestRateLimit > 6) {
    const orgUrl =
      "https://api.github.com/orgs/anomalyco/repos?per_page=100&sort=pushed&direction=desc&page=1";
    const orgRes = await fetchGithubJson<RawGithubRepo[]>(
      orgUrl,
      etags,
      env.GITHUB_TOKEN,
    );
    if (orgRes.rateLimitRemaining !== undefined) {
      latestRateLimit = orgRes.rateLimitRemaining;
    }
    if (orgRes.status === "ok" && Array.isArray(orgRes.data)) {
      githubOkCount++;
      for (const r of orgRes.data) {
        if (r.private || r.archived) continue;
        const key = r.full_name.toLowerCase();
        const isBloodRelated =
          KNOWN_FULL_NAMES.has(key) ||
          /blood/i.test(`${r.name} ${r.description || ""}`);
        if (!isBloodRelated) continue;
        const mapped = toLiveRepo(r, repos[key]);
        repos[key] = mapped;
        if (!r.fork && !KNOWN_FULL_NAMES.has(key)) {
          discoveredNew.push(mapped);
        }
      }
    } else if (orgRes.status === "not_modified") {
      githubCachedCount++;
    }
  }

  // 3. Check latest releases for core + standout repos (REST API + Atom fallback)
  for (const target of RELEASE_WATCH_REPOS) {
    const key = `${target.owner}/${target.repo}`.toLowerCase();
    const canUseApi =
      Boolean(env.GITHUB_TOKEN) ||
      latestRateLimit === null ||
      latestRateLimit > 10;

    if (canUseApi) {
      const relUrl = `https://api.github.com/repos/${target.owner}/${target.repo}/releases/latest`;
      const relRes = await fetchGithubJson<{
        tag_name?: string;
        published_at?: string;
      }>(relUrl, etags, env.GITHUB_TOKEN);
      if (relRes.rateLimitRemaining !== undefined) {
        latestRateLimit = relRes.rateLimitRemaining;
      }
      if (relRes.status === "ok" && relRes.data?.tag_name && repos[key]) {
        githubOkCount++;
        repos[key] = {
          ...repos[key],
          latestRelease: relRes.data.tag_name,
          latestReleaseAt:
            relRes.data.published_at || repos[key].latestReleaseAt,
        };
        continue;
      } else if (relRes.status === "not_modified") {
        githubCachedCount++;
        continue;
      }
    }

    // Rate-limit-free Atom fallback
    if (repos[key]) {
      try {
        const atomUrl = `https://github.com/${target.owner}/${target.repo}/releases.atom`;
        const atomHeaders: Record<string, string> = {
          "User-Agent": "blood-index-worker/1.0 (+https://blood.minpeter.com)",
          Accept: "application/atom+xml,application/xml;q=0.9,*/*;q=0.8",
        };
        if (etags[atomUrl]) atomHeaders["If-None-Match"] = etags[atomUrl];
        const atomRes = await fetch(atomUrl, {
          headers: atomHeaders,
          signal: AbortSignal.timeout(4000),
        });
        if (atomRes.status === 304) {
          githubCachedCount++;
          continue;
        }
        if (atomRes.ok) {
          const et = atomRes.headers.get("etag");
          if (et) etags[atomUrl] = et;
          const xml = await atomRes.text();
          const entryMatch = xml.match(/<entry>([\s\S]*?)<\/entry>/);
          if (entryMatch?.[1]) {
            const linkTag = entryMatch[1].match(/releases\/tag\/([^"&<]+)/);
            const updatedTag = entryMatch[1].match(
              /<updated>([^<]+)<\/updated>/,
            );
            const tag = linkTag?.[1] ? decodeURIComponent(linkTag[1]) : null;
            if (tag) {
              githubOkCount++;
              repos[key] = {
                ...repos[key],
                latestRelease: tag,
                latestReleaseAt: updatedTag?.[1] || repos[key].latestReleaseAt,
                pushedAt:
                  updatedTag?.[1] &&
                  isLaterIso(updatedTag[1], repos[key].pushedAt)
                    ? updatedTag[1]
                    : repos[key].pushedAt,
              };
            }
          }
        }
      } catch {
        // Non-fatal
      }
    }
  }

  // Merge newly discovered repos
  const newReposMap = new Map<string, LiveRepoSnapshot>();
  for (const prevNew of base.newRepos || []) {
    const key = prevNew.fullName.toLowerCase();
    if (KNOWN_FULL_NAMES.has(key)) continue;
    const latest = repos[key] || prevNew;
    if (!latest.archived) newReposMap.set(key, latest);
  }
  for (const fresh of discoveredNew) {
    if (!fresh.archived) newReposMap.set(fresh.fullName.toLowerCase(), fresh);
  }
  const newRepos = Array.from(newReposMap.values())
    .sort((a, b) => b.stars - a.stars)
    .slice(0, 12);

  const githubState: LiveSnapshot["sources"]["github"]["state"] =
    githubOkCount > 0
      ? "ok"
      : githubCachedCount > 0
        ? "cached"
        : "degraded";

  const snapshot: LiveSnapshot = {
    version: 1,
    syncedAt: nowIso,
    baselineGeneratedAt: workerCatalog.generatedAt,
    topicBloodLangTotal,
    repos,
    newRepos,
    sources: {
      github: {
        state: githubState,
        checkedAt: nowIso,
        note:
          githubState === "ok"
            ? `Synced ${Object.keys(repos).length} Blood repos (${newRepos.length} newly discovered)`
            : githubState === "cached"
              ? "Unchanged via ETag cache"
              : githubErrorNote || "Upstream rate-limited; serving baseline",
        rateLimitRemaining: latestRateLimit,
      },
    },
  };

  const isColdStartDegraded = !previous && githubState === "degraded";
  const record: StoredLiveRecord = { version: 2, snapshot, etags };

  if (!isColdStartDegraded) {
    memoryFallbackRecord = record;
    if (env.LIVE_KV) {
      await env.LIVE_KV.put(KV_SNAPSHOT_KEY, JSON.stringify(record), {
        expirationTtl: SNAPSHOT_TTL_SECONDS,
      });
    }
  }

  return snapshot;
}

export async function readCachedRecord(
  env: WorkerEnv,
): Promise<{ snapshot: LiveSnapshot; etags: ETagMap } | null> {
  if (env.LIVE_KV) {
    try {
      const raw = await env.LIVE_KV.get<StoredLiveRecord | LiveSnapshot>(
        KV_SNAPSHOT_KEY,
        "json",
      );
      if (raw && raw.version === 2 && "snapshot" in raw && raw.snapshot?.repos) {
        return {
          snapshot: raw.snapshot,
          etags: raw.etags && typeof raw.etags === "object" ? raw.etags : {},
        };
      }
      if (raw && raw.version === 1 && "repos" in raw && raw.repos) {
        return { snapshot: raw, etags: {} };
      }
    } catch {
      // Fall through to memory fallback
    }
  }
  return memoryFallbackRecord;
}

export async function readCachedSnapshot(
  env: WorkerEnv,
): Promise<LiveSnapshot | null> {
  const rec = await readCachedRecord(env);
  return rec?.snapshot ?? null;
}

export async function getLiveSnapshot(
  env: WorkerEnv,
  ctx?: ExecutionContext,
  forceRefresh = false,
): Promise<{ snapshot: LiveSnapshot; cacheState: "HIT" | "MISS" | "STALE" }> {
  const cachedRecord = await readCachedRecord(env);

  if (!cachedRecord) {
    const fresh = await runLiveSync(env, null, null);
    return { snapshot: fresh, cacheState: "MISS" };
  }

  const { snapshot: cached, etags: cachedEtags } = cachedRecord;
  const ageMs = Date.now() - Date.parse(cached.syncedAt);
  const canManualRefresh =
    forceRefresh && (Number.isNaN(ageMs) || ageMs > MANUAL_REFRESH_COOLDOWN_MS);

  if (canManualRefresh) {
    const fresh = await runLiveSync(env, cached, cachedEtags);
    return { snapshot: fresh, cacheState: "MISS" };
  }

  const effectiveStaleMs =
    cached.sources?.github?.state === "degraded"
      ? DEGRADED_STALE_AFTER_MS
      : STALE_AFTER_MS;

  if (Number.isNaN(ageMs) || ageMs > effectiveStaleMs) {
    if (ctx) {
      ctx.waitUntil(runLiveSync(env, cached, cachedEtags));
      return { snapshot: cached, cacheState: "STALE" };
    }
    const fresh = await runLiveSync(env, cached, cachedEtags);
    return { snapshot: fresh, cacheState: "MISS" };
  }

  return { snapshot: cached, cacheState: "HIT" };
}
