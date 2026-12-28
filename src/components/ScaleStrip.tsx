import { useMemo } from "react";
import { formatNumber } from "../lib/format";

interface ScaleStripProps {
  label: string;
  /** Every indexed project's value; each one is drawn as a tick. */
  values: number[];
  value: number | null | undefined;
  delta?: number;
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact" });

/**
 * One project against the whole index on a log scale: a tick per repository,
 * with the active one marked. The marker glides as the selection moves.
 */
export function ScaleStrip({ label, values, value, delta }: ScaleStripProps) {
  const scale = useMemo(() => {
    const positive = values.filter((v) => v > 0);
    const lo = Math.floor(Math.log10(Math.min(...positive)));
    const hi = Math.log10(Math.max(...positive));
    const at = (v: number) => ((Math.log10(v) - lo) / (hi - lo)) * 100;
    const decades: number[] = [];
    for (let d = lo; d <= hi; d++) decades.push(10 ** d);
    return {
      at,
      decades,
      positive,
      path: positive.map((v) => `M${at(v).toFixed(2)} 0V10`).join(""),
    };
  }, [values]);

  const known = Boolean(value && value > 0);
  const rank = known
    ? scale.positive.filter((v) => v > (value as number)).length + 1
    : null;

  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <span className="label text-ink-2">{label}</span>
        <span className="text-xs text-ink-3 tabular-nums">
          {rank ? `${rank} of ${scale.positive.length}` : "Not measured"}
        </span>
      </div>
      <div className="mt-1 flex items-baseline gap-2 text-[28px] leading-none font-semibold tracking-[-0.03em] text-ink tabular-nums">
        {known ? formatNumber(value) : "—"}
        {delta ? (
          <span className="text-[13px] font-medium tracking-normal text-blood-lit">
            +{formatNumber(delta)}
          </span>
        ) : null}
      </div>
      <div
        className="relative mt-3 h-6 overflow-x-clip"
        style={{ containerType: "inline-size" }}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 100 10"
          preserveAspectRatio="none"
          className="absolute inset-x-0 bottom-0 h-4 w-full overflow-visible"
        >
          <path
            d={scale.path}
            stroke="#fff"
            strokeOpacity="0.42"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {known && (
          <span
            className="scale-mark absolute bottom-0 left-0 h-6 w-[3px] bg-blood-lit"
            style={{
              transform: `translateX(clamp(0px, ${scale.at(value as number).toFixed(2)}cqw - 1.5px, 100cqw - 3px))`,
            }}
          />
        )}
      </div>
      <div
        aria-hidden="true"
        className="relative mt-1.5 h-4 text-[11px] text-ink-3 tabular-nums"
      >
        {scale.decades.map((d, i) => (
          <span
            key={d}
            className={`absolute ${i === 0 ? "" : "-translate-x-1/2"}`}
            style={{ left: `${scale.at(d)}%` }}
          >
            {compact.format(d)}
          </span>
        ))}
      </div>
    </div>
  );
}
