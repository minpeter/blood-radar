import type {
  BloodProjectItem,
  DispatchItem,
  ProjectCategory,
} from "../data/types";
import { CATEGORIES } from "./format";

export interface ParsedSearchQuery {
  raw: string;
  text: string;
  by: string | null;
  cat: ProjectCategory | null;
  catRaw: string | null;
  status: string | null;
  target: string | null;
  isOfficial: boolean;
  isLive: boolean;
  hasDemo: boolean;
  tokens: Array<{ key: string; value: string }>;
}

const CATEGORY_ALIASES: Record<string, ProjectCategory> = {
  official: "Official & Core",
  core: "Official & Core",
  compiler: "Official & Core",
  ai: "AI & Inference",
  llm: "AI & Inference",
  agents: "AI & Inference",
  agent: "AI & Inference",
  native: "Native & Mobile",
  mobile: "Native & Mobile",
  desktop: "Native & Mobile",
  apps: "Native & Mobile",
  cli: "CLI & Shell",
  shell: "CLI & Shell",
  tui: "CLI & Shell",
  web: "Web & WASM",
  wasm: "Web & WASM",
  browser: "Web & WASM",
  systems: "Systems & DB",
  db: "Systems & DB",
  database: "Systems & DB",
  infra: "Systems & DB",
  creative: "Creative & Games",
  games: "Creative & Games",
  game: "Creative & Games",
  media: "Creative & Games",
  devtools: "DevTools & Awesome",
  awesome: "DevTools & Awesome",
  tools: "DevTools & Awesome",
};

function resolveCategory(raw: string): ProjectCategory | null {
  const clean = raw.trim().toLowerCase();
  if (!clean) return null;
  if (CATEGORY_ALIASES[clean]) return CATEGORY_ALIASES[clean];
  const exact = CATEGORIES.find((c) => c.toLowerCase() === clean);
  if (exact) return exact;
  return CATEGORIES.find((c) => c.toLowerCase().includes(clean)) || null;
}

function upsertToken(
  tokens: Array<{ key: string; value: string }>,
  key: string,
  value: string,
) {
  const idx = tokens.findIndex((t) => t.key === key);
  if (idx >= 0) tokens[idx] = { key, value };
  else tokens.push({ key, value });
}

export function parseSearchFacets(input: string): ParsedSearchQuery {
  const parts = input.trim().split(/\s+/).filter(Boolean);
  let by: string | null = null;
  let cat: ProjectCategory | null = null;
  let catRaw: string | null = null;
  let status: string | null = null;
  let target: string | null = null;
  let isOfficial = false;
  let isLive = false;
  let hasDemo = false;
  const tokens: Array<{ key: string; value: string }> = [];
  const freeTerms: string[] = [];

  for (const part of parts) {
    const colonIdx = part.indexOf(":");
    if (colonIdx > 0 && colonIdx < part.length - 1) {
      const key = part.slice(0, colonIdx).toLowerCase();
      const val = part.slice(colonIdx + 1);
      const valLower = val.toLowerCase();

      if (key === "by" || key === "builder" || key === "author" || key === "owner") {
        const cleaned = valLower.replace(/^@+/, "");
        if (!cleaned) continue;
        by = cleaned;
        upsertToken(tokens, "by", by);
        continue;
      }
      if (key === "cat" || key === "category") {
        catRaw = valLower;
        cat = resolveCategory(valLower);
        upsertToken(tokens, "cat", cat || val);
        continue;
      }
      if (key === "target" || key === "platform" || key === "os") {
        target = valLower;
        upsertToken(tokens, "target", valLower);
        continue;
      }
      if (key === "status" || key === "is") {
        if (valLower === "live" || valLower === "updated") {
          isLive = true;
          upsertToken(tokens, "is", "live");
          continue;
        }
        if (valLower === "official" || valLower === "anomaly") {
          isOfficial = true;
          status = "official";
          upsertToken(tokens, "is", "official");
          continue;
        }
        status = valLower;
        upsertToken(tokens, "status", valLower);
        continue;
      }
      if (key === "has" && (valLower === "demo" || valLower === "site" || valLower === "web")) {
        hasDemo = true;
        upsertToken(tokens, "has", "demo");
        continue;
      }
    }
    freeTerms.push(part);
  }

  return {
    raw: input,
    text: freeTerms.join(" ").toLowerCase(),
    by,
    cat,
    catRaw,
    status,
    target,
    isOfficial,
    isLive,
    hasDemo,
    tokens,
  };
}

export type NormalizedStatusFilter =
  | "official"
  | "breakout"
  | "new"
  | "active"
  | "experimental";

export function normalizeStatusFilter(
  raw: string | null | undefined,
): NormalizedStatusFilter | null {
  const s = raw?.trim().toLowerCase();
  if (!s || s === "all") return null;
  if (s === "official" || s === "core" || s === "anomaly") return "official";
  if (s === "breakout" || s === "hot" || s === "trending") return "breakout";
  if (s === "new" || s === "drop") return "new";
  if (s === "active") return "active";
  if (s === "labs" || s === "exp" || s === "experimental") return "experimental";
  return null;
}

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

export function matchesProjectFacets(
  p: BloodProjectItem,
  parsed: ParsedSearchQuery,
): boolean {
  if (parsed.by) {
    const hit = p.builders.some(
      (b) =>
        b.handle.toLowerCase().includes(parsed.by!) ||
        b.name.toLowerCase().includes(parsed.by!),
    );
    if (!hit) return false;
  }

  if (parsed.cat) {
    if (p.category !== parsed.cat) return false;
  } else if (parsed.catRaw) {
    if (!p.category.toLowerCase().includes(parsed.catRaw)) return false;
  }

  if (parsed.isOfficial && !p.official) return false;

  if (parsed.status && !matchesStatusFacet(p.status, parsed.status)) {
    return false;
  }

  if (parsed.target && !matchesTargetFacet(p.targets, parsed.target)) {
    return false;
  }

  if (parsed.hasDemo && !p.homepage) return false;
  if (parsed.isLive && !isProjectLive(p)) return false;

  if (parsed.text) {
    const hay = [
      p.name,
      p.fullName,
      p.slug,
      p.tagline,
      p.description,
      p.category,
      ...p.targets,
      ...p.topics,
      ...p.builders.map((b) => `${b.name} ${b.handle}`),
    ]
      .join(" ")
      .toLowerCase();
    if (!matchesFreeTextWords(hay, parsed.text)) return false;
  }

  return true;
}

export function matchesDispatchFacets(
  d: DispatchItem,
  parsed: ParsedSearchQuery,
): boolean {
  if (parsed.catRaw || parsed.target || parsed.isLive || parsed.status || parsed.hasDemo) {
    return false;
  }
  if (parsed.by) {
    const hit =
      d.builderHandle.toLowerCase().includes(parsed.by) ||
      d.builderName.toLowerCase().includes(parsed.by);
    if (!hit) return false;
  }
  if (parsed.text) {
    const hay =
      `${d.projectName} ${d.summary} ${d.builderHandle} ${d.builderName} ${d.date} ${d.tag || ""}`.toLowerCase();
    return matchesFreeTextWords(hay, parsed.text);
  }
  return true;
}
