import { useEffect, useMemo, useRef, useState } from "react";
import { parseAsBoolean, parseAsString, useQueryState } from "nuqs";
import { useNavigate } from "@tanstack/react-router";
import { Search, X } from "lucide-react";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import {
  coreDispatchCountByBuilder,
  hydrateBuildersWithExtra,
  useBuildersExtra,
} from "../data/catalogClient";
import type { BloodDataset, BloodProjectItem } from "../data/types";
import { formatLoc, formatNumber } from "../lib/format";
import { useProductNav } from "../lib/productNavContext";

interface TeamPageProps {
  dataset: BloodDataset;
  dispatchCountMap?: Map<string, number>;
}

export function TeamPage({ dataset, dispatchCountMap }: TeamPageProps) {
  const navigate = useNavigate();
  const { isOverlayOpen, openProduct } = useProductNav();
  const [focusedBuilder, setFocusedBuilder] = useQueryState(
    "builder",
    parseAsString,
  );
  const [searchQuery, setSearchQuery] = useQueryState(
    "q",
    parseAsString.withDefault(""),
  );
  const [multiOnly, setMultiOnly] = useQueryState(
    "multi",
    parseAsBoolean.withDefault(false),
  );

  const searchRef = useRef<HTMLInputElement | null>(null);
  const cardRefs = useRef<Map<string, HTMLElement>>(new Map());
  const [activeHandle, setActiveHandle] = useState<string | null>(
    focusedBuilder || null,
  );

  const projectMap = useMemo(() => {
    const m = new Map<string, BloodProjectItem>();
    for (const p of dataset.projects) m.set(p.slug, p);
    return m;
  }, [dataset.projects]);

  const dispatchCountByBuilder = useMemo(() => {
    if (dispatchCountMap) return dispatchCountMap;
    const m = new Map<string, number>();
    for (const d of dataset.dispatches) {
      const k = d.builderHandle.toLowerCase();
      m.set(k, (m.get(k) || 0) + 1);
    }
    return m;
  }, [dispatchCountMap, dataset.dispatches]);

  const visibleBuilders = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dataset.builders.filter((b) => {
      if (multiOnly && b.projectSlugs.length < 2) return false;
      if (q) {
        const hay = [
          b.name,
          b.handle,
          b.role,
          b.bio,
          b.location || "",
          ...b.projectSlugs,
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [dataset.builders, searchQuery, multiOnly]);

  // Scroll to deep-linked ?builder=<handle>
  useEffect(() => {
    if (!focusedBuilder) return;
    const match = dataset.builders.find(
      (b) => b.handle.toLowerCase() === focusedBuilder.toLowerCase(),
    );
    if (match) {
      setActiveHandle(match.handle);
      requestAnimationFrame(() => {
        cardRefs.current.get(match.handle.toLowerCase())?.scrollIntoView({
          block: "center",
          behavior: "smooth",
        });
      });
    }
  }, [focusedBuilder, dataset.builders]);

  // `/`, `j`/`k`, `Enter` navigation across builder cards
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = document.activeElement?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }
      if (e.key === "Escape" && typing && searchQuery) {
        setSearchQuery("");
        return;
      }
      if (typing || visibleBuilders.length === 0) return;

      if (e.key === "j" || e.key === "ArrowDown") {
        e.preventDefault();
        const idx = visibleBuilders.findIndex(
          (b) => b.handle.toLowerCase() === activeHandle?.toLowerCase(),
        );
        const next = visibleBuilders[(idx + 1) % visibleBuilders.length];
        if (next) {
          setActiveHandle(next.handle);
          cardRefs.current
            .get(next.handle.toLowerCase())
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      } else if (e.key === "k" || e.key === "ArrowUp") {
        e.preventDefault();
        const idx = visibleBuilders.findIndex(
          (b) => b.handle.toLowerCase() === activeHandle?.toLowerCase(),
        );
        const prev =
          visibleBuilders[idx <= 0 ? visibleBuilders.length - 1 : idx - 1];
        if (prev) {
          setActiveHandle(prev.handle);
          cardRefs.current
            .get(prev.handle.toLowerCase())
            ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
        }
      } else if (e.key === "Enter" && activeHandle) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === "A" || activeTag === "BUTTON") return;
        e.preventDefault();
        navigate({ to: "/", search: { builder: activeHandle } });
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    visibleBuilders,
    activeHandle,
    isOverlayOpen,
    navigate,
    searchQuery,
    setSearchQuery,
  ]);

  const hasFilters = Boolean(searchQuery.trim() || multiOnly || focusedBuilder);
  const resetFilters = () => {
    setSearchQuery("");
    setMultiOnly(false);
    setFocusedBuilder(null);
    setActiveHandle(null);
  };

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 sm:px-8">
      <section className="border-b border-white/[0.12] pt-12 pb-8">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="blood-eyebrow mb-2 text-[#ff5a70]">
              Ecosystem Directory
            </div>
            <h1 className="blood-display text-4xl sm:text-6xl text-white">
              The builders.
            </h1>
          </div>
          <div className="max-w-sm space-y-2 text-[13px] leading-relaxed text-white/66 md:text-right">
            <p>
              {dataset.builders.length} core contributors, independent authors,
              and orgs shipping in Blood. Select any name to filter the index.
            </p>
            {focusedBuilder && (
              <button
                type="button"
                onClick={() => {
                  setFocusedBuilder(null);
                  setActiveHandle(null);
                }}
                className="cursor-pointer font-mono-tech text-[11px] text-[#ff5a70] underline decoration-[#dc1f3a]/50 underline-offset-4 hover:text-white"
              >
                Clear highlight (@{focusedBuilder})
              </button>
            )}
          </div>
        </div>

        {/* Quiet filter bar */}
        <div className="mt-7 flex flex-wrap items-center justify-between gap-4">
          <div className="relative flex-1 min-w-[200px] max-w-md border-b border-white/[0.18] focus-within:border-[#dc1f3a] transition-colors">
            <Search className="pointer-events-none absolute top-1/2 left-0 h-3.5 w-3.5 -translate-y-1/2 text-white/58" />
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search builders by name, @handle, or project..."
              className="w-full bg-transparent py-1.5 pr-7 pl-6 text-[13px] text-white placeholder:text-white/58 focus-visible:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear builder search"
                className="absolute top-1/2 right-0 -translate-y-1/2 cursor-pointer p-1 text-white/62 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 sm:gap-5 text-[12px] text-white/66">
            <button
              type="button"
              onClick={() => setMultiOnly((v) => !v)}
              className={`min-h-[36px] sm:min-h-0 cursor-pointer py-1.5 sm:py-0.5 transition-colors ${
                multiOnly
                  ? "font-medium text-[#ff5a70]"
                  : "text-white/66 hover:text-white"
              }`}
            >
              Multi-project builders
            </button>
            {hasFilters && (
              <button
                type="button"
                onClick={resetFilters}
                className="min-h-[36px] sm:min-h-0 cursor-pointer py-1.5 sm:py-0.5 text-white/66 underline decoration-white/25 underline-offset-4 hover:text-white"
              >
                Reset
              </button>
            )}
            <span className="font-mono-tech text-[11px] text-white/55">
              {visibleBuilders.length} shown
            </span>
          </div>
        </div>
      </section>

      {/* Unboxed 3-column monograph portrait directory */}
      {visibleBuilders.length === 0 ? (
        <div className="py-24 text-center">
          <p className="text-base text-white/75">
            No Blood builders match that filter.
          </p>
          <p className="mt-1 text-xs text-white/62">
            Try clearing the search query or multi-project filter.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="mt-4 cursor-pointer border-b border-[#dc1f3a] pb-0.5 text-sm text-white/85 hover:text-white"
          >
            Clear filters
          </button>
        </div>
      ) : (
      <section className="grid grid-cols-1 gap-x-10 gap-y-12 py-12 md:grid-cols-2 lg:grid-cols-3">
        {visibleBuilders.map((b, idx) => {
          const isHighlighted =
            activeHandle !== null &&
            activeHandle.toLowerCase() === b.handle.toLowerCase();
          const isAnomaly = b.handle.toLowerCase() === "anomalyco";
          const builderDispatchCount =
            dispatchCountByBuilder.get(b.handle.toLowerCase()) || 0;
          return (
            <article
              key={b.handle}
              ref={(el) => {
                const k = b.handle.toLowerCase();
                if (el) cardRefs.current.set(k, el);
                else cardRefs.current.delete(k);
              }}
              className={`group flex flex-col justify-between border-t pt-6 transition-colors ${
                isHighlighted
                  ? "border-[#dc1f3a] bg-[#dc1f3a]/[0.06] px-4 pb-4 -mx-4"
                  : isAnomaly
                    ? "border-[#dc1f3a]/55"
                    : "border-white/[0.1]"
              }`}
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-center gap-4 min-w-0">
                    <BuilderAvatar
                      src={b.avatar}
                      name={b.name}
                      handle={b.handle}
                      rounded="none"
                      loading={idx < 9 ? "eager" : "lazy"}
                      decoding={idx < 9 ? "sync" : "async"}
                      className="portrait-mono h-14 w-14 text-base"
                    />
                    <div className="min-w-0">
                      <h2 className="blood-heading truncate text-xl text-white">
                        {b.name}
                      </h2>
                      <a
                        href={b.githubUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-mono-tech text-xs text-white/66 transition-colors hover:text-[#ff5a70]"
                      >
                        @{b.handle}
                      </a>
                    </div>
                  </div>

                  <div className="shrink-0 text-right font-mono-tech text-[11px] text-white/62">
                    <div>{formatNumber(b.totalStars)}★</div>
                    {b.totalLoc > 0 && (
                      <div className="text-[10px] text-white/46">
                        {formatLoc(b.totalLoc)}
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-xs text-white/66">{b.role}</p>
                {b.bio &&
                  b.bio.trim().toLowerCase() !== b.role.trim().toLowerCase() && (
                    <p className="line-clamp-3 text-sm leading-relaxed text-white/68">
                      {b.bio}
                    </p>
                  )}

                {b.projectSlugs.length > 0 && (
                  <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 pt-1 text-xs">
                    {b.projectSlugs.slice(0, 8).map((slug) => {
                      const proj = projectMap.get(slug);
                      return (
                        <button
                          key={slug}
                          type="button"
                          onClick={() => openProduct(slug)}
                          className="cursor-pointer border-b border-white/[0.16] pb-0.5 text-white/78 transition-colors hover:border-[#dc1f3a] hover:text-white"
                        >
                          {proj?.name || slug}
                        </button>
                      );
                    })}
                    {b.projectSlugs.length > 8 && (
                      <button
                        type="button"
                        onClick={() =>
                          navigate({
                            to: "/",
                            search: { builder: b.handle },
                          })
                        }
                        className="cursor-pointer font-mono-tech text-[11px] text-white/62 transition-colors hover:text-white"
                      >
                        +{b.projectSlugs.length - 8} more
                      </button>
                    )}
                  </div>
                )}
              </div>

              <div className="mt-6 flex items-center justify-between border-t border-white/[0.06] pt-3.5 text-xs text-white/62">
                <div className="flex items-center gap-4">
                  <a
                    href={b.githubUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="transition-colors hover:text-white"
                  >
                    GitHub
                  </a>
                  {b.xUrl && (
                    <a
                      href={b.xUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="transition-colors hover:text-white"
                    >
                      X
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        to: "/graph",
                        search: { node: `b:${b.handle.toLowerCase()}` },
                      })
                    }
                    className="cursor-pointer transition-colors hover:text-white"
                  >
                    Graph
                  </button>
                  {builderDispatchCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        navigate({
                          to: "/feed",
                          search: { builder: b.handle },
                        })
                      }
                      className="cursor-pointer transition-colors hover:text-white"
                    >
                      Releases ({builderDispatchCount})
                    </button>
                  )}
                </div>

                {b.projectSlugs.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        to: "/",
                        search: { builder: b.handle },
                      })
                    }
                    className="cursor-pointer text-white/75 transition-colors hover:text-[#ff5a70]"
                  >
                    Filter index ({b.projectSlugs.length})
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </section>
      )}
    </div>
  );
}

export function TeamRoute() {
  const { dataset } = useBloodDatasetContext();
  const { extra, loaded } = useBuildersExtra();
  const fullDataset = useMemo(
    () => ({
      ...dataset,
      builders: hydrateBuildersWithExtra(dataset.builders, extra),
    }),
    [dataset, extra],
  );
  if (!loaded && !extra) {
    return <div className="min-h-[60vh] bg-black" aria-busy="true" />;
  }
  return (
    <TeamPage
      dataset={fullDataset}
      dispatchCountMap={coreDispatchCountByBuilder}
    />
  );
}
