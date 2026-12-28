import type { ProjectCategory, ProjectStatus } from "../data/types";

export const CATEGORIES: ProjectCategory[] = [
  "Official & Core",
  "AI & Inference",
  "Native & Mobile",
  "CLI & Shell",
  "Web & WASM",
  "Systems & DB",
  "Creative & Games",
  "DevTools & Awesome",
];

export function formatNumber(n: number | null | undefined): string {
  if (!n || n <= 0) return "—";
  if (n >= 1_000_000_000) return `${(n / 1_000_000_000).toFixed(1)}B`;
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString("en-US");
}

export function formatLoc(n: number | null | undefined): string {
  if (!n || n <= 0) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M LOC`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K LOC`;
  return `${n.toLocaleString("en-US")} LOC`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatStatusLabel(status: ProjectStatus): string {
  switch (status) {
    case "official":
      return "OFFICIAL";
    case "breakout":
      return "BREAKOUT";
    case "new":
      return "NEW DROP";
    case "active":
      return "ACTIVE";
    case "experimental":
      return "LABS";
  }
}

export function formatReleaseTag(tag: string | null | undefined): string | null {
  if (!tag) return null;
  const stripped = tag.replace(/-[0-9a-f]{7,40}$/i, "");
  if (stripped.includes("/")) {
    const parts = stripped.split("/");
    return parts[parts.length - 1];
  }
  return stripped;
}

export function formatRelativeAge(
  iso: string | null | undefined,
  nowMs = Date.now(),
): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 48) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
