import type {
  WorkerCatalog,
  WorkerCatalogBuilder,
  WorkerCatalogProject,
} from "../src/data/types";

export interface ProjectCardInput {
  project: WorkerCatalogProject;
  liveStars?: number;
  liveRelease?: string | null;
  siteHost?: string;
}

export interface BuilderCardInput {
  builder: WorkerCatalogBuilder;
  projectNames: string[];
  siteHost?: string;
}

export interface PageCardInput {
  page: "index" | "graph" | "feed" | "team" | "pulse" | "stack";
  catalog: WorkerCatalog;
  siteHost?: string;
}

function escapeXml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatCompact(n: number | null | undefined): string {
  if (!n || n <= 0) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString("en-US");
}

function formatStatus(status: WorkerCatalogProject["status"]): string {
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

function wrapText(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let current = "";

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) lines.push(current);

  const joined = lines.join(" ");
  if (joined.length < text.trim().length && lines.length > 0) {
    const last = lines[lines.length - 1].replace(/[\s,&·\-–—]+$/, "");
    lines[lines.length - 1] =
      last.length > maxChars - 1
        ? `${last.slice(0, maxChars - 2).replace(/[\s,&·\-–—]+$/, "")}…`
        : `${last}…`;
  }
  return lines;
}

const SANS_FONT =
  "Liberation Sans, Noto Sans, Helvetica Neue, Arial, sans-serif";
const MONO_FONT =
  "Liberation Mono, Noto Sans Mono, IBM Plex Mono, Menlo, monospace";

function baseFrame(
  topRightLabel: string,
  inner: string,
  siteHost = "blood.minpeter.internal",
): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <radialGradient id="crimsonGlow" cx="88%" cy="16%" r="62%">
      <stop offset="0%" stop-color="#dc1f3a" stop-opacity="0.18"/>
      <stop offset="55%" stop-color="#dc1f3a" stop-opacity="0.03"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0"/>
    </radialGradient>
    <pattern id="grid" width="60" height="60" patternUnits="userSpaceOnUse">
      <path d="M 60 0 L 0 0 0 60" fill="none" stroke="#ffffff" stroke-opacity="0.032" stroke-width="1"/>
    </pattern>
  </defs>
  <rect width="1200" height="630" fill="#000000"/>
  <rect width="1200" height="630" fill="url(#grid)"/>
  <rect width="1200" height="630" fill="url(#crimsonGlow)"/>
  <rect x="36" y="36" width="1128" height="558" fill="#060608" fill-opacity="0.78" stroke="#ffffff" stroke-opacity="0.14" stroke-width="1"/>
  <!-- Corner precision ticks (crimson accent) -->
  <path d="M36 54 V36 H54 M1146 36 H1164 V54 M36 576 V594 H54 M1146 594 H1164 V576" fill="none" stroke="#dc1f3a" stroke-opacity="0.88" stroke-width="2"/>
  <!-- Header bar -->
  <line x1="72" y1="104" x2="1128" y2="104" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1"/>
  <!-- Blood droplet mark -->
  <path d="M78 60.5c.8 0 1.5.4 1.9 1.1l6.8 11.6a10 10 0 1 1-17.4 0l6.8-11.6c.4-.7 1.1-1.1 1.9-1.1Z" fill="#dc1f3a"/>
  <text x="102" y="77" fill="#fafafa" font-family="${MONO_FONT}" font-size="14" font-weight="700" letter-spacing="2.4">BLOOD INDEX</text>
  <text x="1128" y="77" text-anchor="end" fill="#ffffff" fill-opacity="0.52" font-family="${MONO_FONT}" font-size="13" letter-spacing="1.8">${escapeXml(topRightLabel)}</text>
  ${inner}
  <!-- Footer bar -->
  <line x1="72" y1="528" x2="1128" y2="528" stroke="#ffffff" stroke-opacity="0.12" stroke-width="1"/>
  <text x="72" y="566" fill="#ffffff" fill-opacity="0.46" font-family="${MONO_FONT}" font-size="14" letter-spacing="0.8">${escapeXml(siteHost)}</text>
  <text x="1128" y="566" text-anchor="end" fill="#ffffff" fill-opacity="0.36" font-family="${MONO_FONT}" font-size="13" letter-spacing="1.2">BLOOD ECOSYSTEM RADAR · BLOOD-LANG.ORG</text>
