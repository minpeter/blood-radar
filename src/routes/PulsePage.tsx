import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, ExternalLink } from "lucide-react";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import { usePulseDetail } from "../data/catalogClient";
import type { BloodDataset } from "../data/types";
import { CATEGORIES, formatLoc, formatNumber } from "../lib/format";
import { useProductNav } from "../lib/productNavContext";

interface PulsePageProps {
  dataset: BloodDataset;
}

function useElementWidth(
  ref: React.RefObject<HTMLDivElement | null>,
  fallback = 520,
): number {
  const [width, setWidth] = useState(fallback);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const w = Math.round(el.getBoundingClientRect().width);
      if (w > 0) setWidth(w);
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [ref]);
  return width;
}

function formatShortMonthDay(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function PulsePage({ dataset }: PulsePageProps) {
  const navigate = useNavigate();
  const { openProduct } = useProductNav();
  const { pulse, stats } = dataset;

  const [selectedDay, setSelectedDay] = useState<number | null>(null);
  const [selectedStarIdx, setSelectedStarIdx] = useState<number | null>(null);

  const barChartRef = useRef<HTMLDivElement | null>(null);
  const starChartRef = useRef<HTMLDivElement | null>(null);
  const barWidth = Math.max(260, useElementWidth(barChartRef, 520));
  const starWidth = Math.max(260, useElementWidth(starChartRef, 520));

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

  // Sync star history's final checkpoint with live pulse.coreStars so header, curve, caption & KPI always agree
  const effectiveStarHistory = useMemo(() => {
    const pts = pulse.starHistory.map((p) => ({ ...p }));
    if (pts.length === 0) return pts;
    const last = pts[pts.length - 1];
    const targetStars = Math.max(last.stars, pulse.coreStars);
    const liveDate =
      (dataset.generatedAt || last.at).slice(0, 10) > last.at.slice(0, 10)
        ? dataset.generatedAt
        : last.at;
    if (targetStars > last.stars) {
      if (liveDate.slice(0, 10) === last.at.slice(0, 10)) {
        pts[pts.length - 1] = { at: liveDate, stars: targetStars };
      } else {
        pts.push({ at: liveDate, stars: targetStars });
      }
    }
    return pts;
  }, [pulse.starHistory, pulse.coreStars, dataset.generatedAt]);

  // Daily bar chart responsive 1:1 CSS-pixel geometry (zero overflow, legible 10.5px labels on all viewports)
  const barChart = useMemo(() => {
    const W = barWidth;
    const H = W < 400 ? 196 : 220;
    const padL = 38;
    const padR = 10;
    const padT = 16;
    const padB = 28;
    const innerW = Math.max(120, W - padL - padR);
    const innerH = H - padT - padB;
    const count = Math.max(1, pulse.repoCreation.length);
    const slotW = innerW / count;
    const barW = Math.max(6, Math.min(28, slotW * 0.62));
    const dense = W < 380;
    return { W, H, padL, padR, padT, padB, innerW, innerH, slotW, barW, dense };
  }, [barWidth, pulse.repoCreation.length]);

  // Star trajectory responsive 1:1 CSS-pixel geometry
  const starSeries = useMemo(() => {
    const pts = effectiveStarHistory;
    if (pts.length < 2) return null;
    const minT = Date.parse(pts[0].at);
    const maxT = Date.parse(pts[pts.length - 1].at);
    const spanT = Math.max(1, maxT - minT);
    const maxStars = Math.max(1, ...pts.map((p) => p.stars));

    const W = starWidth;
    const H = W < 400 ? 196 : 220;
    const padL = 44;
    const padR = 12;
    const padT = 16;
    const padB = 28;
    const innerW = Math.max(120, W - padL - padR);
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

    const elapsedDays = Math.max(
      1,
      Math.round((maxT - minT) / (1000 * 60 * 60 * 24)),
    );

    return {
      W,
      H,
      padL,
      padR,
      padT,
      padB,
      innerW,
      innerH,
      maxStars,
      coords,
      linePath,
      areaPath,
      elapsedDays,
      startDate: formatShortMonthDay(pts[0].at),
      endStars: pts[pts.length - 1].stars,
    };
  }, [effectiveStarHistory, starWidth]);

  const activeDay =
    selectedDay !== null && pulse.repoCreation[selectedDay]
      ? pulse.repoCreation[selectedDay]
      : pulse.repoCreation[pulse.repoCreation.length - 1];

  const activeStarPoint =
    starSeries &&
    selectedStarIdx !== null &&
    starSeries.coords[selectedStarIdx]
      ? starSeries.coords[selectedStarIdx]
      : starSeries
        ? starSeries.coords[starSeries.coords.length - 1]
        : null;

  const repoRangeLabel = useMemo(() => {
    if (pulse.repoCreation.length === 0) return "";
    const first = pulse.repoCreation[0].date;
    const last = pulse.repoCreation[pulse.repoCreation.length - 1].date;
    return `${formatShortMonthDay(first)}–${formatShortMonthDay(last)}, ${last.slice(0, 4)}`;
  }, [pulse.repoCreation]);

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
        <div className="border border-white/[0.1] bg-[#060607] p-4 sm:p-6">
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
              <div className="text-left sm:text-right font-mono-tech">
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

          <div ref={barChartRef} className="mt-6 w-full">
            <svg
              viewBox={`0 0 ${barChart.W} ${barChart.H}`}
              width={barChart.W}
              height={barChart.H}
              className="block h-auto w-full overflow-hidden"
              role="img"
              aria-label="Daily Blood repository creation chart"
              onMouseLeave={() => setSelectedDay(null)}
            >
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const y = barChart.padT + (1 - frac) * barChart.innerH;
                return (
                  <g key={frac}>
                    <line
                      x1={barChart.padL}
                      y1={y}
                      x2={barChart.W - barChart.padR}
                      y2={y}
                      stroke="rgba(255,255,255,0.08)"
                      strokeDasharray="2 4"
                    />
                    <text
                      x={barChart.padL - 6}
                      y={y + 3.5}
                      textAnchor="end"
                      fill="rgba(255,255,255,0.52)"
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono, monospace"
                    >
                      {Math.round(maxDailyCreated * frac)}
                    </text>
                  </g>
                );
              })}

              {pulse.repoCreation.map((d, i) => {
                const x =
                  barChart.padL +
                  i * barChart.slotW +
                  (barChart.slotW - barChart.barW) / 2;
                const barH = Math.max(
                  3,
                  (d.created / maxDailyCreated) * barChart.innerH,
                );
                const y = barChart.padT + barChart.innerH - barH;
                const isPeak = d.created >= 100;
                const isSelected = selectedDay === i;
                const showTick =
                  !barChart.dense ||
                  i % 2 === 0 ||
                  i === pulse.repoCreation.length - 1;

                return (
                  <g
                    key={d.date}
                    role="button"
                    tabIndex={0}
                    aria-label={`${d.date}: +${d.created} new repos (${d.cumulative} cumulative)`}
                    onMouseEnter={() => setSelectedDay(i)}
                    onFocus={() => setSelectedDay(i)}
                    onClick={() =>
                      setSelectedDay((prev) => (prev === i ? null : i))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedDay(i);
                      }
                    }}
                    className="cursor-pointer focus:outline-none"
                  >
                    <rect
                      x={barChart.padL + i * barChart.slotW}
                      y={barChart.padT}
                      width={barChart.slotW}
                      height={barChart.innerH + 22}
                      fill="transparent"
                    />
                    <rect
                      x={x}
                      y={y}
                      width={barChart.barW}
                      height={barH}
                      fill={
                        isSelected
                          ? "#ffffff"
                          : isPeak
                            ? "#dc1f3a"
                            : "rgba(255,255,255,0.34)"
                      }
                      opacity={d.partial && !isSelected ? 0.72 : 1}
                    />
                    {showTick && (
                      <text
                        x={x + barChart.barW / 2}
                        y={barChart.H - 7}
                        textAnchor="middle"
                        fill={
                          isSelected
                            ? "#ffffff"
                            : "rgba(255,255,255,0.52)"
                        }
                        fontSize="10.5"
                        fontFamily="IBM Plex Mono, monospace"
                      >
                        {d.date.slice(8)}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>
            <p className="mt-2 font-mono-tech text-[10px] leading-relaxed text-white/48">
              {repoRangeLabel} · Tap or hover any bar (*last day partial Blood
              Watch window before {formatNumber(pulse.totalTrackedRepos)}+
              expansion)
            </p>
          </div>
        </div>

        {/* Chart 2: anomalyco/blood Star Trajectory */}
        <div className="border border-white/[0.1] bg-[#060607] p-4 sm:p-6">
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
              <div className="text-left sm:text-right font-mono-tech">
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
            <div ref={starChartRef} className="mt-6 w-full">
              <svg
                viewBox={`0 0 ${starSeries.W} ${starSeries.H}`}
                width={starSeries.W}
                height={starSeries.H}
                className="block h-auto w-full overflow-hidden"
                role="img"
                aria-label="anomalyco/blood GitHub star growth chart"
                onMouseLeave={() => setSelectedStarIdx(null)}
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
                  const y = starSeries.padT + (1 - frac) * starSeries.innerH;
                  return (
                    <g key={frac}>
                      <line
                        x1={starSeries.padL}
                        y1={y}
                        x2={starSeries.W - starSeries.padR}
                        y2={y}
                        stroke="rgba(255,255,255,0.08)"
                        strokeDasharray="2 4"
                      />
                      <text
                        x={starSeries.padL - 6}
                        y={y + 3.5}
                        textAnchor="end"
                        fill="rgba(255,255,255,0.52)"
                        fontSize="10.5"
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

                {/* Interactive hover / tap / keyboard bands */}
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
                      key={`${pt.at}-${i}`}
                      role="button"
                      tabIndex={0}
                      aria-label={`${pt.at.slice(0, 10)}: ${pt.stars.toLocaleString()} stars`}
                      x={prevX}
                      y={starSeries.padT}
                      width={Math.max(4, nextX - prevX)}
                      height={starSeries.innerH}
                      fill="transparent"
                      onMouseEnter={() => setSelectedStarIdx(i)}
                      onFocus={() => setSelectedStarIdx(i)}
                      onClick={() => setSelectedStarIdx(i)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedStarIdx(i);
                        }
                      }}
                      className="cursor-crosshair focus:outline-none"
                    />
                  );
                })}

                {/* Start / Mid / End axis labels strictly inside viewBox */}
                {[
                  starSeries.coords[0],
                  starSeries.coords[Math.floor(starSeries.coords.length / 2)],
                  starSeries.coords[starSeries.coords.length - 1],
                ].map((pt, i) => (
                  <text
                    key={`${pt.at}-${i}`}
                    x={
                      i === 0
                        ? starSeries.padL
                        : i === 2
                          ? starSeries.W - starSeries.padR
                          : pt.x
                    }
                    y={starSeries.H - 7}
                    textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
                    fill="rgba(255,255,255,0.52)"
                    fontSize="10.5"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {pt.at.slice(5, 10)}
                  </text>
                ))}
              </svg>
              <p className="mt-2 font-mono-tech text-[10px] leading-relaxed text-white/48">
                {effectiveStarHistory[0]?.stars.toLocaleString() || "1"} star on{" "}
                {starSeries.startDate} → {starSeries.endStars.toLocaleString()}{" "}
                stars in {starSeries.elapsedDays} days (
                {effectiveStarHistory.length} checkpoints · tap or hover to
                inspect)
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
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono-tech text-xs">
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
              Select any bar to filter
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
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-white/85 transition-colors group-hover:text-white">
                      {c.name}
                    </span>
                    <span className="font-mono-tech shrink-0 text-white/58">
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

        <div className="overflow-x-auto -mx-5 px-5 sm:mx-0 sm:px-0">
          <table className="w-full min-w-[540px] border-collapse text-left">
            <thead>
              <tr className="border-b border-white/[0.14] blood-eyebrow text-[10px] text-white/55">
                <th className="py-3 pr-4 whitespace-nowrap">#</th>
                <th className="py-3 pr-4 whitespace-nowrap">Repository</th>
                <th className="py-3 pr-4 text-right whitespace-nowrap">
                  .blood Files
                </th>
                <th className="py-3 pr-4 text-right whitespace-nowrap">
                  Blood LOC
                </th>
                <th className="py-3 text-right whitespace-nowrap">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.07] font-mono-tech text-xs">
              {pulse.topLocRepos.map((repo, idx) => (
                <tr
                  key={repo.fullName}
                  className="transition-colors hover:bg-white/[0.03]"
                >
                  <td className="py-3.5 pr-4 whitespace-nowrap text-white/46">
                    {String(idx + 1).padStart(2, "0")}
                  </td>
                  <td className="py-3.5 pr-4 whitespace-nowrap font-sans text-sm text-white/90">
                    {repo.fullName}
                  </td>
                  <td className="py-3.5 pr-4 text-right whitespace-nowrap text-white/62">
                    {repo.files.toLocaleString()}
                  </td>
                  <td className="py-3.5 pr-4 text-right whitespace-nowrap text-white">
                    {repo.loc.toLocaleString()}
                  </td>
                  <td className="py-3.5 text-right whitespace-nowrap">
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

export function PulseRoute() {
  const { dataset } = useBloodDatasetContext();
  const { pulse, loaded } = usePulseDetail();
  const fullDataset = useMemo(() => {
    if (!pulse) return null;
    return {
      ...dataset,
      pulse: {
        ...pulse,
        topicBloodLangCount: Math.max(
          pulse.topicBloodLangCount,
          dataset.pulse.topicBloodLangCount,
        ),
        coreStars: Math.max(pulse.coreStars, dataset.pulse.coreStars),
        coreForks: Math.max(pulse.coreForks, dataset.pulse.coreForks),
        coreLatestRelease:
          dataset.pulse.coreLatestRelease || pulse.coreLatestRelease,
      },
    };
  }, [dataset, pulse]);
  if (!loaded || !fullDataset) {
    return <div className="min-h-[60vh] bg-black" aria-busy="true" />;
  }
  return <PulsePage dataset={fullDataset} />;
}
