import type { BloodProjectItem } from "../data/types";

export function isProjectLive(p: BloodProjectItem): boolean {
  const live = p.live;
  return Boolean(
    live &&
      (live.hasNewRelease ||
        live.recentlyPushed ||
        live.isNewlyDiscovered ||
        live.starDelta > 0),
  );
}

export function matchesTargetFacet(
  targets: string[],
  filterTarget: string,
): boolean {
  const q = filterTarget.trim().toLowerCase();
  if (!q || q === "all") return true;
  return targets.some((t) => t.toLowerCase().includes(q));
}

export function matchesFreeTextWords(haystack: string, query: string): boolean {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return true;
  for (const word of trimmed.split(/\s+/)) {
    if (word && !haystack.includes(word)) return false;
  }
  return true;
}

export function matchesStatusFacet(
  projectStatus: BloodProjectItem["status"],
  filterStatus: string,
): boolean {
  const s = filterStatus.toLowerCase();
  if (s === "hot" || s === "trending") return projectStatus === "breakout";
  if (s === "labs" || s === "exp") return projectStatus === "experimental";
  if (s === "drop") return projectStatus === "new";
  return projectStatus === s;
}
