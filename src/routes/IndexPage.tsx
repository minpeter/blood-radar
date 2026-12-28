import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryStates } from "nuqs";
import { ArrowUpRight, ExternalLink, Search, X } from "lucide-react";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { InlineCodeText } from "../components/InlineCodeText";
import { MinimalSelect } from "../components/MinimalSelect";
import { SmoothImage } from "../components/SmoothImage";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import type {
  BloodDataset,
  BloodProjectItem,
  BuilderProfile,
} from "../data/types";
import {
  CATEGORIES,
  formatLoc,
  formatNumber,
  formatReleaseTag,
  formatShortDate,
  formatStatusLabel,
} from "../lib/format";
import { useProductNav } from "../lib/productNavContext";
import {
  isProjectLive,
  matchesFreeTextWords,
  matchesStatusFacet,
  matchesTargetFacet,
} from "../lib/projectFilters";
import { catalogParsers } from "../lib/urlState";

const loadProjectTable = () =>
  import("../components/ProjectTable").then((m) => ({
    default: m.ProjectTable,
  }));

const ProjectTable = lazy(loadProjectTable);

const prefetchedAssetUrls = new Set<string>();
function prefetchImageOnce(src: string) {
  if (!src || prefetchedAssetUrls.has(src)) return;
  prefetchedAssetUrls.add(src);
  const img = new Image();
  img.decoding = "async";
  img.src = src;
}

interface IndexPageProps {
  dataset: BloodDataset;
  builderMap: Map<string, BuilderProfile>;
  isLiveSynced?: boolean;
  syncedAgo?: string | null;
  liveChangeCount?: number;
}

const TARGET_FILTERS = [
  "Native",
  "macOS",
  "Linux",
  "WASM",
  "Web",
  "GPU",
  "MCP",
  "TUI",
  "Windows",
  "iOS",
  "Android",
] as const;

const LEDGER_GROUPS: Array<{
  id: string;
  label: string;
  note: string;
  match: (p: BloodProjectItem) => boolean;
}> = [
  {
    id: "official-core",
    label: "Official & Core",
    note: "Compiler, standard library, GPU runtime, emulators & telemetry from @anomalyco.",
    match: (p) => Boolean(p.official),
  },
  {
    id: "breakout-community",
    label: "Breakout & Featured Community",
    note: "Standout bundlers, databases, inference engines, TUIs & native apps built in Blood.",
    match: (p) =>
      !p.official && (Boolean(p.featured) || p.status === "breakout"),
  },
  {
    id: "ai-inference",
    label: "AI, Agents & Inference",
    note: "LLM runtimes, MCP servers, coding agents & model tooling.",
    match: (p) => p.category === "AI & Inference",
  },
  {
    id: "native-mobile",
    label: "Native, Mobile & Desktop",
    note: "Zero-Electron desktop apps, mobile toolchains & GUI frameworks.",
    match: (p) => p.category === "Native & Mobile",
  },
  {
    id: "systems-db",
    label: "Systems, Databases & Infra",
    note: "Storage engines, kernels, networking, cryptography & distributed systems.",
    match: (p) => p.category === "Systems & DB",
  },
  {
    id: "cli-web-games-devtools",
    label: "CLI, Web, Games & DevTools",
    note: "Terminal tools, WebAssembly compilers, engines, shaders & community lists.",
    match: (p) =>
      p.category === "CLI & Shell" ||
      p.category === "Web & WASM" ||
      p.category === "Creative & Games" ||
      p.category === "DevTools & Awesome",
  },
];

function TableLoadingSkeleton() {
  return (
    <div className="space-y-3 py-4" aria-label="Loading table">
      <div className="h-7 w-full border-b border-white/[0.12] skeleton-dark opacity-45" />
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-6 border-b border-white/[0.06] py-4"
        >
          <div className="space-y-2 flex-1 max-w-md">
            <div className="h-4 w-36 skeleton-dark" />
            <div className="h-3 w-72 skeleton-dark opacity-70" />
          </div>
          <div className="hidden sm:block h-3.5 w-20 skeleton-dark opacity-60" />
          <div className="hidden md:block h-3.5 w-24 skeleton-dark opacity-60" />
          <div className="h-3.5 w-14 skeleton-dark opacity-70" />
        </div>
      ))}
    </div>
  );
}