</svg>`;
}

export function renderProjectOgSvg(input: ProjectCardInput): string {
  const { project, liveStars, liveRelease } = input;
  const stars = Math.max(project.stars, liveStars ?? 0);
  const release = liveRelease || project.latestRelease;
  const statusLabel = formatStatus(project.status);

  const titleLen = project.name.length;
  const titleSize = titleLen > 24 ? 46 : titleLen > 16 ? 58 : 72;
  const titleLines = wrapText(project.name, titleLen > 24 ? 28 : 20, 2);
  const taglineLines = wrapText(project.tagline, 56, 3);
  const taglineStartY = titleLines.length > 1 ? 316 : 272;

  const metrics: Array<{ label: string; value: string }> = [];
  if (stars > 0) metrics.push({ label: "STARS", value: formatCompact(stars) });
  if (project.bloodLoc && project.bloodLoc > 0) {
    metrics.push({ label: "BLOOD LOC", value: formatCompact(project.bloodLoc) });
  }
  if (release) {
    const cleanRel = release.length > 12 ? `${release.slice(0, 11)}…` : release;
    metrics.push({ label: "RELEASE", value: cleanRel });
  }

  const metricPositions: Array<{
    label: string;
    value: string;
    rightX: number;
    width: number;
  }> = [];
  let cursorRight = 1128;
  for (let i = metrics.length - 1; i >= 0; i--) {
    const m = metrics[i];
    const estWidth = Math.max(m.value.length * 14, m.label.length * 9, 72);
    metricPositions.unshift({ ...m, rightX: cursorRight, width: estWidth });
    cursorRight -= estWidth + 36;
  }

  const rawRepo = project.fullName;
  const repoLabel =
    rawRepo.length > 44 ? `${rawRepo.slice(0, 43)}…` : rawRepo;

  const metricSvg = metricPositions
    .map(
      (m) => `
      <text x="${m.rightX}" y="458" text-anchor="end" fill="#ffffff" fill-opacity="0.4" font-family="${MONO_FONT}" font-size="11" letter-spacing="1.6">${escapeXml(m.label)}</text>
      <text x="${m.rightX}" y="488" text-anchor="end" fill="#fafafa" font-family="${MONO_FONT}" font-size="22" font-weight="700">${escapeXml(m.value)}</text>`,
    )
    .join("");

  const inner = `
  <rect x="72" y="132" width="10" height="10" fill="${project.official ? "#dc1f3a" : "#ffffff"}" fill-opacity="${project.official || project.status === "breakout" ? "0.95" : "0.55"}"/>
  <text x="92" y="142" fill="#ffffff" fill-opacity="0.76" font-family="${MONO_FONT}" font-size="14" letter-spacing="2">${escapeXml(project.category.toUpperCase())}</text>
  <text x="1128" y="142" text-anchor="end" fill="${project.official ? "#dc1f3a" : "#ffffff"}" fill-opacity="${project.official ? "0.95" : "0.52"}" font-family="${MONO_FONT}" font-size="13" font-weight="700" letter-spacing="2">${escapeXml(statusLabel)}</text>

  ${titleLines
    .map(
      (line, i) =>
        `<text x="72" y="${216 + i * (titleSize + 10)}" fill="#fafafa" font-family="${SANS_FONT}" font-size="${titleSize}" font-weight="700" letter-spacing="-1.6">${escapeXml(line)}</text>`,
    )
    .join("\n  ")}

  ${taglineLines
    .map(
      (line, i) =>
        `<text x="72" y="${taglineStartY + i * 36}" fill="#ffffff" fill-opacity="0.68" font-family="${SANS_FONT}" font-size="24">${escapeXml(line)}</text>`,
    )
    .join("\n  ")}

  <text x="72" y="458" fill="#ffffff" fill-opacity="0.4" font-family="${MONO_FONT}" font-size="11" letter-spacing="1.6">REPOSITORY</text>
  <text x="72" y="486" fill="#fafafa" fill-opacity="0.88" font-family="${MONO_FONT}" font-size="17">${escapeXml(repoLabel)}</text>
  ${metricSvg}
  `;

  return baseFrame(
    `PROJECT FILE · /P/${project.slug.toUpperCase()}`,
    inner,
    input.siteHost,
  );
}

export function renderBuilderOgSvg(input: BuilderCardInput): string {
  const { builder, projectNames } = input;
  const bioLines = wrapText(builder.bio, 48, 3);
  const rawWorks = projectNames.slice(0, 5).join("  ·  ");
  const worksLine =
    rawWorks.length > 82 ? `${rawWorks.slice(0, 81).replace(/[\s·]+$/, "")}…` : rawWorks;

  const initials = builder.name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  const inner = `
  <text x="72" y="142" fill="#dc1f3a" font-family="${MONO_FONT}" font-size="14" font-weight="700" letter-spacing="2">BLOOD BUILDER · @${escapeXml(builder.handle.toUpperCase())}</text>
  <text x="72" y="220" fill="#fafafa" font-family="${SANS_FONT}" font-size="64" font-weight="700" letter-spacing="-1.8">${escapeXml(builder.name)}</text>
  <text x="72" y="264" fill="#ffffff" fill-opacity="0.62" font-family="${MONO_FONT}" font-size="17">${escapeXml(builder.role)}</text>
  ${bioLines
    .map(
      (line, i) =>
        `<text x="72" y="${320 + i * 32}" fill="#ffffff" fill-opacity="0.72" font-family="${SANS_FONT}" font-size="22">${escapeXml(line)}</text>`,
    )
    .join("\n  ")}

  <circle cx="1010" cy="274" r="96" fill="#10090c" stroke="#dc1f3a" stroke-opacity="0.55" stroke-width="2"/>
  <text x="1010" y="294" text-anchor="middle" fill="#fafafa" font-family="${MONO_FONT}" font-size="48" font-weight="700">${escapeXml(initials || "BL")}</text>

  <text x="72" y="458" fill="#ffffff" fill-opacity="0.4" font-family="${MONO_FONT}" font-size="11" letter-spacing="1.8">INDEXED BLOOD PROJECTS (${builder.projectSlugs.length})</text>
  <text x="72" y="488" fill="#fafafa" font-family="${MONO_FONT}" font-size="17">${escapeXml(worksLine)}</text>
  <text x="1128" y="458" text-anchor="end" fill="#ffffff" fill-opacity="0.4" font-family="${MONO_FONT}" font-size="11" letter-spacing="1.8">TOTAL STARS</text>
  <text x="1128" y="488" text-anchor="end" fill="#dc1f3a" font-family="${MONO_FONT}" font-size="24" font-weight="700">${escapeXml(formatCompact(builder.totalStars))}</text>
  `;

  return baseFrame(
    `BUILDERS · @${builder.handle.toUpperCase()}`,
    inner,
    input.siteHost,
  );
}

export function renderPageOgSvg(input: PageCardInput): string {
  const { page, catalog } = input;

  const meta: Record<
    PageCardInput["page"],
    { eyebrow: string; title: string; subtitle: string; route: string }
  > = {
    index: {
      eyebrow: "BLOOD ECOSYSTEM RADAR",
      title: "Everything built in Blood.",
      subtitle: `${catalog.stats.indexedProjects} curated projects, ${catalog.stats.ecosystemRepos.toLocaleString("en-US")}+ public repos, and ${(catalog.stats.ecosystemLoc / 1_000_000).toFixed(1)}M lines of Blood tracked live.`,
      route: "/",
    },
    graph: {
      eyebrow: "INTERACTIVE CONSTELLATION",
      title: "Builder × Project Graph.",
      subtitle: `Explore how ${catalog.stats.buildersCount} Blood builders cluster across ${catalog.stats.indexedProjects} projects and 7 stack layers.`,
      route: "/GRAPH",
    },
    feed: {
      eyebrow: "CHRONOLOGICAL FIELD LOG",
      title: "Release dispatches.",
      subtitle: `${catalog.stats.dispatchesCount} compiler releases, breakout community launches, and ecosystem milestones.`,
      route: "/FEED",
    },
    team: {
      eyebrow: `DIRECTORY · ${catalog.stats.buildersCount} BUILDERS`,
      title: "The Blood builders.",
      subtitle:
        "Core Anomaly language engineers and independent builders shipping compilers, AI engines, browsers, and native apps in Blood.",
      route: "/TEAM",
    },
    pulse: {
      eyebrow: "ECOSYSTEM TELEMETRY & LOC",
      title: "Blood Pulse.",
      subtitle: `${catalog.stats.ecosystemRepos.toLocaleString("en-US")} repositories and ${(catalog.stats.ecosystemLoc / 1_000_000).toFixed(1)}M lines of Blood — daily repo velocity, compiler breakdown & LOC leaderboard.`,
      route: "/PULSE",
    },
    stack: {
      eyebrow: "VERTICAL ECOSYSTEM ARCHITECTURE",
      title: "The Blood stack.",
      subtitle:
        "Compiler → Toolchain → Systems & DB → CLI → Web & WASM → Native Mobile/Desktop → AI & Creative.",
      route: "/STACK",
    },
  };

  const info = meta[page];
  const subLines = wrapText(info.subtitle, 52, 3);

  const motif =
    page === "graph"
      ? `
      <g stroke="#ffffff" stroke-opacity="0.22" stroke-width="1">
        <line x1="910" y1="205" x2="1020" y2="175"/>
        <line x1="910" y1="205" x2="985" y2="285"/>
        <line x1="910" y1="205" x2="860" y2="300"/>
        <line x1="1020" y1="175" x2="1095" y2="255"/>
        <line x1="985" y1="285" x2="1095" y2="255"/>
        <line x1="985" y1="285" x2="1045" y2="380"/>
        <line x1="860" y1="300" x2="940" y2="395"/>
        <line x1="940" y1="395" x2="1045" y2="380"/>
      </g>
      <circle cx="985" cy="285" r="12" fill="#dc1f3a"/>
      <circle cx="910" cy="205" r="8" fill="#fafafa"/>
      <circle cx="1020" cy="175" r="5" fill="#fafafa" fill-opacity="0.7"/>
      <circle cx="1095" cy="255" r="6" fill="#fafafa" fill-opacity="0.75"/>
      <circle cx="860" cy="300" r="6" fill="#fafafa" fill-opacity="0.65"/>
      <circle cx="940" cy="395" r="5" fill="#fafafa" fill-opacity="0.6"/>
      <circle cx="1045" cy="380" r="8" fill="#fafafa" fill-opacity="0.9"/>
      <circle cx="985" cy="285" r="54" fill="none" stroke="#dc1f3a" stroke-opacity="0.25" stroke-dasharray="3 5"/>`
      : page === "pulse"
        ? `
      <polyline fill="none" stroke="#dc1f3a" stroke-width="3" points="860,385 895,382 930,378 965,372 1000,358 1035,310 1070,225 1105,178"/>
      <circle cx="1105" cy="178" r="6" fill="#dc1f3a"/>
      <line x1="860" y1="390" x2="1115" y2="390" stroke="#ffffff" stroke-opacity="0.18" stroke-width="1"/>`
        : page === "stack"
          ? `
      ${[0, 1, 2, 3, 4, 5, 6]
        .map(
          (i) =>
            `<rect x="${872 + i * 7}" y="${168 + i * 34}" width="${248 - i * 14}" height="22" fill="${i === 0 ? "#dc1f3a" : "#ffffff"}" fill-opacity="${i === 0 ? "0.35" : (0.14 - i * 0.014).toFixed(3)}" stroke="${i === 0 ? "#dc1f3a" : "#ffffff"}" stroke-opacity="${i === 0 ? "0.8" : "0.26"}" stroke-width="1"/>`,
        )
        .join("\n      ")}`
          : `
      <path d="M1010 165c6 0 11 3 14 8l50 86a74 74 0 1 1-128 0l50-86c3-5 8-8 14-8Z" fill="#dc1f3a" fill-opacity="0.16" stroke="#dc1f3a" stroke-opacity="0.55" stroke-width="1.5"/>`;

  const statsRow = [
    { label: "CURATED", value: String(catalog.stats.indexedProjects) },
    { label: "PUBLIC REPOS", value: formatCompact(catalog.stats.ecosystemRepos) },
    { label: "BLOOD LOC", value: formatCompact(catalog.stats.ecosystemLoc) },
    { label: "BUILDERS", value: String(catalog.stats.buildersCount) },
  ]
    .map((s, i) => {
      const x = 72 + i * 215;
      return `
      <text x="${x}" y="458" fill="#ffffff" fill-opacity="0.4" font-family="${MONO_FONT}" font-size="11" letter-spacing="1.8">${s.label}</text>
      <text x="${x}" y="490" fill="${i === 2 ? "#dc1f3a" : "#fafafa"}" font-family="${MONO_FONT}" font-size="24" font-weight="700">${s.value}</text>`;
    })
    .join("");

  const inner = `
  <text x="72" y="148" fill="#dc1f3a" font-family="${MONO_FONT}" font-size="14" font-weight="700" letter-spacing="2.2">${escapeXml(info.eyebrow)}</text>
  <text x="72" y="230" fill="#fafafa" font-family="${SANS_FONT}" font-size="66" font-weight="700" letter-spacing="-2">${escapeXml(info.title)}</text>
  ${subLines
    .map(
      (line, i) =>
        `<text x="72" y="${290 + i * 34}" fill="#ffffff" fill-opacity="0.68" font-family="${SANS_FONT}" font-size="23">${escapeXml(line)}</text>`,
    )
    .join("\n  ")}
  ${motif}
  ${statsRow}
  `;

  return baseFrame(`ROUTE · ${info.route}`, inner, input.siteHost);
}
