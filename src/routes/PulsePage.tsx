import { useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowUpRight, ExternalLink } from "lucide-react";
import { Masthead } from "../components/Masthead";
import { PulseTimeline } from "../components/PulseTimeline";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import { usePulseDetail } from "../data/catalogClient";
import type { BloodDataset } from "../data/types";
import { CATEGORIES, formatLoc, formatNumber } from "../lib/format";
import { useProductNav } from "../lib/productNavContext";

interface PulsePageProps {
  dataset: BloodDataset;
}

// Largest subsystem first; the tail shares the quietest tone.
const AREA_FILL = ["#dc1f3a", "#f8f6f5", "#99979a", "#5f5d61"];
const areaFill = (i: number) => AREA_FILL[i] ?? "#3d3b3f";

export function PulsePage({ dataset }: PulsePageProps) {
  const navigate = useNavigate();
  const { openProduct } = useProductNav();
  const { pulse, stats } = dataset;

  const totalCoreLines = useMemo(
    () => Math.max(1, pulse.coreAreas.reduce((sum, a) => sum + a.lines, 0)),
    [pulse.coreAreas],
  );

  const categoryBreakdown = useMemo(() => {
    const counts = new Map(CATEGORIES.map((c) => [c, { count: 0, stars: 0 }]));
    for (const p of dataset.projects) {
      const cur = counts.get(p.category);
      if (!cur) continue;
      cur.count += 1;
      cur.stars += p.stars;
    }
    return Array.from(counts, ([name, v]) => ({ name, ...v })).sort(
      (a, b) => b.count - a.count,
    );
  }, [dataset.projects]);
  const maxCatCount = Math.max(1, ...categoryBreakdown.map((c) => c.count));
  const maxRepoLoc = Math.max(1, ...pulse.topLocRepos.map((r) => r.loc));

  // Extend the star history with the live count so the curve, caption and KPI always agree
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

  const grossTotal = pulse.bloodWatchGrossLoc || pulse.awesomeGrossLoc;
  const pureUniqueTotal = pulse.bloodWatchPureUniqueLoc || 0;
  const sharedTotal = pulse.bloodWatchSharedLoc || 0;
  const hasPuritySplit = grossTotal > 0 && pureUniqueTotal > 0 && sharedTotal > 0;
  const uniqueSharePct = hasPuritySplit
    ? (pureUniqueTotal / grossTotal) * 100
    : 0;
  const sharedSharePct = hasPuritySplit
    ? (sharedTotal / grossTotal) * 100
    : 0;
  const coreOtherSharePct = Math.max(0, 100 - uniqueSharePct - sharedSharePct);

  const figures = [
    {
      label: "Gross Blood code",
      value: `${(pulse.awesomeGrossLoc / 1_000_000).toFixed(2)}M`,
      note: `${(pulse.bloodWatchUniqueLoc / 1_000_000).toFixed(2)}M\u00a0dedup · ${pureUniqueTotal > 0 ? `${(pureUniqueTotal / 1_000_000).toFixed(2)}M\u00a0unique` : `${formatNumber(pulse.bloodWatchUniqueFiles)}\u00a0files`}`,
      lead: true,
    },
    {
      label: "anomalyco/blood",
      value: `${formatNumber(pulse.coreStars)}`,
      star: true,
      note: `${pulse.coreLatestRelease}, ${formatNumber(pulse.coreForks)}\u00a0forks, ${formatNumber(pulse.bloodWatchOwners)}\u00a0owners`,
    },
    {
      label: "Public Blood repos",
      value: formatNumber(pulse.totalTrackedRepos),
      note: (
        <>
          {formatNumber(pulse.bloodWatchRepos)} scanned,{" "}
          {formatNumber(pulse.topicBloodLangCount)} tagged{" "}
          <span className="whitespace-nowrap">#blood-lang</span>
        </>
      ),
    },
    {
      label: "Curated index",
      value: String(stats.indexedProjects),
      note: `${stats.officialProjects}\u00a0official, ${stats.communityProjects}\u00a0community, ${stats.buildersCount}\u00a0builders`,
    },
  ];

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 pb-20 sm:px-8">
      <Masthead
        title="Pulse."
        lead="Ecosystem telemetry"
        meta={`Snapshot ${pulse.awesomeSnapshotDate}`}
      >
        Macro growth velocity of the Blood language ecosystem, synthesized from
        Blood Watch, ExtraBinoss Awesome-Blood, and GitHub.
      </Masthead>

      <section className="grid grid-cols-2 gap-x-5 gap-y-8 md:grid-cols-3 md:gap-x-8 lg:grid-cols-[1.5fr_1.1fr_1fr_1fr] lg:gap-x-12">
        {figures.map((f) => (
          <div
            key={f.label}
            className={`border-t-2 pt-3 ${f.lead ? "border-blood max-lg:col-span-full" : "border-ink"} ${f.label === "Curated index" ? "max-md:col-span-2" : ""}`}
          >
            <h2 className="label text-ink-2">{f.label}</h2>
            <p
              className={`blood-display mt-3 -ml-[0.04em] tabular-nums ${
                f.lead
                  ? "text-[clamp(4rem,19vw,6rem)] text-blood lg:text-[clamp(4rem,6.6vw,6rem)]"
                  : "text-[clamp(2.75rem,12vw,4rem)] text-ink lg:text-[clamp(3rem,4.4vw,4rem)]"
              }`}
            >
              {/* Strut at the lead size, so all four figures share one baseline */}
              <span
                aria-hidden="true"
                className="hidden text-[clamp(4rem,6.6vw,6rem)] lg:inline"
              >
                {"\u200b"}
              </span>
              {f.value}
              {f.star && <span className="star ml-1 !text-[0.45em]">★</span>}
            </p>
            <p className="mt-3 text-[13px] leading-[1.45] text-balance text-ink-3">
              {f.note}
            </p>
          </div>
        ))}
      </section>

      {hasPuritySplit && (
        <section className="mt-14 border-t border-rule pt-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <h2 className="blood-heading text-[22px] text-ink">
                Ecosystem code purity (unique vs. vendored)
              </h2>
              <p className="mt-1 text-[13px] text-ink-3">
                Deduplication audit across {formatNumber(pulse.bloodWatchRepos)} live Blood Watch repositories — separating original code from vendored compiler copies.
              </p>
            </div>
            <span className="font-mono-tech text-xs text-ink-2 tabular-nums">
              {uniqueSharePct.toFixed(1)}% unique · {sharedSharePct.toFixed(1)}% shared/vendored
            </span>
          </div>
          <div aria-hidden="true" className="mt-4 flex h-4 gap-[2px]">
            <div
              className="bg-blood"
              style={{ flexGrow: uniqueSharePct }}
              title="Unique original Blood lines"
            />
            <div
              className="bg-[#5f5d61]"
              style={{ flexGrow: sharedSharePct }}
              title="Shared / vendored Blood lines"
            />
            {coreOtherSharePct > 0.5 && (
              <div
                className="bg-white/25"
                style={{ flexGrow: coreOtherSharePct }}
                title={`Generated / vendor: ${((grossTotal - pureUniqueTotal - sharedTotal) / 1_000_000).toFixed(2)}M LOC (${coreOtherSharePct.toFixed(1)}%)`}
              />
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5 text-[13px] text-ink-2 tabular-nums">
            <div className="flex flex-wrap gap-x-6 gap-y-1.5">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-blood" />
                Unique original: {(pureUniqueTotal / 1_000_000).toFixed(2)}M LOC
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 bg-[#5f5d61]" />
                Shared / vendored: {(sharedTotal / 1_000_000).toFixed(2)}M LOC
              </span>
              {coreOtherSharePct > 0.5 && (
                <span className="inline-flex items-center gap-2">
                  <span className="h-2.5 w-2.5 bg-white/25" />
                  Generated / vendor:{" "}
                  {(
                    Math.max(0, grossTotal - pureUniqueTotal - sharedTotal) /
                    1_000_000
                  ).toFixed(2)}
                  M LOC
                </span>
              )}
            </div>
            <span className="text-ink-3">
              Blood Watch dedup corpus:{" "}
              {(pulse.bloodWatchUniqueLoc / 1_000_000).toFixed(2)}M LOC
            </span>
          </div>
        </section>
      )}

      {effectiveStarHistory.length > 1 && pulse.repoCreation.length > 0 && (
        <section className="mt-16 border-t border-rule pt-6 lg:mt-20">
          <PulseTimeline
            repoCreation={pulse.repoCreation}
            starHistory={effectiveStarHistory}
            totalTrackedRepos={pulse.totalTrackedRepos}
          />
        </section>
      )}

      <div className="mt-16 grid grid-cols-1 gap-x-12 gap-y-16 lg:mt-24 lg:grid-cols-2">
        <section className="border-t border-rule pt-6">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="blood-heading text-[26px] text-ink">
              Core repository by subsystem
            </h2>
            <span className="shrink-0 text-[13px] text-ink-2 tabular-nums">
              {formatLoc(totalCoreLines)}
            </span>
          </div>
          <p className="mt-1 text-[13px] text-ink-3">anomalyco/blood anatomy</p>

          <div aria-hidden="true" className="mt-5 flex h-[60px] gap-[2px]">
            {pulse.coreAreas.map((area, i) => (
              <div
                key={area.name}
                style={{
                  background: areaFill(i),
                  flexGrow: area.lines / totalCoreLines,
                }}
              />
            ))}
          </div>

          <table className="mt-3 w-full text-left text-[13px] tabular-nums">
            <thead className="sr-only">
              <tr>
                <th>Subsystem</th>
                <th>Files</th>
                <th>Lines</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {pulse.coreAreas.map((area, i) => (
                <tr key={area.name} className="h-10 border-b border-rule-2">
                  <td>
                    <span
                      aria-hidden="true"
                      className="mr-3 inline-block h-2.5 w-2.5"
                      style={{ background: areaFill(i) }}
                    />
                    <span className="font-mono-tech text-ink">
                      {area.name}/
                    </span>
                  </td>
                  <td className="text-right text-ink-3">
                    {formatNumber(area.files)} files
                  </td>
                  <td className="text-right text-ink-2">
                    {formatNumber(area.lines)}
                    <span className="max-sm:hidden"> lines</span>
                  </td>
                  <td className="w-16 text-right font-medium text-ink">
                    {((area.lines / totalCoreLines) * 100).toFixed(1)}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="border-t border-rule pt-6">
          <h2 className="blood-heading text-[26px] text-ink">
            Projects by category
          </h2>
          <p className="mt-1 text-[13px] text-ink-3">
            Curated index composition. Select any bar to filter.
          </p>

          <div className="mt-5">
            {categoryBreakdown.map((c) => (
              <button
                key={c.name}
                type="button"
                onClick={() => navigate({ to: "/", search: { cat: c.name } })}
                className="group grid h-11 w-full cursor-pointer grid-cols-[7.75rem_minmax(0,1fr)_1.75rem_3.75rem] items-center gap-x-3 border-b border-rule-2 text-left text-[13px] tabular-nums sm:grid-cols-[9.5rem_minmax(0,1fr)_2rem_4.5rem]"
              >
                <span className="truncate text-ink">{c.name}</span>
                <span aria-hidden="true" className="h-5">
                  <span
                    className={`block h-full transition-colors group-hover:bg-blood-lit ${
                      c.name === "Official & Core" ? "bg-blood" : "bg-ink-2"
                    }`}
                    style={{ width: `${(c.count / maxCatCount) * 100}%` }}
                  />
                </span>
                <span className="text-right font-medium text-ink">
                  {c.count}
                  <span className="sr-only"> repos</span>
                </span>
                <span className="text-right text-ink-3">
                  {formatNumber(c.stars)}
                  <span className="star ml-0.5">★</span>
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <section className="mt-16 border-t border-rule pt-6 lg:mt-24">
        <h2 className="blood-heading text-[26px] text-ink">
          Largest original Blood codebases (purity-filtered)
        </h2>
        <p className="mt-1 text-[13px] text-ink-3">
          Ranked by unique original .blood lines; unmodified &gt;50%-shared compiler clones are excluded.
        </p>

        <table className="mt-5 w-full table-fixed border-collapse text-left text-[13px] tabular-nums">
          <thead>
            <tr className="border-b border-rule text-ink-3 [&>th]:pb-2 [&>th]:font-medium">
              <th className="w-9">#</th>
              <th className="lg:w-[22rem]">Repository</th>
              <th className="hidden lg:table-cell" aria-hidden="true" />
              <th className="w-28 text-right">Unique LOC</th>
              <th className="hidden w-28 text-right sm:table-cell">
                .blood files
              </th>
              <th className="hidden w-28 text-right sm:table-cell">
                <span className="sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {pulse.topLocRepos.map((repo, idx) => {
              const open = repo.slug ? () => openProduct(repo.slug!) : null;
              const nameClass =
                "flex min-h-11 w-full cursor-pointer items-center text-left text-[15px] transition-colors hover:text-blood-lit";
              const name = <span className="truncate normal-nums">{repo.fullName}</span>;
              return (
                <tr
                  key={repo.fullName}
                  className="border-b border-rule-2 transition-colors hover:bg-white/[0.04]"
                >
                  <td className="text-ink-3">{idx + 1}</td>
                  <td className="pr-4">
                    {open ? (
                      <button
                        type="button"
                        onClick={open}
                        className={`${nameClass} font-semibold text-ink`}
                      >
                        {name}
                      </button>
                    ) : (
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`${nameClass} text-ink-2`}
                      >
                        {name}
                      </a>
                    )}
                  </td>
                  <td className="hidden lg:table-cell" aria-hidden="true">
                    <span
                      className={`block h-3 ${open ? "bg-blood" : "bg-[#5f5d61]"}`}
                      style={{ width: `${(repo.loc / maxRepoLoc) * 100}%` }}
                    />
                  </td>
                  <td className="text-right font-medium text-ink">
                    {repo.loc.toLocaleString()}
                  </td>
                  <td className="hidden text-right text-ink-3 sm:table-cell">
                    {repo.files.toLocaleString()}
                  </td>
                  <td className="hidden text-right sm:table-cell">
                    {open ? (
                      <button
                        type="button"
                        onClick={open}
                        aria-label={`Open ${repo.fullName} dossier`}
                        className="tap text-ink hover:text-blood-lit"
                      >
                        Dossier
                        <ArrowUpRight className="h-3 w-3" />
                      </button>
                    ) : (
                      <a
                        href={repo.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`View ${repo.fullName} on GitHub`}
                        className="tap text-ink-3 hover:text-ink"
                      >
                        GitHub
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-3 text-[13px] text-ink-3">
          Repositories in the curated index are marked in crimson.
        </p>
      </section>

      <section className="mt-16 border-t border-rule pt-6 lg:mt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <h2 className="blood-heading text-[26px] text-ink">
              Compiler evolution &amp; security hardening
            </h2>
            <p className="mt-1 text-[13px] text-ink-3">
              Verified against anomalyco/blood ({pulse.coreLatestRelease}), GitHub Security Advisories, and native workspace.blood toolchain pins.
            </p>
          </div>
          <a
            href="https://github.com/anomalyco/blood/security/advisories"
            target="_blank"
            rel="noopener noreferrer"
            className="tap text-[13px] text-ink-2 hover:text-blood-lit"
          >
            GitHub Advisories
            <ExternalLink className="h-3 w-3" />
          </a>
        </div>

        <div className="mt-6 grid grid-cols-1 gap-x-12 gap-y-8 lg:grid-cols-2">
          <dl className="text-[13px] tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-6 [&>div]:border-t [&>div]:border-rule [&>div]:py-3 [&>div:last-child]:border-b [&_dd]:text-right [&_dt]:shrink-0 [&_dt]:text-ink-3">
            <div>
              <dt>Compiler &amp; stdlib scale</dt>
              <dd className="text-ink">2,385 compiler files (1,253 tests) · 674 std/ files</dd>
            </div>
            <div>
              <dt>Verified codegen backends</dt>
              <dd className="font-mono-tech text-xs text-ink-2">LLVM · wasm32 · ARM64 / x86-64 (ELF64, Mach-O64, Win64)</dd>
            </div>
            <div>
              <dt>GitHub Linguist status</dt>
              <dd>
                <a
                  href="https://github.com/github-linguist/linguist/pull/8427"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-mono-tech text-xs text-blood-lit underline decoration-blood/50 underline-offset-4 hover:text-ink"
                >
                  linguist#8427 open
                </a>
                <span className="ml-2 text-ink-3">(repos show as C)</span>
              </dd>
            </div>
            <div>
              <dt>Manifest format</dt>
              <dd className="font-mono-tech text-xs text-ink-2">workspace.blood &amp; package.blood (0% TOML)</dd>
            </div>
          </dl>

          <dl className="text-[13px] tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:gap-6 [&>div]:border-t [&>div]:border-rule [&>div]:py-3 [&>div:last-child]:border-b [&_dd]:text-right [&_dt]:shrink-0 [&_dt]:text-ink-3">
            <div>
              <dt>v0.0.23 security release</dt>
              <dd className="font-medium text-blood-lit">7 official GHSAs fixed (3 High · 4 Moderate)</dd>
            </div>
            <div>
              <dt>High-severity advisories</dt>
              <dd className="font-mono-tech text-xs text-ink-2">GHSA-hx98 · GHSA-jg86 · GHSA-6hgx</dd>
            </div>
            <div>
              <dt>Pinned pre-v0.0.23 repos</dt>
              <dd className="text-ink">34.0% of toolchain-pinned repos (audit target)</dd>
            </div>
            <div>
              <dt>FFI boundary posture</dt>
              <dd className="text-ink-2">39.7% pure Zero-FFI · 8.6% dep-FFI · 51.7% direct FFI</dd>
            </div>
          </dl>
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
