import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryStates } from "nuqs";
import { ExternalLink } from "lucide-react";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { Masthead } from "../components/Masthead";
import { MinimalSelect } from "../components/MinimalSelect";
import { SearchField } from "../components/SearchField";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import { useDispatches } from "../data/catalogClient";
import type { BloodDataset, DispatchItem } from "../data/types";
import { useProductNav } from "../lib/productNavContext";
import { DISPATCH_KIND_OPTIONS, feedParsers } from "../lib/urlState";

interface FeedPageProps {
  dataset: BloodDataset;
}

const KIND_LABELS: Record<(typeof DISPATCH_KIND_OPTIONS)[number], string> = {
  all: "All",
  release: "Releases",
  launch: "Launches",
  milestone: "Milestones",
  ecosystem: "Ecosystem",
};

const KIND_SINGULAR: Record<string, string> = {
  release: "Release",
  launch: "Launch",
  milestone: "Milestone",
  ecosystem: "Ecosystem",
};

/** The entry heading already states project and tag, so drop them from the summary. */
function entryBody(d: DispatchItem): string {
  const prefix = `${d.projectName} shipped ${d.tag} — `;
  return d.tag && d.summary.startsWith(prefix)
    ? d.summary.slice(prefix.length)
    : d.summary;
}

function dateParts(iso: string) {
  const d = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return { day: iso, rest: "" };
  const fmt = (o: Intl.DateTimeFormatOptions) =>
    d.toLocaleDateString("en-US", { ...o, timeZone: "UTC" });
  return {
    day: fmt({ day: "numeric" }),
    rest: `${fmt({ month: "long" })} ${fmt({ year: "numeric" })}`,
  };
}

