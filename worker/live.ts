import { isExcludedRepo } from "../src/data/curation";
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
const WORKER_USER_AGENT = "blood-index-worker/1.0 (+https://blood.minpeter.com)";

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
  { owner: "anomalyco", repo: "psychoscript" },
  { owner: "anomalyco", repo: "crypt" },
  { owner: "anomalyco", repo: "thermite" },
  { owner: "anomalyco", repo: "casket" },
  { owner: "anomalyco", repo: "bpack" },
  { owner: "minpeter", repo: "batuin" },
  { owner: "ananjaemin", repo: "bloodpack" },
  { owner: "ananjaemin", repo: "vampyr" },
  { owner: "ananjaemin", repo: "bloodless-shave" },
  { owner: "context-dot-dev", repo: "blood-browser" },
  { owner: "UrosNikolic", repo: "bloodql" },
  { owner: "erkamyaman", repo: "blood-native" },
  { owner: "Heman10x-NGU", repo: "llama.blood" },
  { owner: "hashgraph-online", repo: "blood-scanner" },
  { owner: "orhun", repo: "batatui" },
  { owner: "ryuzcorp", repo: "blade" },
  { owner: "0xkernveil", repo: "BloodDB" },
  { owner: "G-man3207", repo: "Hemoglobin" },
  { owner: "Dafenxz0", repo: "blooddesk" },
  { owner: "needle-tools", repo: "bloodwork" },
  { owner: "sdairs", repo: "bloodhouse" },
  { owner: "devteapot", repo: "bloody" },
  { owner: "vjeux", repo: "stlaplus" },
  { owner: "forktheseguys", repo: "blood-stt" },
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
  etags: Readonly<ETagMap>,
  token?: string,
): Promise<GithubFetchResult<T>> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": WORKER_USER_AGENT,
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
    stars: Math.max(r.stargazers_count ?? 0, prev?.stars ?? 0),
    forks: Math.max(r.forks_count ?? 0, prev?.forks ?? 0),
    pushedAt:
      r.pushed_at && isLaterIso(r.pushed_at, prev?.pushedAt)
        ? r.pushed_at
        : prev?.pushedAt || r.pushed_at || new Date().toISOString(),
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

