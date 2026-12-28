import { useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, ExternalLink } from "lucide-react";
import type { BloodDataset } from "../data/types";
import { CATEGORIES, formatLoc, formatNumber } from "../lib/format";
import { useProductNav } from "../lib/productNavContext";

interface PulsePageProps {
  dataset: BloodDataset;
}

export function PulsePage({ dataset }: PulsePageProps) {
  const navigate = useNavigate();
  const { openProduct } = useProductNav();
  const { pulse, stats } = dataset;

  const [hoveredDay, setHoveredDay] = useState<number | null>(null);
  const [hoveredStarIdx, setHoveredStarIdx] = useState<number | null>(null);

  const maxDailyCreated = useMemo(
    () => Math.max(1, ...pulse.repoCreation.map((d) => d.created)),
    [pulse.repoCreation],
  );

  const totalCoreLines = useMemo(
    () => Math.max(1, pulse.coreAreas.reduce((sum, a) => sum + a.lines, 0)),
    [pulse.coreAreas],
  );

  const categoryBreakdown = useMemo(() => {
    const counts = new Map<string, { count: number; stars: number }>();
    for (const c of CATEGORIES) counts.set(c, { count: 0, stars: 0 });
    for (const p of dataset.projects) {
      const cur = counts.get(p.category) || { count: 0, stars: 0 };
      cur.count += 1;
      cur.stars += p.stars;
      counts.set(p.category, cur);
    }
    return CATEGORIES.map((name) => ({
      name,
      count: counts.get(name)?.count || 0,
      stars: counts.get(name)?.stars || 0,
    })).sort((a, b) => b.count - a.count);
  }, [dataset.projects]);

  const maxCatCount = useMemo(
    () => Math.max(1, ...categoryBreakdown.map((c) => c.count)),
    [categoryBreakdown],
  );

  // Star trajectory SVG geometry
  const starSeries = useMemo(() => {
    const pts = pulse.starHistory;
    if (pts.length < 2) return null;
    const minT = Date.parse(pts[0].at);
    const maxT = Date.parse(pts[pts.length - 1].at);
    const spanT = Math.max(1, maxT - minT);
    const maxStars = Math.max(1, ...pts.map((p) => p.stars));

    const W = 560;
    const H = 220;
    const padL = 44;
    const padR = 14;
    const padT = 16;
    const padB = 28;
    const innerW = W - padL - padR;
    const innerH = H - padT - padB;

    const coords = pts.map((p, i) => {
      const t = Date.parse(p.at);
      const x = padL + ((t - minT) / spanT) * innerW;
      const y = padT + innerH - (p.stars / maxStars) * innerH;
      return { x, y, at: p.at, stars: p.stars, idx: i };
    });

    const linePath = coords
      .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
      .join(" ");
    const areaPath = `${linePath} L${coords[coords.length - 1].x.toFixed(1)},${(padT + innerH).toFixed(1)} L${coords[0].x.toFixed(1)},${(padT + innerH).toFixed(1)} Z`;

    return { W, H, padL, padR, padT, padB, innerW, innerH, maxStars, coords, linePath, areaPath };
  }, [pulse.starHistory]);

  const activeDay =
    hoveredDay !== null
      ? pulse.repoCreation[hoveredDay]
      : pulse.repoCreation[pulse.repoCreation.length - 1];

  const activeStarPoint =
    starSeries && hoveredStarIdx !== null
      ? starSeries.coords[hoveredStarIdx]
      : starSeries
        ? starSeries.coords[starSeries.coords.length - 1]
        : null;

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 pb-20 sm:px-8">
      {/* Header */}
      <section className="border-b border-white/[0.12] pt-12 pb-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="blood-eyebrow mb-2 text-[#ff5a70]">
              Ecosystem Telemetry
            </div>
            <h1 className="blood-display text-4xl sm:text-6xl text-white">
              Pulse.
            </h1>
          </div>
          <div className="max-w-sm space-y-1 text-[13px] leading-relaxed text-white/66 md:text-right">
            <p>
              Macro growth velocity of the Blood language ecosystem synthesized
              from Blood Watch, ExtraBinoss Awesome-Blood, and GitHub.
            </p>
            <p className="font-mono-tech text-[11px] text-white/52">
              Snapshot · {pulse.awesomeSnapshotDate}
            </p>
          </div>
        </div>
      </section>

      {/* 4 Headline KPI Hairline Grid */}
      <section className="grid grid-cols-2 border-b border-white/[0.12] lg:grid-cols-4">
        <div className="border-r border-b border-white/[0.1] py-7 pr-5 lg:border-b-0">
          <div className="blood-eyebrow text-[10px] text-white/55">
            Public Blood Repos
          </div>
          <div className="blood-display mt-2 text-3xl sm:text-4xl text-white">
            {formatNumber(pulse.totalTrackedRepos)}
          </div>
          <p className="mt-2 font-mono-tech text-[11px] text-white/54">
            {formatNumber(pulse.bloodWatchRepos)} scanned ·{" "}
            {formatNumber(pulse.topicBloodLangCount)} #blood-lang
          </p>
        </div>

        <div className="border-b border-white/[0.1] py-7 pl-5 lg:border-r lg:border-b-0 lg:px-6">
          <div className="blood-eyebrow text-[10px] text-white/55">
            Gross Blood Code
          </div>
          <div className="blood-display mt-2 text-3xl sm:text-4xl text-[#ff5a70]">
            {(pulse.awesomeGrossLoc / 1_000_000).toFixed(2)}M
          </div>
          <p className="mt-2 font-mono-tech text-[11px] text-white/54">
            {(pulse.bloodWatchUniqueLoc / 1_000_000).toFixed(2)}M deduplicated ·{" "}
            {formatNumber(pulse.bloodWatchUniqueFiles)} files
          </p>
        </div>

        <div className="border-r border-white/[0.1] py-7 pr-5 lg:px-6">
          <div className="blood-eyebrow text-[10px] text-white/55">
            anomalyco/blood
          </div>
          <div className="blood-display mt-2 text-3xl sm:text-4xl text-white">
            {formatNumber(pulse.coreStars)}★
          </div>
          <p className="mt-2 font-mono-tech text-[11px] text-white/54">
            {pulse.coreLatestRelease} · {formatNumber(pulse.coreForks)} forks ·{" "}
            {formatNumber(pulse.bloodWatchOwners)} owners
          </p>
        </div>

        <div className="py-7 pl-5 lg:pl-6">
          <div className="blood-eyebrow text-[10px] text-white/55">
            Curated Index
          </div>
          <div className="blood-display mt-2 text-3xl sm:text-4xl text-white">
            {stats.indexedProjects}
          </div>
          <p className="mt-2 font-mono-tech text-[11px] text-white/54">
            {stats.officialProjects} official · {stats.communityProjects}{" "}
            community · {stats.buildersCount} builders
          </p>
        </div>
      </section>

      {/* Primary Charts Grid */}
      <section className="grid grid-cols-1 gap-8 border-b border-white/[0.12] py-10 lg:grid-cols-2 lg:gap-10">
        {/* Chart 1: Daily Repo Creation Velocity */}
        <div className="border border-white/[0.1] bg-[#060607] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="blood-eyebrow text-[10px] text-[#ff5a70]">
                Blood Watch · Daily Velocity
              </div>
              <h2 className="blood-heading mt-1 text-xl text-white">
                New public Blood repos per day
              </h2>
            </div>
            {activeDay && (
              <div className="text-right font-mono-tech">
                <div className="text-sm text-white">
                  +{activeDay.created.toLocaleString()} repos
                  {activeDay.partial ? "*" : ""}
                </div>
                <div className="text-[10px] text-white/52">
                  {activeDay.date} · {activeDay.cumulative.toLocaleString()}{" "}
                  cumul.
                </div>
              </div>
            )}
          </div>

          <div className="mt-6">
            <svg
              viewBox="0 0 560 220"
              className="h-auto w-full overflow-visible"
              role="img"
              aria-label="Daily Blood repository creation chart"
              onMouseLeave={() => setHoveredDay(null)}
            >
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const y = 16 + (1 - frac) * 172;
                return (
                  <g key={frac}>
                    <line
                      x1="40"
                      y1={y}
                      x2="548"
                      y2={y}
                      stroke="rgba(255,255,255,0.07)"
                      strokeDasharray="2 4"
                    />
                    <text
                      x="34"
                      y={y + 3}
                      textAnchor="end"
                      fill="rgba(255,255,255,0.42)"
                      fontSize="9"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {Math.round(maxDailyCreated * frac)}
                    </text>
                  </g>
                );
              })}

              {pulse.repoCreation.map((d, i) => {
                const count = pulse.repoCreation.length;
                const slotW = (548 - 44) / Math.max(1, count);
                const barW = Math.max(10, slotW * 0.62);
                const x = 44 + i * slotW + (slotW - barW) / 2;
                const barH = Math.max(
                  3,
                  (d.created / maxDailyCreated) * 172,
                );
                const y = 188 - barH;
                const isPeak = d.created >= 100;
                const isHovered = hoveredDay === i;

                return (
                  <g
                    key={d.date}
                    onMouseEnter={() => setHoveredDay(i)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={44 + i * slotW}
                      y={12}
                      width={slotW}
                      height={196}
                      fill="transparent"
                    />
                    <rect
                      x={x}
                      y={y}
                      width={barW}
                      height={barH}
                      fill={
                        isHovered
                          ? "#ffffff"
                          : isPeak
                            ? "#dc1f3a"
                            : "rgba(255,255,255,0.34)"
                      }
                      opacity={d.partial && !isHovered ? 0.72 : 1}
                    />
                    <text
                      x={x + barW / 2}
                      y={205}
                      textAnchor="middle"
                      fill={
                        isHovered
                          ? "#ffffff"
                          : "rgba(255,255,255,0.46)"
                      }
                      fontSize="9"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {d.date.slice(8)}
                    </text>
                  </g>
                );
              })}
            </svg>
            <p className="mt-2 font-mono-tech text-[10px] text-white/44">
              December 12–24, 2026 (*Dec 24 partial Blood Watch window before
              3,672+ ExtraBinoss expansion)
            </p>
          </div>
        </div>

        {/* Chart 2: anomalyco/blood Star Trajectory */}
        <div className="border border-white/[0.1] bg-[#060607] p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="blood-eyebrow text-[10px] text-[#ff5a70]">
                Core Compiler Traction
              </div>
              <h2 className="blood-heading mt-1 text-xl text-white">
                anomalyco/blood star curve
              </h2>
            </div>
            {activeStarPoint && (
              <div className="text-right font-mono-tech">
                <div className="text-sm text-white">
                  {activeStarPoint.stars.toLocaleString()}★
                </div>
                <div className="text-[10px] text-white/52">
                  {activeStarPoint.at.slice(0, 10)}
                </div>
              </div>
            )}
          </div>

          {starSeries && (
            <div className="mt-6">
              <svg
                viewBox={`0 0 ${starSeries.W} ${starSeries.H}`}
                className="h-auto w-full overflow-visible"
                role="img"
                aria-label="anomalyco/blood GitHub star growth chart"
                onMouseLeave={() => setHoveredStarIdx(null)}
              >
                <defs>
                  <linearGradient
                    id="bloodStarGrad"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop offset="0%" stopColor="#dc1f3a" stopOpacity="0.34" />
                    <stop offset="100%" stopColor="#dc1f3a" stopOpacity="0.01" />
                  </linearGradient>
                </defs>

                {[0.25, 0.5, 0.75, 1].map((frac) => {
                  const y =
                    starSeries.padT + (1 - frac) * starSeries.innerH;
                  return (
                    <g key={frac}>
                      <line
                        x1={starSeries.padL}
                        y1={y}
                        x2={starSeries.W - starSeries.padR}
                        y2={y}
                        stroke="rgba(255,255,255,0.07)"
                        strokeDasharray="2 4"
                      />
                      <text
                        x={starSeries.padL - 6}
                        y={y + 3}
                        textAnchor="end"
                        fill="rgba(255,255,255,0.42)"
                        fontSize="9"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {formatNumber(Math.round(starSeries.maxStars * frac))}
                      </text>
                    </g>
                  );
                })}

                <path d={starSeries.areaPath} fill="url(#bloodStarGrad)" />
                <path
                  d={starSeries.linePath}
                  fill="none"
                  stroke="#dc1f3a"
                  strokeWidth="2"
                />

                {activeStarPoint && (
                  <g>
                    <line
                      x1={activeStarPoint.x}
                      y1={starSeries.padT}
                      x2={activeStarPoint.x}
                      y2={starSeries.padT + starSeries.innerH}
                      stroke="rgba(255,255,255,0.28)"
                      strokeDasharray="2 3"
                    />
                    <circle
                      cx={activeStarPoint.x}
                      cy={activeStarPoint.y}
                      r="4"
                      fill="#ffffff"
                      stroke="#dc1f3a"
                      strokeWidth="2"
                    />
                  </g>
                )}

                {/* Invisible hover bands */}
                {starSeries.coords.map((pt, i) => {
                  const prevX =
                    i === 0
                      ? starSeries.padL
                      : (starSeries.coords[i - 1].x + pt.x) / 2;
                  const nextX =
                    i === starSeries.coords.length - 1
                      ? starSeries.W - starSeries.padR
                      : (pt.x + starSeries.coords[i + 1].x) / 2;
                  return (
                    <rect
                      key={pt.at}
                      x={prevX}
                      y={starSeries.padT}
                      width={Math.max(4, nextX - prevX)}
                      height={starSeries.innerH}
                      fill="transparent"
                      onMouseEnter={() => setHoveredStarIdx(i)}
                      className="cursor-crosshair"
                    />
                  );
                })}

                {/* Start / Mid / End axis labels */}
                {[
                  starSeries.coords[0],
                  starSeries.coords[Math.floor(starSeries.coords.length / 2)],
                  starSeries.coords[starSeries.coords.length - 1],
                ].map((pt, i) => (
                  <text
                    key={`${pt.at}-${i}`}
                    x={pt.x}
                    y={starSeries.H - 6}
                    textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
                    fill="rgba(255,255,255,0.46)"
                    fontSize="9"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {pt.at.slice(5, 10)}
                  </text>
                ))}
              </svg>
              <p className="mt-2 font-mono-tech text-[10px] text-white/44">
                1 star on Dec 12 → {pulse.coreStars.toLocaleString()} stars in
                16 days ({pulse.starHistory.length} checkpoints)
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Breakdown Panels: Compiler Core Areas & Indexed Categories */}
      <section className="grid grid-cols-1 gap-10 border-b border-white/[0.12] py-10 lg:grid-cols-2">
        {/* Core compiler anatomy */}
        <div className="space-y-5">
          <div className="flex items-baseline justify-between border-b border-white/[0.1] pb-3">
            <div>
              <div className="blood-eyebrow text-[10px] text-[#ff5a70]">
                anomalyco/blood Anatomy
              </div>
              <h2 className="blood-heading mt-1 text-xl text-white">
                Core repository by subsystem
              </h2>
            </div>
            <span className="font-mono-tech text-xs text-white/58">
              {formatLoc(totalCoreLines)}
            </span>
          </div>

          <div className="space-y-4">
            {pulse.coreAreas.map((area) => {
              const pct = Math.max(1.5, (area.lines / totalCoreLines) * 100);
              return (
                <div key={area.name} className="space-y-1.5">
                  <div className="flex items-center justify-between font-mono-tech text-xs">
                    <span className="text-white/90">{area.name}/</span>
                    <span className="text-white/62">
                      {formatNumber(area.lines)} lines ·{" "}
                      {formatNumber(area.files)} files (
                      {((area.lines / totalCoreLines) * 100).toFixed(1)}%)
                    </span>
                  </div>
                  <div className="h-[5px] w-full bg-white/[0.07]">
                    <div
                      className="h-full bg-[#dc1f3a]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category distribution */}
        <div className="space-y-5">
          <div className="flex items-baseline justify-between border-b border-white/[0.1] pb-3">
            <div>
              <div className="blood-eyebrow text-[10px] text-white/62">
                Curated Index Composition
              </div>
              <h2 className="blood-heading mt-1 text-xl text-white">
                Projects by category
              </h2>
            </div>
            <span className="font-mono-tech text-xs text-white/58">
              Click any bar to filter
            </span>
          </div>

          <div className="space-y-3.5">
            {categoryBreakdown.map((c) => {
              const pct = Math.max(4, (c.count / maxCatCount) * 100);
              const isCore = c.name === "Official & Core";
              return (
                <button
                  key={c.name}
                  type="button"
                  onClick={() => navigate({ to: "/", search: { cat: c.name } })}
                  className="group block w-full cursor-pointer space-y-1.5 text-left"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-white/85 transition-colors group-hover:text-white">
                      {c.name}
                    </span>
                    <span className="font-mono-tech text-white/58">
                      {c.count} repos · {formatNumber(c.stars)}★
                    </span>
                  </div>
                  <div className="h-[5px] w-full bg-white/[0.07]">
                    <div
                      className={`h-full transition-colors ${
                        isCore
                          ? "bg-[#dc1f3a]"
                          : "bg-white/65 group-hover:bg-[#dc1f3a]"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Top Blood LOC Leaderboard */}
      <section className="pt-10">
        <div className="mb-4 flex flex-col gap-2 border-b border-white/[0.12] pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="blood-eyebrow text-[10px] text-[#ff5a70]">
              Codebase Scale Leaderboard
            </div>
            <h2 className="blood-heading mt-1 text-2xl text-white">
              Largest Blood repositories by lines of code
            </h2>
          </div>
          <span className="font-mono-tech text-xs text-white/54">
            Measured across .blood source files
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-white/[0.14] blood-eyebrow text-[10px] text-white/55">
                <th className="py-3 pr-4">#</th>
                <th className="py-3 pr-4">Repository</th>
                <th className="py-3 pr-4 text-right">.blood Files</th>
                <th className="py-3 pr-4 text-right">Blood LOC</th>
                <th className="py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] font-mono-tech text-xs">
              {pulse.topLocRepos.map((repo, idx) => (
                <tr
                  key={repo.fullName}
                  className="transition-colors hover:bg-white/[0.03]"
                >
                  <td className="py-3.5 pr-4 text-white/46">
                    {String(idx + 1).padStart(2, "0")}
                  </td>
                  <td className="py-3.5 pr-4 font-sans text-sm text-white/90">
                    {repo.fullName}
                  </td>
                  <td className="py-3.5 pr-4 text-right text-white/62">
                    {repo.files.toLocaleString()}
                  </td>
                  <td className="py-3.5 pr-4 text-right text-white">
                    {repo.loc.toLocaleString()}
                  </td>
                  <td className="py-3.5 text-right">
                    {repo.slug ? (
                      <button
                        type="button"
                        onClick={() => openProduct(repo.slug!)}
                        className="inline-flex cursor-pointer items-center gap-1 text-[#ff5a70] hover:text-white"
                      >
                        Dossier
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-white/60 hover:text-white"
                      >
                        GitHub
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