export function FeedPage({ dataset }: FeedPageProps) {
  const [filters, setFilters] = useQueryStates(feedParsers);
  const { isOverlayOpen, openProduct } = useProductNav();
  const searchRef = useRef<HTMLInputElement | null>(null);
  const entryRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [activeId, setActiveId] = useState<string | null>(null);

  const activeBuilders = useMemo(() => {
    const counts = new Map<string, number>();
    for (const d of dataset.dispatches) {
      counts.set(d.builderHandle, (counts.get(d.builderHandle) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [dataset.dispatches]);

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return dataset.dispatches.filter((d) => {
      if (
        filters.builder !== "all" &&
        d.builderHandle.toLowerCase() !== filters.builder.toLowerCase()
      ) {
        return false;
      }
      if (filters.kind !== "all" && d.kind !== filters.kind) return false;
      if (q) {
        const hay =
          `${d.projectName} ${d.summary} ${d.builderHandle} ${d.builderName} ${d.date} ${d.tag || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset.dispatches, filters]);

  const groupedByDate = useMemo(() => {
    const groups = new Map<string, typeof filtered>();
    for (const item of filtered) {
      const list = groups.get(item.date) || [];
      list.push(item);
      groups.set(item.date, list);
    }
    return Array.from(groups.entries()).sort((a, b) =>
      b[0].localeCompare(a[0]),
    );
  }, [filtered]);

  const flatDispatches = useMemo(
    () => groupedByDate.flatMap(([, entries]) => entries),
    [groupedByDate],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      const typing =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        (document.activeElement as HTMLElement | null)?.isContentEditable;

      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === "Escape" && typing && filters.q) {
        setFilters({ q: "" });
        return;
      }
      if (typing || flatDispatches.length === 0) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        const idx = flatDispatches.findIndex((d) => d.id === activeId);
        const next = flatDispatches[(idx + 1) % flatDispatches.length];
        if (next) {
          setActiveId(next.id);
          entryRefs.current.get(next.id)?.scrollIntoView({
            block: "nearest",
            behavior: "smooth",
          });
        }
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        const idx = flatDispatches.findIndex((d) => d.id === activeId);
        const prev =
          flatDispatches[idx <= 0 ? flatDispatches.length - 1 : idx - 1];
        if (prev) {
          setActiveId(prev.id);
          entryRefs.current.get(prev.id)?.scrollIntoView({
            block: "nearest",
            behavior: "smooth",
          });
        }
      } else if (e.key === "Enter" && activeId) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "A" || activeTag === "BUTTON") return;
        const target = flatDispatches.find((d) => d.id === activeId);
        if (target) {
          e.preventDefault();
          if (target.projectSlug) openProduct(target.projectSlug);
          else window.open(target.url, "_blank", "noopener,noreferrer");
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flatDispatches, activeId, isOverlayOpen, openProduct, filters.q, setFilters]);

  const hasFilters =
    Boolean(filters.q) || filters.builder !== "all" || filters.kind !== "all";
  const resetFilters = () =>
    setFilters({ q: "", builder: "all", kind: "all" });

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 sm:px-8">
      <Masthead title="Releases." lead="Chronological changelog">
        {dataset.dispatches.length} tagged compiler releases, community
        launches, and ecosystem milestones across Blood.
      </Masthead>

      <section className="grid items-center gap-x-12 border-y border-rule pt-2 pb-1 lg:py-0 lg:grid-cols-[minmax(0,1.32fr)_minmax(min-content,1fr)]">
        <SearchField
          value={filters.q}
          onChange={(q) => setFilters({ q })}
          placeholder="Filter releases, tags, or builders..."
          clearLabel="Clear filter"
          inputRef={searchRef}
        />

        <div className="flex flex-wrap items-center gap-x-5 pt-1 lg:flex-nowrap lg:pt-0">
          <MinimalSelect
            ariaLabel="Filter releases by account"
            value={filters.builder}
            onChange={(val) => setFilters({ builder: val })}
            menuWidthClass="w-56"
            options={[
              {
                value: "all",
                label: "All builders",
                meta: String(activeBuilders.length),
              },
              ...activeBuilders.map(([handle, count]) => {
                const prof = dataset.builders.find(
                  (b) => b.handle.toLowerCase() === handle.toLowerCase(),
                );
                return {
                  value: handle,
                  label: prof?.name || `@${handle}`,
                  meta: String(count),
                  avatar: prof?.avatar,
                };
              }),
            ]}
          />

          {DISPATCH_KIND_OPTIONS.map((k) => (
            <button
              key={k}
              type="button"
              aria-pressed={filters.kind === k}
              onClick={() => setFilters({ kind: k })}
              className="ctl"
            >
              {KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </section>

      {hasFilters && (
        <div className="flex items-center gap-4 pt-3 text-[13px] text-ink-2">
          <span className="tabular-nums">
            {filtered.length} of {dataset.dispatches.length} dispatches
          </span>
          <button
            type="button"
            onClick={resetFilters}
            className="ctl underline decoration-ink-3 underline-offset-4"
          >
            Reset
          </button>
        </div>
      )}

      {groupedByDate.length === 0 ? (
        <div className="py-24">
          <p className="blood-heading text-[24px] text-ink">
            No dispatches match that filter.
          </p>
          <p className="mt-2 text-[15px] text-ink-2">
            Try clearing the search query, builder, or kind filter.
          </p>
          <button type="button" onClick={resetFilters} className="btn mt-6">
            Reset filters
          </button>
        </div>
      ) : (
        <div className="pb-20">
          {groupedByDate.map(([date, entries]) => {
            const { day, rest } = dateParts(date);
            return (
              <section
                key={date}
                className="grid grid-cols-1 gap-x-12 border-b border-rule pt-8 pb-3 lg:grid-cols-[13rem_minmax(0,1fr)]"
              >
                <header className="mb-3 flex items-baseline gap-3 lg:sticky lg:top-20 lg:block lg:self-start">
                  <time
                    dateTime={date}
                    className="flex items-baseline gap-3 lg:block"
                  >
                    <span className="blood-display -ml-[0.03em] block text-[48px] text-ink tabular-nums lg:text-[88px]">
                      {day}
                    </span>
                    <span className="text-[15px] font-medium text-ink lg:mt-3 lg:block">
                      {rest}
                    </span>
                  </time>
                  <span className="text-[13px] text-ink-3 tabular-nums lg:mt-0.5 lg:block">
                    {entries.length}{" "}
                    {entries.length === 1 ? "dispatch" : "dispatches"}
                  </span>
                </header>

                <div className="[&>article:last-child]:after:hidden">
                  {entries.map((d, entryIdx) => (
                    <article
                      key={d.id}
                      ref={(el) => {
                        if (el) entryRefs.current.set(d.id, el);
                        else entryRefs.current.delete(d.id);
                      }}
                      data-active={activeId === d.id}
                      onClick={() => setActiveId(d.id)}
                      className="ledger-row grid gap-x-8 py-4 sm:grid-cols-[minmax(0,1fr)_auto]"
                    >
                      <div className="min-w-0">
                        <h2 className="flex flex-wrap items-baseline gap-x-2.5">
                          {d.projectSlug ? (
                            <button
                              type="button"
                              onClick={() => openProduct(d.projectSlug!)}
                              className="blood-heading -my-[11px] cursor-pointer py-[11px] text-left text-[20px] text-ink transition-colors hover:text-blood-lit"
                            >
                              {d.projectName}
                            </button>
                          ) : (
                            <span className="blood-heading text-[20px] text-ink">
                              {d.projectName}
                            </span>
                          )}
                          {d.tag && (
                            <span
                              className={`font-mono-tech text-[13px] ${
                                d.kind === "release" &&
                                d.builderHandle.toLowerCase() === "anomalyco"
                                  ? "text-blood-lit"
                                  : "text-ink-2"
                              }`}
                            >
                              {d.tag}
                            </span>
                          )}
                        </h2>
                        <p className="mt-1 max-w-[72ch] text-[15px] leading-[1.5] text-pretty text-ink-2">
                          {entryBody(d)}
                        </p>
                        <p className="mt-2.5 flex flex-wrap items-center gap-x-2 text-[13px] text-ink-3">
                          <BuilderAvatar
                            src={d.builderAvatar}
                            name={d.builderName}
                            handle={d.builderHandle}
                            loading={entryIdx < 8 ? "eager" : "lazy"}
                            decoding={entryIdx < 8 ? "sync" : "async"}
                            className="portrait-mono h-5 w-5"
                            alt=""
                          />
                          <span className="text-ink-2">{d.builderName}</span>
                          <span className="font-mono-tech text-xs">
                            @{d.builderHandle}
                          </span>
                          {d.kind !== "release" && (
                            <span className="font-medium text-ink">
                              {KIND_SINGULAR[d.kind] ?? d.kind}
                            </span>
                          )}
                        </p>
                      </div>

                      <div className="flex items-start gap-5 text-[13px] text-ink-3 sm:-mt-2.5 sm:pointer-fine:mt-1">
                        {d.projectSlug && (
                          <button
                            type="button"
                            onClick={() => openProduct(d.projectSlug!)}
                            className="tap hover:text-ink"
                          >
                            Open dossier
                          </button>
                        )}
                        <a
                          href={d.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`View ${d.projectName} on GitHub`}
                          className="tap hover:text-ink"
                        >
                          GitHub
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function FeedRoute() {
  const { dataset } = useBloodDatasetContext();
  const { dispatches, loaded } = useDispatches();
  const fullDataset = useMemo(
    () => ({ ...dataset, dispatches }),
    [dataset, dispatches],
  );
  if (!loaded && dispatches.length === 0) {
    return <div className="min-h-[60vh] bg-black" aria-busy="true" />;
  }
  return <FeedPage dataset={fullDataset} />;
}
