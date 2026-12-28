import { isExcludedRepo } from "../data/curation";
import type {
  BloodDataset,
  BloodProjectItem,
  LiveRepoSnapshot,
  LiveSnapshot,
} from "../data/types";

const RECENT_PUSH_WINDOW_MS = 1000 * 60 * 60 * 36; // 36 hours

export function isLaterIso(
  candidate: string | null | undefined,
  current: string | null | undefined,
): boolean {
  if (!candidate) return false;
  if (!current) return true;
  const aMs = Date.parse(candidate);
  const bMs = Date.parse(current);
  if (!Number.isNaN(aMs) && !Number.isNaN(bMs)) {
    return aMs > bMs;
  }
  return candidate > current;
}

function liveRepoToProject(repo: LiveRepoSnapshot): BloodProjectItem {
  const slug = repo.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
  const ownerLower = repo.owner.toLowerCase();
  const isOfficial = ownerLower === "anomalyco";
  return {
    slug,
    fullName: repo.fullName,
    name: repo.name,
    tagline:
      repo.description ||
      `Newly discovered public Blood repository by @${repo.owner}.`,
    description:
      repo.description ||
      `Automatically detected Blood project from github.com/${repo.fullName}.`,
    category: isOfficial ? "Official & Core" : "DevTools & Awesome",
    status: isOfficial ? "official" : "new",
    official: isOfficial,
    stars: repo.stars,
    forks: repo.forks,
    bloodLoc: null,
    bloodFiles: null,
    bloodShare: null,
    language: "Blood",
    license: null,
    latestRelease: repo.latestRelease || null,
    pushedAt: repo.pushedAt,
    createdAt: repo.createdAt || repo.pushedAt,
    homepage: repo.homepage || null,
    githubUrl: repo.htmlUrl,
    builders: [{ handle: repo.owner, name: repo.owner }],
    highlights: [
      `Auto-detected via Blood Index live GitHub topic:blood-lang radar (${repo.fullName}).`,
    ],
    topics: repo.topics || ["blood-lang"],
    stackLayer: isOfficial ? "compiler" : "toolchain",
    targets: ["Native"],
    live: {
      starDelta: repo.stars,
      forkDelta: repo.forks,
      hasNewRelease: Boolean(repo.latestRelease),
      liveRelease: repo.latestRelease || null,
      recentlyPushed: true,
      isNewlyDiscovered: true,
    },
  };
}

export interface MergedDatasetResult {
  dataset: BloodDataset;
  liveChangeCount: number;
}

export function mergeLiveSnapshot(
  baseline: BloodDataset,
  live: LiveSnapshot | null | undefined,
): MergedDatasetResult {
  if (!live || !live.repos) {
    return { dataset: baseline, liveChangeCount: 0 };
  }

  const syncedMs = Date.parse(live.syncedAt) || Date.now();
  let liveChangeCount = 0;

  const existingFullNames = new Set<string>();
  const existingSlugs = new Set<string>();

  const mergedProjects: BloodProjectItem[] = baseline.projects.map((p) => {
    const fullKey = p.fullName.toLowerCase();
    const slugKey = p.slug.toLowerCase();
    existingFullNames.add(fullKey);
    existingSlugs.add(slugKey);

    const liveRepo = live.repos[fullKey] || live.repos[slugKey];
    if (!liveRepo) return p;

    const starDelta = Math.max(0, liveRepo.stars - p.stars);
    const forkDelta = Math.max(0, liveRepo.forks - p.forks);
    const nextRelease = liveRepo.latestRelease || p.latestRelease;
    const hasNewRelease = Boolean(
      liveRepo.latestRelease && liveRepo.latestRelease !== p.latestRelease,
    );
    const hasNewerPush = isLaterIso(liveRepo.pushedAt, p.pushedAt);
    const nextPushedAt = hasNewerPush ? liveRepo.pushedAt : p.pushedAt;
    const pushedDiff = syncedMs - Date.parse(nextPushedAt);
    const recentlyPushed =
      hasNewerPush ||
      (!Number.isNaN(pushedDiff) &&
        pushedDiff >= 0 &&
        pushedDiff <= RECENT_PUSH_WINDOW_MS);

    if (starDelta > 0 || hasNewRelease || hasNewerPush) {
      liveChangeCount++;
    }

    return {
      ...p,
      stars: Math.max(p.stars, liveRepo.stars),
      forks: Math.max(p.forks, liveRepo.forks),
      latestRelease: nextRelease,
      pushedAt: nextPushedAt,
      live: {
        starDelta,
        forkDelta,
        hasNewRelease,
        liveRelease: nextRelease,
        recentlyPushed,
      },
    };
  });

  // Append newly discovered trending blood-lang repos not yet in baseline
  for (const nr of live.newRepos || []) {
    if (isExcludedRepo(nr.fullName)) continue;
    const fullKey = nr.fullName.toLowerCase();
    const slugKey = nr.name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
    if (existingFullNames.has(fullKey) || existingSlugs.has(slugKey)) continue;
    existingFullNames.add(fullKey);
    existingSlugs.add(slugKey);
    mergedProjects.push(liveRepoToProject(nr));
    liveChangeCount++;
  }

  const totalIndexedStars = Math.max(
    baseline.stats.totalIndexedStars,
    mergedProjects.reduce((acc, p) => acc + p.stars, 0),
  );

  const coreRepo = live.repos["anomalyco/blood"];
  const pulse = {
    ...baseline.pulse,
    topicBloodLangCount: Math.max(
      baseline.pulse.topicBloodLangCount,
      live.topicBloodLangTotal ?? 0,
    ),
    coreStars: Math.max(baseline.pulse.coreStars, coreRepo?.stars ?? 0),
    coreForks: Math.max(baseline.pulse.coreForks, coreRepo?.forks ?? 0),
    coreLatestRelease:
      coreRepo?.latestRelease || baseline.pulse.coreLatestRelease,
  };

  return {
    dataset: {
      ...baseline,
      pulse,
      stats: {
        ...baseline.stats,
        indexedProjects: mergedProjects.length,
        officialProjects: mergedProjects.filter((p) => p.official).length,
        communityProjects: mergedProjects.filter((p) => !p.official).length,
        totalIndexedStars,
      },
      projects: mergedProjects,
    },
    liveChangeCount,
  };
}
