import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryStates } from "nuqs";
import { ExternalLink, Search, X } from "lucide-react";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { MinimalSelect } from "../components/MinimalSelect";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import { useDispatches } from "../data/catalogClient";
import type { BloodDataset } from "../data/types";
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

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 sm:px-8">
      <section className="border-b border-white/[0.12] pt-12 pb-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="blood-eyebrow mb-2 text-[#ff5a70]">
              Chronological Changelog
            </div>
            <h1 className="blood-display text-4xl sm:text-6xl text-white">
              Releases.
            </h1>
          </div>
          <p className="max-w-sm text-[13px] leading-relaxed text-white/66 md:text-right">
            {dataset.dispatches.length} tagged compiler releases, community
            launches, and ecosystem milestones across Blood.
          </p>
        </div>

        {/* Quiet filter bar */}
        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <div className="relative flex-1 min-w-[220px] max-w-md border-b border-white/[0.18] focus-within:border-[#dc1f3a] transition-colors">
            <Search className="pointer-events-none absolute top-1/2 left-0 h-3.5 w-3.5 -translate-y-1/2 text-white/58" />
            <input
              ref={searchRef}
              type="text"
              value={filters.q}
              onChange={(e) => setFilters({ q: e.target.value })}
              placeholder="Filter releases, tags, or builders..."
              className="w-full bg-transparent py-2 pr-7 pl-6 text-[13px] text-white placeholder:text-white/58 focus-visible:outline-none"
            />
            {filters.q && (
              <button
                type="button"
                onClick={() => setFilters({ q: "" })}
                aria-label="Clear filter"
                className="absolute top-1/2 right-0 -translate-y-1/2 cursor-pointer p-1 text-white/62 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-5 text-[12px] text-white/66">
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

            <div className="no-scrollbar flex max-w-full items-center gap-4 overflow-x-auto whitespace-nowrap">
              {DISPATCH_KIND_OPTIONS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setFilters({ kind: k })}
                  className={`min-h-[36px] sm:min-h-0 shrink-0 cursor-pointer py-1.5 sm:py-0.5 transition-colors ${
                    filters.kind === k
                      ? "font-medium text-white"
                      : "text-white/62 hover:text-white/80"
                  }`}
                >
                  {KIND_LABELS[k]}
                </button>
              ))}
            </div>

            {(filters.q ||
              filters.builder !== "all" ||
              filters.kind !== "all") && (
              <button
                type="button"
                onClick={() =>
                  setFilters({ q: "", builder: "all", kind: "all" })
                }
                className="cursor-pointer text-white/66 underline decoration-white/25 underline-offset-4 hover:text-white"
              >
                Reset
              </button>
            )}

            <span className="font-mono-tech text-[11px] text-white/58">
              {filtered.length}
            </span>
          </div>
        </div>
      </section>

      {groupedByDate.length === 0 ? (
        <div className="py-24 text-center">
          <p className="text-base text-white/75">
            No dispatches match that filter.
          </p>
          <p className="mt-1 text-xs text-white/62">
            Try clearing the search query, builder, or kind filter.
          </p>
          <button
            type="button"
            onClick={() => setFilters({ q: "", builder: "all", kind: "all" })}
            className="mt-4 cursor-pointer border-b border-[#dc1f3a] pb-0.5 text-sm text-white/85 hover:text-white"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.1] pb-16">
          {groupedByDate.map(([date, entries]) => (
            <section
              key={date}
              className="grid grid-cols-1 gap-6 py-8 lg:grid-cols-[180px_1fr]"
            >
              <div className="lg:sticky lg:top-20 lg:self-start">
                <div className="font-mono-tech text-xs text-white/78">
                  {date}
                </div>
                <div className="mt-1 font-mono-tech text-[11px] text-white/54">
                  {entries.length}{" "}
                  {entries.length === 1 ? "dispatch" : "dispatches"}
                </div>
              </div>

              <div className="divide-y divide-white/[0.07]">
                {entries.map((d, entryIdx) => {
                  const isActive = activeId === d.id;
                  const isCompilerRelease =
                    d.kind === "release" &&
                    d.builderHandle.toLowerCase() === "anomalyco";
                  return (
                    <article
                      key={d.id}
                      ref={(el) => {
                        if (el) entryRefs.current.set(d.id, el);
                        else entryRefs.current.delete(d.id);
                      }}
                      data-active={isActive ? "true" : "false"}
                      onClick={() => setActiveId(d.id)}
                      className="ledger-row py-5 pr-3 pl-3.5 first:pt-3"
                    >
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2.5 text-xs">
                          <BuilderAvatar
                            src={d.builderAvatar}
                            name={d.builderName}
                            handle={d.builderHandle}
                            loading={entryIdx < 8 ? "eager" : "lazy"}
                            decoding={entryIdx < 8 ? "sync" : "async"}
                            className="portrait-mono h-5 w-5 ring-1 ring-white/20"
                          />
                          <span className="font-medium text-white/90">
                            {d.builderName}
                          </span>
                          <span className="font-mono-tech text-[11px] text-white/58">
                            @{d.builderHandle}
                          </span>
                          {d.projectSlug ? (
                            <button
                              type="button"
                              onClick={() => openProduct(d.projectSlug!)}
                              className="cursor-pointer border-b border-white/25 text-white/82 transition-colors hover:border-[#dc1f3a] hover:text-white"
                            >
                              {d.projectName}
                            </button>
                          ) : (
                            <span className="text-white/70">
                              {d.projectName}
                            </span>
                          )}
                          {d.tag && (
                            <span
                              className={`font-mono-tech border px-1.5 py-0.5 text-[10px] ${
                                isCompilerRelease
                                  ? "border-[#dc1f3a]/55 bg-[#dc1f3a]/12 text-[#ff5a70]"
                                  : "border-white/[0.16] text-white/75"
                              }`}
                            >
                              {d.tag}
                            </span>
                          )}
                          <span className="font-mono-tech text-[10px] uppercase tracking-[0.08em] text-white/46">
                            {d.kind}
                          </span>
                        </div>

                        <p className="text-sm leading-relaxed text-white/70">
                          {d.summary}
                        </p>

                        <div className="flex items-center gap-5 pt-1 text-xs text-white/58">
                          <a
                            href={d.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 transition-colors hover:text-white"
                          >
                            View on GitHub
                            <ExternalLink className="h-3 w-3" />
                          </a>
                          {d.projectSlug && (
                            <button
                              type="button"
                              onClick={() => openProduct(d.projectSlug!)}
                              className="cursor-pointer transition-colors hover:text-[#ff5a70]"
                            >
                              Open dossier
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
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