export function resetMemoryFallbackForTest(): void {
  inFlightSync = null;
  memoryFallbackRecord = null;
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
    if (topicRes.etag) etags[topicUrl] = topicRes.etag;
    if (typeof topicRes.data.total_count === "number") {
      topicBloodLangTotal = topicRes.data.total_count;
    }
    for (const r of topicRes.data.items || []) {
      if (r.private || r.archived) continue;
      if (isExcludedRepo(r.full_name)) continue;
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

  // 2. Fetch @anomalyco repos (pages 1–2 since org exceeds 100 repos)
  for (const page of [1, 2]) {
    if (latestRateLimit !== null && latestRateLimit <= 6) break;
    const orgUrl = `https://api.github.com/orgs/anomalyco/repos?per_page=100&sort=pushed&direction=desc&page=${page}`;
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
      if (orgRes.etag) etags[orgUrl] = orgRes.etag;
      for (const r of orgRes.data) {
        if (r.private || r.archived) continue;
        if (isExcludedRepo(r.full_name)) continue;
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
      if (orgRes.data.length < 100) break;
    } else if (orgRes.status === "not_modified") {
      githubCachedCount++;
    } else {
      break;
    }
  }

  // 3. Check latest releases for core + standout repos (REST /releases?per_page=3 handles prereleases + Atom fallback)
  for (const target of RELEASE_WATCH_REPOS) {
    const key = `${target.owner}/${target.repo}`.toLowerCase();
    if (!repos[key]) continue;

    const canUseApi =
      Boolean(env.GITHUB_TOKEN) ||
      latestRateLimit === null ||
      latestRateLimit > 10;

    if (canUseApi) {
      const relUrl = `https://api.github.com/repos/${target.owner}/${target.repo}/releases?per_page=3`;
      const relRes = await fetchGithubJson<
        Array<{
          tag_name?: string;
          published_at?: string;
          created_at?: string;
          draft?: boolean;
        }>
      >(relUrl, etags, env.GITHUB_TOKEN);
      if (relRes.rateLimitRemaining !== undefined) {
        latestRateLimit = relRes.rateLimitRemaining;
      }
      if (relRes.status === "ok" && Array.isArray(relRes.data)) {
        githubOkCount++;
        if (relRes.etag) etags[relUrl] = relRes.etag;
        const latest = relRes.data.find((r) => !r.draft && r.tag_name);
        if (latest?.tag_name) {
          repos[key] = {
            ...repos[key],
            latestRelease: latest.tag_name,
            latestReleaseAt:
              latest.published_at ||
              latest.created_at ||
              repos[key].latestReleaseAt,
          };
        }
        continue;
      } else if (relRes.status === "not_modified") {
        githubCachedCount++;
        continue;
      }
    }

    // Rate-limit-free Atom fallback
    try {
      const atomUrl = `https://github.com/${target.owner}/${target.repo}/releases.atom`;
      const atomHeaders: Record<string, string> = {
        "User-Agent": WORKER_USER_AGENT,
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
          const updatedTag = entryMatch[1].match(/<updated>([^<]+)<\/updated>/);
          let tag: string | null = null;
          if (linkTag?.[1]) {
            try {
              tag = decodeURIComponent(linkTag[1]);
            } catch {
              tag = linkTag[1];
            }
          }
          if (tag) {
            githubOkCount++;
            repos[key] = {
              ...repos[key],
              latestRelease: tag,
              latestReleaseAt: updatedTag?.[1] || repos[key].latestReleaseAt,
              pushedAt:
                updatedTag?.[1] && isLaterIso(updatedTag[1], repos[key].pushedAt)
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

  // Merge newly discovered repos (strictly filtering excluded non-Blood repos)
  const newReposMap = new Map<string, LiveRepoSnapshot>();
  for (const prevNew of base.newRepos || []) {
    const key = prevNew.fullName.toLowerCase();
    if (KNOWN_FULL_NAMES.has(key) || isExcludedRepo(prevNew.fullName)) continue;
    const latest = repos[key] || prevNew;
    if (!latest.archived) newReposMap.set(key, latest);
  }
  for (const fresh of discoveredNew) {
    if (!fresh.archived && !isExcludedRepo(fresh.fullName)) {
      newReposMap.set(fresh.fullName.toLowerCase(), fresh);
    }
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

  // Never pin a cold-start degraded fallback — allow immediate retry once upstream recovers
  const isColdStartDegraded = !previous && githubState === "degraded";

  if (!isColdStartDegraded) {
    // Re-check latest KV record right before writing to prevent concurrent regression
    const latestRecord = await readCachedRecord(env);
    if (
      latestRecord &&
      isLaterIso(latestRecord.snapshot.syncedAt, base.syncedAt)
    ) {
      if (githubOkCount === 0) {
        return latestRecord.snapshot;
      }
      for (const [k, latestRepo] of Object.entries(latestRecord.snapshot.repos)) {
        if (isExcludedRepo(latestRepo.fullName)) continue;
        const cur = snapshot.repos[k];
        if (!cur) {
          snapshot.repos[k] = latestRepo;
        } else {
          snapshot.repos[k] = {
            ...cur,
            stars: Math.max(cur.stars, latestRepo.stars),
            forks: Math.max(cur.forks, latestRepo.forks),
            pushedAt: isLaterIso(latestRepo.pushedAt, cur.pushedAt)
              ? latestRepo.pushedAt
              : cur.pushedAt,
            latestRelease:
              latestRepo.latestRelease &&
              (!cur.latestRelease ||
                isLaterIso(latestRepo.latestReleaseAt, cur.latestReleaseAt))
                ? latestRepo.latestRelease
                : cur.latestRelease,
            latestReleaseAt:
              latestRepo.latestRelease &&
              (!cur.latestRelease ||
                isLaterIso(latestRepo.latestReleaseAt, cur.latestReleaseAt))
                ? latestRepo.latestReleaseAt || cur.latestReleaseAt
                : cur.latestReleaseAt || latestRepo.latestReleaseAt,
          };
        }
      }
      if (
        typeof latestRecord.snapshot.topicBloodLangTotal === "number" &&
        (snapshot.topicBloodLangTotal === null ||
          latestRecord.snapshot.topicBloodLangTotal >
            snapshot.topicBloodLangTotal)
      ) {
        snapshot.topicBloodLangTotal = latestRecord.snapshot.topicBloodLangTotal;
      }
      // Preserve any valid newly discovered repos from the concurrent winner
      const mergedNew = new Map<string, LiveRepoSnapshot>();
      for (const nr of [
        ...(latestRecord.snapshot.newRepos || []),
        ...snapshot.newRepos,
      ]) {
        const key = nr.fullName.toLowerCase();
        if (KNOWN_FULL_NAMES.has(key) || isExcludedRepo(nr.fullName)) continue;
        const existing = mergedNew.get(key);
        mergedNew.set(
          key,
          existing
            ? {
                ...nr,
                stars: Math.max(nr.stars, existing.stars),
                forks: Math.max(nr.forks, existing.forks),
              }
            : nr,
        );
      }
      snapshot.newRepos = Array.from(mergedNew.values())
        .sort((a, b) => b.stars - a.stars)
        .slice(0, 12);
    }

    const record: StoredLiveRecord = { version: 2, snapshot, etags };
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

export function isRecordStale(snapshot: LiveSnapshot): boolean {
  const ageMs = Date.now() - Date.parse(snapshot.syncedAt);
  const effectiveStaleMs =
    snapshot.sources?.github?.state === "degraded"
      ? DEGRADED_STALE_AFTER_MS
      : STALE_AFTER_MS;
  return Number.isNaN(ageMs) || ageMs > effectiveStaleMs;
}

/**
 * Reads cached snapshot and triggers a non-blocking background refresh via
 * `ctx.waitUntil` when the cached record is stale (or KV is bound but empty).
 */
export async function readCachedSnapshotWithSwr(
  env: WorkerEnv,
  ctx?: ExecutionContext,
): Promise<LiveSnapshot | null> {
  const rec = await readCachedRecord(env);
  if (!rec) {
    if (env.LIVE_KV && ctx) {
      ctx.waitUntil(runLiveSync(env, null, null).catch(() => {}));
    }
    return null;
  }
  if (ctx && isRecordStale(rec.snapshot)) {
    ctx.waitUntil(
      runLiveSync(env, rec.snapshot, rec.etags).catch(() => {}),
    );
  }
  return rec.snapshot;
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

  if (isRecordStale(cached)) {
    if (ctx) {
      ctx.waitUntil(runLiveSync(env, cached, cachedEtags));
      return { snapshot: cached, cacheState: "STALE" };
    }
    const fresh = await runLiveSync(env, cached, cachedEtags);
    return { snapshot: fresh, cacheState: "MISS" };
  }

  return { snapshot: cached, cacheState: "HIT" };
}
