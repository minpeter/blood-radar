import type { WorkerCatalogProject } from "../src/data/types";

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatCompact(n: number | null | undefined): string {
  if (!n || n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

function measureTextWidth(text: string): number {
  // Deterministic monospace/condensed width estimate in px for 10.5px badge labels
  let w = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === " " || ch === "." || ch === "·" || ch === ":") w += 4;
    else if (ch === "★") w += 8.5;
    else if (ch >= "A" && ch <= "Z") w += 7.2;
    else w += 6.4;
  }
  return Math.ceil(w);
}

function renderSplitBadgeSvg(
  leftText: string,
  rightText: string,
  accentRight = false,
): string {
  const iconPad = 18;
  const leftWidth = Math.max(88, iconPad + measureTextWidth(leftText) + 14);
  const rightWidth = Math.max(58, measureTextWidth(rightText) + 18);
  const totalWidth = leftWidth + rightWidth;
  const title = `${leftText}: ${rightText}`;

  const leftTextX = iconPad + Math.round((leftWidth - iconPad) / 2);
  const rightTextX = leftWidth + Math.round(rightWidth / 2);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="22" viewBox="0 0 ${totalWidth} 22" role="img" aria-label="${escapeXml(title)}">
  <title>${escapeXml(title)}</title>
  <rect x="0.5" y="0.5" width="${totalWidth - 1}" height="21" rx="2" fill="#09090b" stroke="#2b2a2e" stroke-width="1"/>
  <rect x="${leftWidth}" y="1" width="${rightWidth - 1}" height="20" rx="1" fill="${accentRight ? "#dc1f3a" : "#16161a"}"/>
  <line x1="${leftWidth}" y1="1" x2="${leftWidth}" y2="21" stroke="${accentRight ? "#dc1f3a" : "#2b2a2e"}" stroke-width="1"/>
  <path d="M11 5.2c.4 0 .8.2 1 .6l3.3 5.6a4.8 4.8 0 1 1-8.6 0L10 5.8c.2-.4.6-.6 1-.6Z" fill="#dc1f3a"/>
  <g font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="10.5" font-weight="600" text-anchor="middle" dominant-baseline="central">
    <text x="${leftTextX}" y="11.2" fill="#f8f6f5" letter-spacing="0.4">${escapeXml(leftText)}</text>
    <text x="${rightTextX}" y="11.2" fill="${accentRight ? "#ffffff" : "#f5455e"}" letter-spacing="0.2">${escapeXml(rightText)}</text>
  </g>
</svg>`;
}

export function renderEcosystemBadgeSvg(
  indexedProjects: number,
  ecosystemRepos: number,
  ecosystemLoc: number,
): string {
  const right = `${indexedProjects} INDEXED · ${ecosystemRepos.toLocaleString("en-US")} REPOS · ${(ecosystemLoc / 1_000_000).toFixed(1)}M LOC`;
  return renderSplitBadgeSvg("BLOOD INDEX", right, false);
}

export function renderProjectBadgeSvg(
  project: WorkerCatalogProject,
  liveStars?: number,
  liveRelease?: string | null,
): string {
  const stars = Math.max(project.stars, liveStars ?? 0);
  const rel = liveRelease || project.latestRelease;
  const parts: string[] = [];
  if (project.official) parts.push("CORE");
  parts.push(`${formatCompact(stars)}★`);
  if (project.bloodLoc && project.bloodLoc > 0) {
    parts.push(`${formatCompact(project.bloodLoc)} LOC`);
  } else if (rel) {
    parts.push(rel.slice(0, 12));
  }
  return renderSplitBadgeSvg(
    "BLOOD INDEX",
    parts.join(" · "),
    Boolean(project.official),
  );
}
