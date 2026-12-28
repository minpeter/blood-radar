import type { ComponentProps } from "react";
import type { BloodProjectItem } from "../data/types";
import { formatNumber, formatReleaseTag } from "../lib/format";

interface LedgerRowProps extends ComponentProps<"button"> {
  project: BloodProjectItem;
  active: boolean;
  /** Off inside the Official & Core group, where every row would carry it. */
  showCore?: boolean;
}

/** Column heads for the fixed numeral columns in `LedgerRow` (desktop only). */
export function LedgerHead() {
  return (
    <div
      aria-hidden="true"
      className="ledger-cols hidden border-b border-rule pb-2 text-xs text-ink-3 lg:grid"
    >
      <span>Project</span>
      <span>Builder</span>
      <span className="text-right">LOC</span>
      <span className="text-right">Stars</span>
    </div>
  );
}

export function LedgerRow({
  project,
  active,
  showCore = true,
  ...button
}: LedgerRowProps) {
  const { live } = project;
  const handle = project.builders[0]?.handle ?? "anomalyco";
  const release = formatReleaseTag(project.latestRelease);
  const loc = formatNumber(project.bloodLoc);
  const flag = live?.isNewlyDiscovered
    ? "New repo"
    : live?.hasNewRelease
      ? "New release"
      : null;

  return (
    <button
      type="button"
      data-active={active}
      className="ledger-row ledger-cols cursor-pointer items-baseline py-3.5 text-left"
      {...button}
    >
      <span className="min-w-0 lg:contents">
        <span className="flex min-w-0 flex-wrap items-baseline gap-x-2.5">
          <span className="blood-heading text-[17px] text-ink">
            {project.name}
          </span>
          {release && (
            <span className="font-mono-tech text-xs text-ink-3">{release}</span>
          )}
          {showCore && project.official && (
            <span className="text-xs font-medium text-blood-lit">Core</span>
          )}
          {flag && (
            <span className="text-xs font-medium text-ink-2">{flag}</span>
          )}
          {!flag && live?.recentlyPushed && (
            <span
              title="Pushed recently"
              className="h-1.5 w-1.5 self-center rounded-full bg-blood"
            >
              <span className="sr-only">Pushed recently</span>
            </span>
          )}
        </span>
        <span className="mt-0.5 line-clamp-2 min-w-0 text-[13px] leading-[1.45] text-ink-2 lg:col-span-2 lg:col-start-1 lg:row-start-2 lg:line-clamp-1">
          {project.tagline}
        </span>
        <span className="mt-1.5 flex flex-wrap gap-x-3 text-xs text-ink-3 tabular-nums lg:hidden">
          <span className="font-mono-tech">@{handle}</span>
          {project.bloodLoc ? <span>{loc} LOC</span> : null}
          {project.targets.length > 0 && (
            <span>{project.targets.slice(0, 2).join(", ")}</span>
          )}
        </span>
      </span>

      <span className="font-mono-tech hidden truncate text-xs text-ink-3 lg:col-start-2 lg:row-start-1 lg:block">
        @{handle}
      </span>
      <span className="hidden text-right text-[13px] text-ink-2 tabular-nums lg:col-start-3 lg:row-start-1 lg:block">
        {loc}
      </span>
      <span className="text-right text-[13px] tabular-nums lg:col-start-4 lg:row-span-2 lg:row-start-1">
        <span className="font-medium text-ink">
          {formatNumber(project.stars)}
          <span className="star ml-0.5 lg:hidden">★</span>
        </span>
        {live && live.starDelta > 0 && (
          <span className="block text-xs text-blood-lit">
            +{formatNumber(live.starDelta)}
          </span>
        )}
      </span>
    </button>
  );
}