export function IndexPage({
  dataset,
  builderMap,
  isLiveSynced,
  syncedAgo,
  liveChangeCount = 0,
}: IndexPageProps) {
  const navigate = useNavigate();
  const [filters, setFilters] = useQueryStates(catalogParsers);
  const { isOverlayOpen, openProduct, preloadProduct } = useProductNav();
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const rowRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const suppressScrollSyncUntil = useRef<number>(0);

  const [activeSlug, setActiveSlug] = useState<string>("blood");

  const activeBuilders = useMemo(
    () =>
      [...dataset.builders]
        .filter((b) => b.projectSlugs.length > 0)
        .sort(
          (a, b) =>
            b.projectSlugs.length - a.projectSlugs.length ||
            b.totalStars - a.totalStars,
        ),
    [dataset.builders],
  );

  const knownBuilderHandles = useMemo(
    () => new Set(activeBuilders.map((b) => b.handle.toLowerCase())),
    [activeBuilders],
  );

  const filteredProjects = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const builderFilter = filters.builder.trim().toLowerCase();
    const exactBuilderMatch =
      builderFilter !== "all" && knownBuilderHandles.has(builderFilter);

    const list = dataset.projects.filter((p) => {
      if (filters.cat !== "all" && p.category !== filters.cat) return false;
      if (filters.officialOnly && !p.official) return false;
      if (
        filters.status !== "all" &&
        !matchesStatusFacet(p.status, filters.status)
      ) {
        return false;
      }
      if (
        filters.target !== "all" &&
        !matchesTargetFacet(p.targets, filters.target)
      ) {
        return false;
      }
      if (filters.liveOnly && !isProjectLive(p)) return false;
      if (filters.demoOnly && !p.homepage) return false;
      if (builderFilter !== "all") {
        const matched = p.builders.some((b) =>
          exactBuilderMatch
            ? b.handle.toLowerCase() === builderFilter
            : b.handle.toLowerCase().includes(builderFilter) ||
              b.name.toLowerCase().includes(builderFilter),
        );
        if (!matched) return false;
      }
      if (q) {
        const hay = [
          p.name,
          p.fullName,
          p.slug,
          p.tagline,
          p.description,
          p.category,
          ...p.targets,
          ...p.topics,
          ...p.builders.map((b) => `${b.handle} ${b.name}`),
        ]
          .join(" ")
          .toLowerCase();
        if (!matchesFreeTextWords(hay, q)) return false;
      }
      return true;
    });

    const sorted = [...list];
    if (filters.sort === "stars") {
      sorted.sort((a, b) => b.stars - a.stars);
    } else if (filters.sort === "loc") {
      sorted.sort((a, b) => (b.bloodLoc ?? -1) - (a.bloodLoc ?? -1));
    } else if (filters.sort === "recent") {
      sorted.sort((a, b) => b.pushedAt.localeCompare(a.pushedAt));
    } else if (filters.sort === "name") {
      sorted.sort((a, b) => a.name.localeCompare(b.name));
    }
    return sorted;
  }, [dataset.projects, filters, knownBuilderHandles]);

  const hasActiveFilters =
    filters.q !== "" ||
    filters.cat !== "all" ||
    filters.builder !== "all" ||
    filters.target !== "all" ||
    filters.status !== "all" ||
    filters.officialOnly ||
    filters.liveOnly ||
    filters.demoOnly ||
    filters.sort !== "featured";

  const activeProject = useMemo(() => {
    const found = filteredProjects.find((p) => p.slug === activeSlug);
    return found || filteredProjects[0] || dataset.projects[0];
  }, [filteredProjects, activeSlug, dataset.projects]);

  const groupedSections = useMemo(() => {
    if (hasActiveFilters) {
      return [
        {
          id: "filtered",
          label: "Matching Blood projects",
          note: `${filteredProjects.length} of ${dataset.projects.length} indexed repositories`,
          items: filteredProjects,
        },
      ];
    }

    const assigned = new Set<string>();
    const sections = LEDGER_GROUPS.map((g) => {
      const items = filteredProjects.filter((p) => {
        if (assigned.has(p.slug)) return false;
        if (g.match(p)) {
          assigned.add(p.slug);
          return true;
        }
        return false;
      });
      return { id: g.id, label: g.label, note: g.note, items };
    }).filter((g) => g.items.length > 0);

    const remaining = filteredProjects.filter((p) => !assigned.has(p.slug));
    if (remaining.length > 0) {
      sections.push({
        id: "more",
        label: "Community ecosystem",
        note: "Additional Blood repositories across the community.",
        items: remaining,
      });
    }
    return sections;
  }, [filteredProjects, hasActiveFilters, dataset.projects.length]);

  const flatOrder = useMemo(
    () => groupedSections.flatMap((s) => s.items),
    [groupedSections],
  );

  const activeIndex = useMemo(
    () => flatOrder.findIndex((p) => p.slug === activeProject?.slug),
    [flatOrder, activeProject],
  );

  const setRowRef = useCallback(
    (slug: string, el: HTMLButtonElement | null) => {
      if (el) rowRefs.current.set(slug, el);
      else rowRefs.current.delete(slug);
    },
    [],
  );

  // Quietly prefetch neighbor OG plates & builder avatars (desktop grid only, deduplicated & deferred past first paint)
  useEffect(() => {
    if (activeIndex < 0 || filters.view !== "grid") return;
    if (typeof window === "undefined" || window.innerWidth < 768) return;

    const run = () => {
      const offsets = [-1, 1, 2];
      for (const offset of offsets) {
        const neighbor = flatOrder[activeIndex + offset];
        if (!neighbor) continue;
        prefetchImageOnce(`/og/product/${encodeURIComponent(neighbor.slug)}.png`);
        for (const b of neighbor.builders.slice(0, 2)) {
          const prof = builderMap.get(b.handle.toLowerCase());
          if (prof?.avatar) prefetchImageOnce(prof.avatar);
        }
      }
    };

    const timer = window.setTimeout(run, 350);
    return () => window.clearTimeout(timer);
  }, [activeIndex, flatOrder, builderMap, filters.view]);

  // Smart scroll-sync on Tablet/Desktop
  useEffect(() => {
    if (filters.view !== "grid" || flatOrder.length === 0) return;
    let rafId = 0;

    const syncOnScroll = () => {
      rafId = 0;
      if (window.innerWidth < 768) return;
      if (Date.now() < suppressScrollSyncUntil.current) return;

      const currentEl = activeProject
        ? rowRefs.current.get(activeProductSlug(activeProject))
        : undefined;
      if (currentEl) {
        const rect = currentEl.getBoundingClientRect();
        if (rect.top >= 68 && rect.bottom <= window.innerHeight - 40) {
          return;
        }
      }

      const anchorY = 190;
      let bestSlug: string | null = null;
      let bestDist = Infinity;

      for (const item of flatOrder) {
        const el = rowRefs.current.get(item.slug);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.bottom < 72 || rect.top > window.innerHeight - 40) continue;
        const dist = Math.abs(rect.top + rect.height * 0.4 - anchorY);
        if (dist < bestDist) {
          bestDist = dist;
          bestSlug = item.slug;
        }
      }

      if (bestSlug && bestSlug !== activeProject?.slug) {
        setActiveSlug(bestSlug);
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = requestAnimationFrame(syncOnScroll);
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [filters.view, flatOrder, activeProject]);

  // Keyboard shortcuts: `/`, `j`/`k`/`ArrowDown`/`ArrowUp`, `Enter`
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      const tag = document.activeElement?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
      if (e.key === "/" && !typing) {
        e.preventDefault();
        searchInputRef.current?.focus();
        return;
      }
      if (e.key === "Escape" && typing && filters.q) {
        setFilters({ q: "" });
        return;
      }
      if (typing || flatOrder.length === 0) return;

      if (e.key === "ArrowDown" || e.key === "j") {
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        const idx = flatOrder.findIndex((p) => p.slug === activeProject?.slug);
        const next = flatOrder[(idx + 1) % flatOrder.length];
        if (next) {
          suppressScrollSyncUntil.current = Date.now() + 450;
          setActiveSlug(next.slug);
          rowRefs.current.get(next.slug)?.scrollIntoView({
            block: "nearest",
            behavior: "smooth",
          });
        }
      } else if (e.key === "ArrowUp" || e.key === "k") {
        e.preventDefault();
        if (document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        const idx = flatOrder.findIndex((p) => p.slug === activeProject?.slug);
        const prev = flatOrder[(idx - 1 + flatOrder.length) % flatOrder.length];
        if (prev) {
          suppressScrollSyncUntil.current = Date.now() + 450;
          setActiveSlug(prev.slug);
          rowRefs.current.get(prev.slug)?.scrollIntoView({
            block: "nearest",
            behavior: "smooth",
          });
        }
      } else if (e.key === "Enter" && activeProject) {
        const activeTag = document.activeElement?.tagName;
        if (activeTag !== "A" && activeTag !== "BUTTON") {
          e.preventDefault();
          openProduct(activeProject.slug);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flatOrder, activeProject, filters.q, isOverlayOpen, setFilters, openProduct]);

  const resetAll = () => {
    setFilters({
      q: "",
      cat: "all",
      builder: "all",
      target: "all",
      status: "all",
      officialOnly: false,
      liveOnly: false,
      demoOnly: false,
      sort: "featured",
    });
  };

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 sm:px-8">
      {/* HERO: Official crimson Blood monolith on pure black */}
      <section className="pt-4 pb-4 sm:pt-7 sm:pb-6">
        <div className="flex min-h-[104px] sm:min-h-[148px] items-center justify-center py-2">
          <img
            src="/assets/brand/blood.svg"
            alt="Blood"
            className="w-[min(62vw,340px)] h-auto select-none"
          />
        </div>

        {/* Quiet right-aligned compiler release badge */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 text-[11px] font-mono-tech text-white/58">
          <span>
            {formatNumber(dataset.stats.ecosystemRepos)}+ public repos ·{" "}
            {formatLoc(dataset.stats.ecosystemLoc)} tracked
          </span>
          <a
            href="https://github.com/anomalyco/blood"
            target="_blank"
            rel="noopener noreferrer"
            className="group inline-flex items-center gap-2 text-white/66 transition-colors hover:text-white"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#dc1f3a]" />
            <span>anomalyco/blood</span>
            <span className="text-[#ff5a70]">
              {dataset.pulse.coreLatestRelease}
            </span>
            <span className="text-white/52">
              · {formatNumber(dataset.pulse.coreStars)}★
            </span>
          </a>
        </div>

        {/* Single razor hairline + calm display title */}
        <div className="flex flex-col gap-2.5 border-t border-white/[0.16] pt-4 md:flex-row md:items-end md:justify-between">
          <h1 className="blood-display text-[clamp(2rem,4.6vw,4.1rem)] text-white">
            Everything built in Blood.
          </h1>
          <div className="max-w-sm space-y-1.5 text-[13px] leading-relaxed text-white/66 md:text-right">
            <p>
              {dataset.stats.indexedProjects} curated repos (
              {dataset.stats.officialProjects} official,{" "}
              {dataset.stats.communityProjects} community) and{" "}
              {dataset.stats.buildersCount} builders across the Blood ecosystem.
            </p>
            {isLiveSynced && syncedAgo && (
              <p className="inline-flex items-center gap-1.5 font-mono-tech text-[10px] tracking-[0.06em] text-white/66 md:justify-end">
                <span className="blood-pulse-dot h-1.5 w-1.5 rounded-full" />
                <span>Live synced · {syncedAgo}</span>
                {liveChangeCount > 0 && (
                  <span className="text-[#ff5a70]">
                    · {liveChangeCount} updated
                  </span>
                )}
              </p>
            )}
          </div>
        </div>
      </section>

      {/* QUIET FILTER & SEARCH BAR */}
      <section className="border-y border-white/[0.12] py-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="relative flex-1 min-w-[200px] max-w-md border-b border-white/[0.18] focus-within:border-[#dc1f3a] transition-colors">
            <Search className="pointer-events-none absolute top-1/2 left-0 h-3.5 w-3.5 -translate-y-1/2 text-white/58" />
            <input
              ref={searchInputRef}
              type="text"
              value={filters.q}
              onChange={(e) => setFilters({ q: e.target.value })}
              placeholder="Search repos, builders, targets..."
              className="w-full bg-transparent py-2 sm:py-1.5 pr-8 pl-6 text-[13px] text-white placeholder:text-white/58 focus-visible:outline-none"
            />
            {filters.q ? (
              <button
                type="button"
                onClick={() => setFilters({ q: "" })}
                aria-label="Clear search"
                className="absolute top-1/2 right-0 -translate-y-1/2 cursor-pointer p-1 text-white/62 transition-colors hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <span className="font-mono-tech pointer-events-none hidden sm:inline absolute top-1/2 right-0 -translate-y-1/2 text-[11px] text-white/58">
                /
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 sm:gap-x-5 text-[12px] text-white/66">
            <MinimalSelect
              ariaLabel="Filter by builder"
              value={filters.builder}
              onChange={(val) => setFilters({ builder: val })}
              menuWidthClass="w-60"
              options={[
                {
                  value: "all",
                  label: "All builders",
                  meta: String(activeBuilders.length),
                },
                ...activeBuilders.map((b) => ({
                  value: b.handle,
                  label: b.name,
                  meta: String(b.projectSlugs.length),
                  avatar: b.avatar,
                })),
              ]}
            />

            <MinimalSelect
              ariaLabel="Filter by target"
              value={filters.target}
              onChange={(val) => setFilters({ target: val })}
              menuWidthClass="w-40"
              options={[
                { value: "all", label: "All targets" },
                ...TARGET_FILTERS.map((t) => ({ value: t, label: t })),
              ]}
            />

            <button
              type="button"
              onClick={() =>
                setFilters({ officialOnly: !filters.officialOnly })
              }
              className={`min-h-[36px] sm:min-h-0 cursor-pointer py-1.5 sm:py-1 whitespace-nowrap transition-colors ${
                filters.officialOnly
                  ? "font-medium text-[#ff5a70]"
                  : "text-white/66 hover:text-white"
              }`}
            >
              Official core
            </button>

            <MinimalSelect
              ariaLabel="Sort projects"
              value={filters.sort}
              onChange={(val) =>
                setFilters({
                  sort: val as "featured" | "stars" | "loc" | "recent" | "name",
                })
              }
              menuWidthClass="w-44"
              options={[
                { value: "featured", label: "Curated" },
                { value: "stars", label: "Most starred" },
                { value: "loc", label: "Most Blood LOC" },
                { value: "recent", label: "Recently pushed" },
                { value: "name", label: "A – Z" },
              ]}
            />

            <div className="flex items-center gap-3 sm:border-l sm:border-white/[0.12] sm:pl-4">
              <button
                type="button"
                onClick={() => setFilters({ view: "grid" })}
                className={`min-h-[36px] sm:min-h-0 cursor-pointer py-1.5 sm:py-1 transition-colors ${
                  filters.view === "grid"
                    ? "font-medium text-white"
                    : "text-white/62 hover:text-white"
                }`}
              >
                Ledger
              </button>
              <button
                type="button"
                onClick={() => setFilters({ view: "table" })}
                onPointerEnter={() => void loadProjectTable()}
                onFocus={() => void loadProjectTable()}
                className={`min-h-[36px] sm:min-h-0 cursor-pointer py-1.5 sm:py-1 transition-colors ${
                  filters.view === "table"
                    ? "font-medium text-white"
                    : "text-white/62 hover:text-white"
                }`}
              >
                Table
              </button>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAll}
                className="min-h-[36px] sm:min-h-0 cursor-pointer py-1.5 sm:py-1 text-white/66 underline decoration-white/25 underline-offset-4 transition-colors hover:text-white"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Plain-text category rail */}
        <div className="no-scrollbar -mx-5 flex items-center gap-x-5 overflow-x-auto px-5 text-[12px] whitespace-nowrap sm:mx-0 sm:flex-wrap sm:gap-y-2 sm:overflow-visible sm:px-0">
          <button
            type="button"
            onClick={() => setFilters({ cat: "all" })}
            className={`shrink-0 cursor-pointer py-2 sm:py-0.5 transition-colors ${
              filters.cat === "all"
                ? "font-medium text-white"
                : "text-white/62 hover:text-white/80"
            }`}
          >
            All{" "}
            <span className="font-mono-tech text-[10px] text-white/58">
              {dataset.projects.length}
            </span>
          </button>
          <button
            type="button"
            onClick={() =>
              setFilters({
                status: filters.status === "breakout" ? "all" : "breakout",
              })
            }
            className={`shrink-0 cursor-pointer py-2 sm:py-0.5 transition-colors ${
              filters.status === "breakout"
                ? "font-medium text-[#ff5a70]"
                : "text-white/62 hover:text-white/80"
            }`}
          >
            Breakout
          </button>
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() =>
                setFilters({ cat: filters.cat === cat ? "all" : cat })
              }
              className={`shrink-0 cursor-pointer py-2 sm:py-0.5 transition-colors ${
                filters.cat === cat
                  ? "font-medium text-white"
                  : "text-white/62 hover:text-white/80"
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Removable chips for facet-driven filters (has:demo, is:live, status:*) */}
        {(filters.liveOnly ||
          filters.demoOnly ||
          (filters.status !== "all" && filters.status !== "breakout")) && (
          <div className="flex flex-wrap items-center gap-2 pt-0.5 font-mono-tech text-[11px]">
            {filters.demoOnly && (
              <button
                type="button"
                onClick={() => setFilters({ demoOnly: false })}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-[#dc1f3a]/55 bg-[#dc1f3a]/12 px-2 py-0.5 text-white/90 transition-colors hover:border-[#dc1f3a]"
              >
                <span>has:demo</span>
                <X className="h-3 w-3 text-[#ff5a70]" />
              </button>
            )}
            {filters.liveOnly && (
              <button
                type="button"
                onClick={() => setFilters({ liveOnly: false })}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-[#dc1f3a]/55 bg-[#dc1f3a]/12 px-2 py-0.5 text-white/90 transition-colors hover:border-[#dc1f3a]"
              >
                <span>is:live</span>
                <X className="h-3 w-3 text-[#ff5a70]" />
              </button>
            )}
            {filters.status !== "all" && filters.status !== "breakout" && (
              <button
                type="button"
                onClick={() => setFilters({ status: "all" })}
                className="inline-flex cursor-pointer items-center gap-1.5 border border-white/25 bg-white/[0.04] px-2 py-0.5 text-white/90 transition-colors hover:border-white/50"
              >
                <span>status:{filters.status}</span>
                <X className="h-3 w-3 text-white/66" />
              </button>
            )}
          </div>
        )}
      </section>

      {/* MAIN INDEX */}
      {filteredProjects.length === 0 ? (
        <div className="py-24 text-center">
          <p className="text-base text-white/75">
            No Blood projects match that filter.
          </p>
          <p className="mt-1 text-xs text-white/62">
            Try clearing search, targets, or switching builders.
          </p>
          <button
            type="button"
            onClick={resetAll}
            className="mt-4 cursor-pointer border-b border-[#dc1f3a] pb-0.5 text-sm text-white/85 hover:text-white"
          >
            Clear filters
          </button>
        </div>
      ) : filters.view === "table" ? (
        <div className="py-6">
          <Suspense fallback={<TableLoadingSkeleton />}>
            <ProjectTable
              projects={filteredProjects}
              builderMap={builderMap}
              onSelect={(slug) => openProduct(slug)}
            />
          </Suspense>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-8 py-7 md:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] md:gap-8 lg:grid-cols-[minmax(0,1.32fr)_minmax(0,1fr)] lg:gap-12">
          {/* LEFT: Unboxed Typographic Ledger */}
          <div className="space-y-12">
            {groupedSections.map((group) => (
              <div key={group.id}>
                <div className="mb-3 flex flex-col gap-1 border-b border-white/[0.14] pb-3 sm:flex-row sm:items-baseline sm:justify-between">
                  <h2
                    className={`blood-eyebrow ${
                      group.id === "official-core"
                        ? "text-[#ff5a70]"
                        : "text-white/75"
                    }`}
                  >
                    {group.label}{" "}
                    <span className="ml-1 text-white/48">
                      {group.items.length}
                    </span>
                  </h2>
                  <p className="text-xs text-white/58">{group.note}</p>
                </div>

                <div>
                  {group.items.map((project) => {
                    const isActive = activeProject?.slug === project.slug;
                    const leadBuilder = project.builders[0];
                    return (
                      <button
                        key={project.slug}
                        ref={(el) => setRowRef(project.slug, el)}
                        type="button"
                        data-active={isActive ? "true" : "false"}
                        onPointerEnter={(e) => {
                          preloadProduct?.();
                          if (e.pointerType === "mouse") {
                            suppressScrollSyncUntil.current = Date.now() + 250;
                            setActiveSlug(project.slug);
                          }
                        }}
                        onFocus={() => {
                          preloadProduct?.();
                          setActiveSlug(project.slug);
                        }}
                        onClick={() => {
                          setActiveSlug(project.slug);
                          openProduct(project.slug);
                        }}
                        className="ledger-row group flex w-full cursor-pointer items-start justify-between gap-4 py-[17px] pr-3 pl-3.5 text-left"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                            <span
                              className={`blood-heading text-[19px] sm:text-[21px] transition-colors ${
                                isActive
                                  ? "text-white"
                                  : "text-white/88 group-hover:text-white"
                              }`}
                            >
                              {project.name}
                            </span>
                            {project.official && (
                              <span className="font-mono-tech border border-[#dc1f3a]/55 bg-[#dc1f3a]/12 px-1.5 py-0.5 text-[9px] tracking-[0.1em] uppercase text-[#ff5a70]">
                                Core
                              </span>
                            )}
                            {project.live?.isNewlyDiscovered && (
                              <span className="font-mono-tech border border-white/25 px-1.5 py-0.5 text-[9px] tracking-[0.1em] uppercase text-white/80">
                                New repo
                              </span>
                            )}
                            {!project.live?.isNewlyDiscovered &&
                              project.live?.hasNewRelease && (
                                <span className="font-mono-tech border border-white/20 px-1.5 py-0.5 text-[9px] tracking-[0.1em] uppercase text-white/72">
                                  New release
                                </span>
                              )}
                            {!project.live?.isNewlyDiscovered &&
                              !project.live?.hasNewRelease &&
                              project.live?.recentlyPushed && (
                                <span className="font-mono-tech text-[9px] tracking-[0.1em] uppercase text-white/58">
                                  Pushed
                                </span>
                              )}
                          </div>
                          <p className="mt-1.5 line-clamp-2 sm:line-clamp-1 text-[13px] leading-snug text-white/64">
                            {project.tagline}
                          </p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 font-mono-tech text-[11px] text-white/54">
                            <span>
                              @{leadBuilder ? leadBuilder.handle : "anomalyco"}
                            </span>
                            {project.bloodLoc && project.bloodLoc > 0 && (
                              <span className="text-white/66">
                                {formatLoc(project.bloodLoc)}
                              </span>
                            )}
                            {formatReleaseTag(project.latestRelease) && (
                              <span className="text-white/66">
                                {formatReleaseTag(project.latestRelease)}
                              </span>
                            )}
                            {project.targets.slice(0, 2).map((t) => (
                              <span key={t} className="text-white/44">
                                {t}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-1 pt-1">
                          <div className="text-right font-mono-tech text-xs text-white/66">
                            {project.stars > 0 ? (
                              <span className={isActive ? "text-white" : ""}>
                                {formatNumber(project.stars)}★
                              </span>
                            ) : (
                              <span className="text-white/48">—</span>
                            )}
                          </div>
                          {project.live && project.live.starDelta > 0 && (
                            <span className="font-mono-tech text-[10px] text-[#ff5a70]">
                              +{formatNumber(project.live.starDelta)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* RIGHT: Sticky Dark Telemetry Inspection Plate */}
          {activeProject && (
            <aside className="hidden md:block">
              <div className="sticky top-[78px] space-y-4 md:max-h-[calc(100dvh-96px)] md:overflow-y-auto no-scrollbar">
                <div className="border border-white/[0.12] bg-[#060607]">
                  {/* Pre-rendered 1200x630 Shareable Plate — unobstructed */}
                  <button
                    type="button"
                    onClick={() => openProduct(activeProject.slug)}
                    aria-label={`Open ${activeProject.name} dossier`}
                    className="group relative block aspect-[1200/630] w-full cursor-pointer overflow-hidden border-b border-white/[0.1] bg-black text-left"
                  >
                    <SmoothImage
                      src={
                        activeProject.live?.isNewlyDiscovered
                          ? `/og/product/${encodeURIComponent(activeProject.slug)}.svg`
                          : `/og/product/${encodeURIComponent(activeProject.slug)}.png`
                      }
                      fallbackSrc={
                        activeProject.live?.isNewlyDiscovered
                          ? "/og/page/index.png"
                          : `/og/product/${encodeURIComponent(activeProject.slug)}.svg`
                      }
                      alt={`${activeProject.name} telemetry preview`}
                      loading="eager"
                      keepPrevious
                      className="object-cover transition-transform duration-300 group-hover:scale-[1.015]"
                    />
                  </button>

                  {/* Plate Dossier Body */}
                  <div className="space-y-4 p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[10px] uppercase tracking-[0.1em]">
                          <span
                            className={
                              activeProject.official
                                ? "text-[#ff5a70]"
                                : "text-white/62"
                            }
                          >
                            {activeProject.category}
                          </span>
                          <span className="text-white/35">·</span>
                          <span className="text-white/58">
                            {formatStatusLabel(activeProject.status)}
                          </span>
                        </div>
                        <h3 className="blood-heading mt-1.5 text-2xl text-white">
                          {activeProject.name}
                        </h3>
                        <p className="mt-0.5 font-mono-tech text-[11px] text-white/52">
                          {activeProject.fullName}
                        </p>
                      </div>

                      {activeIndex >= 0 && (
                        <span className="font-mono-tech shrink-0 text-[10px] text-white/48">
                          {String(activeIndex + 1).padStart(2, "0")}/
                          {String(flatOrder.length).padStart(2, "0")}
                        </span>
                      )}
                    </div>

                    <p className="text-[13px] leading-relaxed text-white/74">
                      {activeProject.tagline}
                    </p>

                    {/* Telemetry hairline row */}
                    <div className="grid grid-cols-3 gap-3 border-y border-white/[0.08] py-3 font-mono-tech">
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.08em] text-white/48">
                          Stars
                        </div>
                        <div className="mt-0.5 text-sm text-white">
                          {formatNumber(activeProject.stars)}
                          {activeProject.live &&
                            activeProject.live.starDelta > 0 && (
                              <span className="ml-1 text-[10px] text-[#ff5a70]">
                                +{formatNumber(activeProject.live.starDelta)}
                              </span>
                            )}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.08em] text-white/48">
                          Blood LOC
                        </div>
                        <div className="mt-0.5 text-sm text-white">
                          {activeProject.bloodLoc
                            ? formatNumber(activeProject.bloodLoc)
                            : "—"}
                        </div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-[0.08em] text-white/48">
                          Release
                        </div>
                        <div className="mt-0.5 truncate text-sm text-white">
                          {formatReleaseTag(activeProject.latestRelease) ||
                            formatShortDate(activeProject.pushedAt)}
                        </div>
                      </div>
                    </div>

                    {/* Field note highlights */}
                    {activeProject.highlights.length > 0 && (
                      <ul className="space-y-1.5 text-xs leading-relaxed text-white/66">
                        {activeProject.highlights.slice(0, 2).map((h) => (
                          <li key={h} className="flex items-start gap-2.5">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-[#dc1f3a]" />
                            <span className="line-clamp-2">
                              <InlineCodeText text={h} />
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* Builders & Targets */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {activeProject.builders.slice(0, 3).map((b) => {
                          const prof = builderMap.get(b.handle.toLowerCase());
                          return (
                            <button
                              key={b.handle}
                              type="button"
                              onClick={() => setFilters({ builder: b.handle })}
                              className="group inline-flex cursor-pointer items-center gap-1.5 border border-white/[0.12] bg-white/[0.02] px-2 py-1 text-[11px] text-white/75 transition-colors hover:border-[#dc1f3a]/60 hover:text-white"
                            >
                              <BuilderAvatar
                                src={prof?.avatar}
                                name={b.name}
                                handle={b.handle}
                                className="portrait-mono h-4 w-4"
                              />
                              <span>@{b.handle}</span>
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {activeProject.targets.slice(0, 3).map((t) => (
                          <span
                            key={t}
                            className="font-mono-tech border border-white/[0.1] px-1.5 py-0.5 text-[9px] uppercase tracking-[0.08em] text-white/58"
                          >
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-3.5 text-xs">
                      <div className="flex items-center gap-4">
                        <a
                          href={activeProject.githubUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-white/75 transition-colors hover:text-[#ff5a70]"
                        >
                          GitHub
                          <ExternalLink className="h-3 w-3" />
                        </a>
                        {activeProject.homepage && (
                          <a
                            href={activeProject.homepage}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-white/62 transition-colors hover:text-white"
                          >
                            Live demo
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            navigate({
                              to: "/graph",
                              search: { node: `p:${activeProject.slug}` },
                            })
                          }
                          className="cursor-pointer text-white/58 transition-colors hover:text-white"
                        >
                          Graph
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => openProduct(activeProject.slug)}
                        className="inline-flex cursor-pointer items-center gap-1 font-mono-tech text-[11px] text-white/90 underline decoration-[#dc1f3a] underline-offset-4 transition-colors hover:text-white"
                      >
                        <span>Open dossier</span>
                        <ArrowUpRight className="h-3 w-3 text-[#ff5a70]" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Subtle keyboard hint */}
                <div className="flex items-center justify-between pb-1 font-mono-tech text-[10px] text-white/44">
                  <span>j / k glide · ↵ open dossier · / filter</span>
                  <span>⌘K super-search</span>
                </div>
              </div>
            </aside>
          )}
        </section>
      )}
    </div>
  );
}

function activeProductSlug(p: BloodProjectItem): string {
  return p.slug;
}

export function IndexRoute() {
  const { dataset, builderMap, isLiveSynced, syncedAgo, liveChangeCount } =
    useBloodDatasetContext();
  return (
    <IndexPage
      dataset={dataset}
      builderMap={builderMap}
      isLiveSynced={isLiveSynced}
      syncedAgo={syncedAgo}
      liveChangeCount={liveChangeCount}
    />
  );
}
