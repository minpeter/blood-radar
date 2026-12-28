import { useEffect, useMemo, useRef, useState } from "react";
import type { BloodDataset } from "../data/types";
import { formatNumber } from "../lib/format";

type Pulse = BloodDataset["pulse"];

interface PulseTimelineProps {
  repoCreation: Pulse["repoCreation"];
  starHistory: Pulse["starHistory"];
  totalTrackedRepos: number;
}

const DAY = 86_400_000;
/** Checkpoints land every ~100–400 stars; a bigger jump means nothing was sampled between. */
const UNSAMPLED_JUMP = 1000;

const dayStart = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const monthDay = (t: number) =>
  new Date(t).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });

/** Largest step from 1/2/5×10ⁿ that yields at least three gridlines. */
function niceTicks(max: number): number[] {
  const mag = 10 ** Math.floor(Math.log10(max));
  const step = [5, 2, 1, 0.5].map((m) => m * mag).find((s) => max / s >= 3)!;
  const out: number[] = [];
  for (let v = step; v <= max; v += step) out.push(v);
  return out;
}

/**
 * Compiler stars and new repositories on one shared time axis, so the two
 * surges can be read against each other. One cursor scrubs both.
 */
export function PulseTimeline({
  repoCreation,
  starHistory,
  totalTrackedRepos,
}: PulseTimelineProps) {
  const plotRef = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(1200);
  const [cursor, setCursor] = useState<number | null>(null);

  useEffect(() => {
    const el = plotRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry.contentRect.width);
      if (w > 0) setWidth(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const small = width < 560;
  const starH = small ? 210 : 340;
  const repoH = small ? 120 : 170;

  const chart = useMemo(() => {
    const t0 = dayStart(repoCreation[0]?.date ?? starHistory[0].at);
    const lastAt = Date.parse(starHistory[starHistory.length - 1].at);
    const t1 = Math.max(lastAt, dayStart(starHistory[0].at) + DAY);
    const x = (t: number) => ((t - t0) / (t1 - t0)) * width;

    const maxStars = Math.max(...starHistory.map((p) => p.stars));
    const y = (v: number) => starH - (v / (maxStars * 1.08)) * starH;
    const points = starHistory.map((p) => ({
      t: Date.parse(p.at),
      x: x(Date.parse(p.at)),
      y: y(p.stars),
      stars: p.stars,
    }));

    let sampled = "";
    let unsampled = "";
    let areaSampled = "";
    points.forEach((p, i) => {
      const prev = points[i - 1];
      const seg = `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
      if (!prev) {
        sampled = `M${seg}`;
        areaSampled = `M${p.x.toFixed(1)} ${starH}L${seg}`;
      } else if (p.stars - prev.stars > UNSAMPLED_JUMP) {
        unsampled += `M${prev.x.toFixed(1)} ${prev.y.toFixed(1)}L${seg}`;
        areaSampled += `L${prev.x.toFixed(1)} ${starH}M${p.x.toFixed(1)} ${starH}L${seg}`;
        sampled += `M${seg}`;
      } else {
        sampled += `L${seg}`;
        areaSampled += `L${seg}`;
      }
    });
    areaSampled += `L${points[points.length - 1].x.toFixed(1)} ${starH}Z`;

    const maxRepos = Math.max(1, ...repoCreation.map((d) => d.created));
    const slot = (DAY / (t1 - t0)) * width;
    const bars = repoCreation.map((d) => {
      const h = Math.max(1.5, (d.created / maxRepos) * (repoH - 24));
      const left = x(dayStart(d.date));
      return { ...d, t: dayStart(d.date), x: left, y: repoH - h, h };
    });

    const days: number[] = [];
    for (let t = t0; t <= t1; t += DAY) days.push(t);

    return {
      t0,
      t1,
      x,
      y,
      points,
      sampled,
      unsampled,
      area: areaSampled,
      bars,
      slot,
      days,
      maxRepos,
      ticks: niceTicks(maxStars),
    };
  }, [repoCreation, starHistory, width, starH, repoH]);

  const last = chart.points[chart.points.length - 1];
  const point =
    cursor === null
      ? last
      : chart.points.reduce((best, p) =>
          Math.abs(p.t - cursor) < Math.abs(best.t - cursor) ? p : best,
        );
  const bar =
    cursor === null
      ? chart.bars[chart.bars.length - 1]
      : chart.bars.find((b) => cursor >= b.t && cursor < b.t + DAY);
  const cursorX = cursor === null ? null : chart.x(cursor);
  const dayIndex =
    cursor === null
      ? chart.days.length - 1
      : Math.min(
          chart.days.length - 1,
          Math.max(0, Math.floor((cursor - chart.t0) / DAY)),
        );

  const onPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const f = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    setCursor(chart.t0 + f * (chart.t1 - chart.t0));
  };
  const stepTo = (idx: number) => {
    const i = Math.min(chart.days.length - 1, Math.max(0, idx));
    setCursor(Math.min(chart.t1, chart.days[i] + DAY / 2));
  };

  const elapsed = Math.max(1, Math.round((last.t - chart.points[0].t) / DAY));
  const partial = repoCreation.find((d) => d.partial);
  const tickEvery = chart.slot < 30 ? 4 : chart.slot < 52 ? 2 : 1;

  return (
    <div>
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-2">
        <div>
          <h2 className="blood-heading text-[26px] text-ink">
            anomalyco/blood star curve
          </h2>
          <p className="mt-1 text-[13px] text-ink-3">
            Core compiler traction. {chart.points[0].stars.toLocaleString()}{" "}
            star on {monthDay(chart.points[0].t)} to{" "}
            {last.stars.toLocaleString()} in {elapsed} days, from{" "}
            {starHistory.length} checkpoints.
          </p>
        </div>
        <p className="flex items-baseline gap-3 tabular-nums">
          <span className="text-[13px] text-ink-3">{monthDay(point.t)}</span>
          <span className="text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink">
            {point.stars.toLocaleString()}
            <span className="star ml-1">★</span>
          </span>
        </p>
      </div>

      <div
        ref={plotRef}
        role="slider"
        tabIndex={0}
        aria-label="Scrub stars and new repositories by day"
        aria-valuemin={0}
        aria-valuemax={chart.days.length - 1}
        aria-valuenow={dayIndex}
        aria-valuetext={`${monthDay(chart.days[dayIndex])}: ${point.stars.toLocaleString()} stars${
          bar ? `, ${bar.created} new repositories` : ", no repository census"
        }`}
        onPointerDown={onPointer}
        onPointerMove={onPointer}
        onPointerLeave={(e) => {
          if (e.pointerType === "mouse") setCursor(null);
        }}
        onBlur={() => setCursor(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp") {
            e.preventDefault();
            stepTo(dayIndex + 1);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault();
            stepTo(dayIndex - 1);
          } else if (e.key === "Home") {
            e.preventDefault();
            stepTo(0);
          } else if (e.key === "End") {
            e.preventDefault();
            stepTo(chart.days.length - 1);
          } else if (e.key === "Escape") {
            setCursor(null);
          }
        }}
        className="mt-6 w-full cursor-crosshair touch-pan-y select-none"
      >
        <svg
          viewBox={`0 0 ${width} ${starH}`}
          className="block w-full overflow-visible"
          height={starH}
          aria-hidden="true"
        >
          {chart.ticks.map((v) => (
            <g key={v}>
              <line
                x1={0}
                x2={width}
                y1={chart.y(v)}
                y2={chart.y(v)}
                stroke="var(--color-rule)"
              />
              <text
                x={0}
                y={chart.y(v) - 7}
                fill="var(--color-ink-3)"
                fontSize="12"
              >
                {formatNumber(v).replace(".0", "")}
              </text>
            </g>
          ))}
          <line
            x1={0}
            x2={width}
            y1={starH - 0.5}
            y2={starH - 0.5}
            stroke="var(--color-ink-3)"
          />
          <path d={chart.area} fill="var(--color-blood)" fillOpacity="0.2" />
          <path
            d={chart.sampled}
            fill="none"
            stroke="var(--color-blood)"
            strokeWidth="3"
            strokeLinejoin="round"
          />
          <path
            d={chart.unsampled}
            fill="none"
            stroke="var(--color-blood)"
            strokeWidth="2"
            strokeDasharray="3 6"
          />
          {cursorX !== null && (
            <line
              x1={cursorX}
              x2={cursorX}
              y1={0}
              y2={starH}
              stroke="var(--color-ink)"
            />
          )}
          <circle
            cx={point.x}
            cy={point.y}
            r="5"
            fill="var(--color-ink)"
            stroke="#000"
            strokeWidth="2"
          />
        </svg>

        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-1 pt-9 pb-3">
          <div>
            <h2 className="blood-heading text-[26px] text-ink">
              New public Blood repos per day
            </h2>
            <p className="mt-1 text-[13px] text-ink-3">
              Blood Watch daily velocity, on the same time axis.
            </p>
          </div>
          <p className="flex items-baseline gap-3 tabular-nums">
            {bar ? (
              <>
                <span className="text-[13px] text-ink-3">
                  {monthDay(bar.t)}, {bar.cumulative.toLocaleString()}{" "}
                  cumulative
                </span>
                <span className="text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink">
                  +{bar.created.toLocaleString()}
                  {bar.partial ? "*" : ""}
                </span>
              </>
            ) : (
              <span className="text-[13px] leading-[28px] text-ink-3">
                No census after {monthDay(chart.bars[chart.bars.length - 1].t)}
              </span>
            )}
          </p>
        </div>

        <svg
          viewBox={`0 0 ${width} ${repoH + 26}`}
          className="block w-full overflow-visible"
          height={repoH + 26}
          aria-hidden="true"
        >
          <defs>
            <pattern
              id="partial-day"
              width="6"
              height="6"
              patternUnits="userSpaceOnUse"
              patternTransform="rotate(45)"
            >
              <rect width="6" height="6" fill="var(--color-blood)" fillOpacity="0.3" />
              <rect width="2.5" height="6" fill="var(--color-blood)" />
            </pattern>
          </defs>
          {chart.bars.map((b, i) => {
            const on = cursor !== null && bar?.date === b.date;
            // On narrow screens a figure wider than its bar would run into a
            // taller neighbour; the readout above carries that value instead.
            const crowded =
              chart.slot < 30 &&
              b.created > 99 &&
              (chart.bars[i - 1]?.y ?? repoH) < b.y;
            return (
              <g key={b.date}>
                <rect
                  x={b.x + 1}
                  y={b.y}
                  width={Math.max(2, chart.slot - 2)}
                  height={b.h}
                  fill={
                    on
                      ? "var(--color-ink)"
                      : b.partial
                        ? "url(#partial-day)"
                        : "var(--color-blood)"
                  }
                />
                {!crowded && (
                  <text
                    x={b.x + chart.slot / 2}
                    y={b.y - 7}
                    textAnchor="middle"
                    fill={
                      on || b.created === chart.maxRepos
                        ? "var(--color-ink)"
                        : "var(--color-ink-2)"
                    }
                    fontSize={small ? 11 : 13}
                    fontWeight={b.created === chart.maxRepos ? 600 : 400}
                  >
                    {b.created}
                    {b.partial ? "*" : ""}
                  </text>
                )}
              </g>
            );
          })}
          <line
            x1={0}
            x2={width}
            y1={repoH - 0.5}
            y2={repoH - 0.5}
            stroke="var(--color-ink-3)"
          />
          {cursorX !== null && (
            <line
              x1={cursorX}
              x2={cursorX}
              y1={0}
              y2={repoH}
              stroke="var(--color-ink)"
              strokeOpacity="0.5"
            />
          )}
          {chart.days.map((t, i) => {
            const labelX = chart.x(t) + chart.slot / 2;
            if (i % tickEvery !== 0 || labelX + 18 > width) return null;
            return (
              <text
                key={t}
                x={labelX < 24 ? 0 : labelX}
                y={repoH + 20}
                textAnchor={labelX < 24 ? "start" : "middle"}
                fill={
                  cursor !== null && dayIndex === i
                    ? "var(--color-ink)"
                    : "var(--color-ink-3)"
                }
                fontSize="12"
              >
                {i === 0 || tickEvery > 1
                  ? monthDay(t)
                  : new Date(t).getUTCDate()}
              </text>
            );
          })}
        </svg>
      </div>

      <p className="mt-4 max-w-[78ch] text-[13px] leading-[1.5] text-ink-3">
        {chart.unsampled &&
          "Dashed line: no star checkpoints were taken in that interval. "}
        {partial &&
          `*${monthDay(dayStart(partial.date))} is a partial Blood Watch day, taken before the census grew to ${formatNumber(totalTrackedRepos)}+ repos.`}
      </p>
    </div>
  );
}
