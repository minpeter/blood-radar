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
import { ArrowUpRight, ExternalLink, X } from "lucide-react";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { InlineCodeText } from "../components/InlineCodeText";
import { LedgerHead, LedgerRow } from "../components/LedgerRow";
import { MinimalSelect } from "../components/MinimalSelect";
import { ScaleStrip } from "../components/ScaleStrip";
import { SearchField } from "../components/SearchField";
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
      <div className="h-7 w-full border-b border-rule skeleton-dark opacity-45" />
      {Array.from({ length: 8 }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-6 border-b border-rule-2 py-4"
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
          note: "",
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
  }, [filteredProjects, hasActiveFilters]);

  const flatOrder = useMemo(
    () => groupedSections.flatMap((s) => s.items),
    [groupedSections],
  );

  const activeIndex = useMemo(
    () => flatOrder.findIndex((p) => p.slug === activeProject?.slug),
    [flatOrder, activeProject],
  );

  const categoryCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of dataset.projects) {
      counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    }
    return counts;
  }, [dataset.projects]);
  const breakoutCount = useMemo(
    () =>
      dataset.projects.filter((p) => matchesStatusFacet(p.status, "breakout"))
        .length,
    [dataset.projects],
  );
  const allLoc = useMemo(
    () => dataset.projects.map((p) => p.bloodLoc ?? 0),
    [dataset.projects],
  );
  const allStars = useMemo(
    () => dataset.projects.map((p) => p.stars),
    [dataset.projects],
  );

  const setRowRef = useCallback(
    (slug: string, el: HTMLButtonElement | null) => {
      if (el) rowRefs.current.set(slug, el);
      else rowRefs.current.delete(slug);
    },
    [],
  );

  // Once the selection settles, warm the drawer's share card and the neighbours' avatars
  useEffect(() => {
    if (activeIndex < 0 || filters.view !== "grid") return;
    if (typeof window === "undefined" || window.innerWidth < 768) return;

    const run = () => {
      const current = flatOrder[activeIndex];
      if (current && !current.live?.isNewlyDiscovered) {
        prefetchImageOnce(`/og/product/${encodeURIComponent(current.slug)}.png`);
      }
      for (const offset of [-1, 1, 2]) {
        for (const b of flatOrder[activeIndex + offset]?.builders.slice(0, 2) ??
          []) {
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
      {/* Hero lockup: wordmark and headline share one measure on the ledger column */}
      <section className="axis items-end gap-y-7 pt-7 pb-8 sm:pt-10 sm:pb-10">
        <div className="lockup">
          <img
            src="/assets/brand/blood.svg"
            alt="Blood"
            width={1307}
            height={371}
            className="-ml-[0.9%] h-auto w-[101.8%] max-w-none select-none"
          />
          <h1 className="blood-display mt-4 -ml-[0.04em] text-ink sm:mt-6">
            Everything built in Blood.
          </h1>
        </div>

        <div className="text-[15px] leading-[1.5]">
          <p className="max-w-[30rem] text-ink-2">
            {dataset.stats.indexedProjects} curated repos (
            {dataset.stats.officialProjects} official,{" "}
            {dataset.stats.communityProjects} community) and{" "}
            {dataset.stats.buildersCount} builders across the Blood ecosystem.
          </p>
          <dl className="mt-5 text-[13px] tabular-nums [&>div]:flex [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-4 [&>div]:border-t [&>div]:border-rule-2 [&>div]:py-2 [&_dt]:text-ink-3">
            <div>
              <dt>Public repos</dt>
              <dd className="font-medium">
                {formatNumber(dataset.stats.ecosystemRepos)}+
              </dd>
            </div>
            <div>
              <dt>Code tracked</dt>
              <dd className="font-medium">
                {formatLoc(dataset.stats.ecosystemLoc)}
              </dd>
            </div>
            <div>
              <dt>Compiler</dt>
              <dd>
                <a
                  href="https://github.com/anomalyco/blood"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="-my-3.5 inline-block py-3.5 font-medium transition-colors hover:text-blood-lit"
                >
                  <span className="hidden text-ink-2 lg:inline">
                    anomalyco/blood{" "}
                  </span>
                  <span className="text-blood-lit">
                    {dataset.pulse.coreLatestRelease}
                  </span>
                  <span className="ml-3">
                    {formatNumber(dataset.pulse.coreStars)}
                    <span className="star ml-0.5">★</span>
                  </span>
                </a>
              </dd>
            </div>
            {isLiveSynced && syncedAgo && (
              <div>
                <dt>Live synced</dt>
                <dd className="flex items-center gap-2 font-medium">
                  <span className="blood-pulse-dot h-1.5 w-1.5 rounded-full" />
                  {syncedAgo}
                  {liveChangeCount > 0 && (
                    <span className="text-blood-lit">
                      {liveChangeCount} updated
                    </span>
                  )}
                </dd>
              </div>
            )}
          </dl>
        </div>
      </section>

      {/* Search and filters */}
      <section className="border-y border-rule">
        <div className="grid items-center gap-x-12 pt-2 lg:grid-cols-[minmax(0,1.32fr)_minmax(min-content,1fr)] lg:pt-0">
          <SearchField
            value={filters.q}
            onChange={(q) => setFilters({ q })}
            placeholder="Search repos, builders, targets..."
            clearLabel="Clear search"
            inputRef={searchInputRef}
          />

          <div className="flex flex-wrap items-center gap-x-5 pt-1.5 lg:flex-nowrap lg:pt-0">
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

            <button
              type="button"
              aria-pressed={filters.officialOnly}
              onClick={() =>
                setFilters({ officialOnly: !filters.officialOnly })
              }
              className="ctl"
            >
              Official core
            </button>

            <div className="segmented my-1.5 ml-auto lg:my-0">
              <button
                type="button"
                aria-pressed={filters.view === "grid"}
                onClick={() => setFilters({ view: "grid" })}
                className="ctl"
              >
                Ledger
              </button>
              <button
                type="button"
                aria-pressed={filters.view === "table"}
                onClick={() => setFilters({ view: "table" })}
                onPointerEnter={() => void loadProjectTable()}
                onFocus={() => void loadProjectTable()}
                className="ctl"
              >
                Table
              </button>
            </div>
          </div>
        </div>

        <div className="-mx-5 border-t border-rule-2 sm:mx-0">
          <div className="tabs px-5 sm:px-0">
            <button
              type="button"
              aria-pressed={filters.cat === "all" && filters.status === "all"}
              onClick={() => setFilters({ cat: "all", status: "all" })}
              className="ctl shrink-0"
            >
              All
              <span className="text-xs text-ink-3 tabular-nums">
                {dataset.projects.length}
              </span>
            </button>
            <button
              type="button"
              aria-pressed={filters.status === "breakout"}
              onClick={() =>
                setFilters({
                  status: filters.status === "breakout" ? "all" : "breakout",
                })
              }
              className="ctl shrink-0"
            >
              Breakout
              <span className="text-xs text-ink-3 tabular-nums">
                {breakoutCount}
              </span>
            </button>
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                aria-pressed={filters.cat === cat}
                onClick={() =>
                  setFilters({ cat: filters.cat === cat ? "all" : cat })
                }
                className="ctl shrink-0"
              >
                {cat}
                <span className="text-xs text-ink-3 tabular-nums">
                  {categoryCounts.get(cat) ?? 0}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Filter state: result count, removable facet chips, reset */}
      {hasActiveFilters && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-3 text-[13px] text-ink-2">
          <span className="tabular-nums">
            {filteredProjects.length} of {dataset.projects.length} repositories
          </span>
          {filters.demoOnly && (
            <button
              type="button"
              onClick={() => setFilters({ demoOnly: false })}
              className="ctl"
              data-on="true"
            >
              <span className="font-mono-tech text-xs">has:demo</span>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {filters.liveOnly && (
            <button
              type="button"
              onClick={() => setFilters({ liveOnly: false })}
              className="ctl"
              data-on="true"
            >
              <span className="font-mono-tech text-xs">is:live</span>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          {filters.status !== "all" && filters.status !== "breakout" && (
            <button
              type="button"
              onClick={() => setFilters({ status: "all" })}
              className="ctl"
              data-on="true"
            >
              <span className="font-mono-tech text-xs">
                status:{filters.status}
              </span>
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={resetAll}
            className="ctl underline decoration-ink-3 underline-offset-4"
          >
            Reset
          </button>
        </div>
      )}

      {filteredProjects.length === 0 ? (
        <div className="py-24">
          <p className="blood-heading text-[24px] text-ink">
            No Blood projects match that filter.
          </p>
          <p className="mt-2 text-[15px] text-ink-2">
            Try clearing search, targets, or switching builders.
          </p>
          <button type="button" onClick={resetAll} className="btn mt-6">
            Clear filters
          </button>
        </div>
      ) : filters.view === "table" ? (
        <div className="pt-6 pb-20">
          <Suspense fallback={<TableLoadingSkeleton />}>
            <ProjectTable
              projects={filteredProjects}
              builderMap={builderMap}
              onSelect={(slug) => openProduct(slug)}
            />
          </Suspense>
        </div>
      ) : (
        <section className="axis pt-9 pb-20">
          <div className="space-y-16">
            {groupedSections.map((group) => (
              <div key={group.id}>
                <h2 className="blood-heading text-[26px] text-ink">
                  {group.label}
                  <span className="ml-2.5 font-normal text-ink-3">
                    {group.items.length}
                  </span>
                </h2>
                <p className="mt-1 mb-4 text-[13px] leading-[1.45] text-pretty text-ink-3 empty:mt-0 lg:mb-6 lg:empty:mb-4">
                  {group.note}
                </p>
                <LedgerHead />
                <div className="border-t border-rule lg:border-t-0">
                  {group.items.map((project) => (
                    <LedgerRow
                      key={project.slug}
                      project={project}
                      active={activeProject?.slug === project.slug}
                      showCore={group.id !== "official-core"}
                      ref={(el) => setRowRef(project.slug, el)}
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
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* Sticky inspection plate: the selected project measured against the index */}
          {activeProject && (
            <aside className="hidden md:block" aria-label="Selected project">
              <div className="no-scrollbar sticky top-[56px] max-h-[calc(100dvh-56px)] overflow-y-auto pt-0 pb-6">
                <div className="border-t-2 border-ink pt-4">
                  <div className="flex items-baseline justify-between gap-3 text-[13px]">
                    <span
                      className={
                        activeProject.official
                          ? "font-medium text-blood-lit"
                          : "font-medium text-ink-2"
                      }
                    >
                      {activeProject.category}
                    </span>
                    {activeIndex >= 0 && (
                      <span className="text-ink-3 tabular-nums">
                        {activeIndex + 1} / {flatOrder.length}
                      </span>
                    )}
                  </div>

                  <h3 className="blood-display mt-5 -ml-[0.04em] text-[clamp(2.25rem,4.4vw,4rem)] [overflow-wrap:anywhere] text-ink">
                    {activeProject.name}
                  </h3>
                  <p className="font-mono-tech mt-2.5 truncate text-xs text-ink-3">
                    {activeProject.fullName}
                  </p>
                  <p className="mt-4 line-clamp-3 min-h-[3em] text-[15px] leading-[1.5] text-ink-2">
                    {activeProject.tagline}
                  </p>

                  <div className="mt-6 space-y-5">
                    <ScaleStrip
                      label="Lines of Blood"
                      values={allLoc}
                      value={activeProject.bloodLoc}
                    />
                    <ScaleStrip
                      label="Stars"
                      values={allStars}
                      value={activeProject.stars}
                      delta={activeProject.live?.starDelta}
                    />
                  </div>

                  <dl className="mt-5 border-b border-rule-2 text-[13px] tabular-nums [&>div]:flex [&>div]:items-baseline [&>div]:justify-between [&>div]:gap-4 [&>div]:border-t [&>div]:border-rule-2 [&>div]:py-2 [&_dt]:text-ink-3">
                    <div>
                      <dt>Release</dt>
                      <dd className="truncate">
                        {formatReleaseTag(activeProject.latestRelease) ? (
                          <span className="font-mono-tech text-xs">
                            {formatReleaseTag(activeProject.latestRelease)}
                          </span>
                        ) : (
                          <span className="text-ink-3">None tagged</span>
                        )}
                      </dd>
                    </div>
                    <div>
                      <dt>Updated</dt>
                      <dd>{formatShortDate(activeProject.pushedAt)}</dd>
                    </div>
                    {activeProject.targets.length > 0 && (
                      <div>
                        <dt>Targets</dt>
                        <dd className="truncate">
                          {activeProject.targets.slice(0, 4).join(", ")}
                        </dd>
                      </div>
                    )}
                    <div className="!items-center">
                      <dt>Builders</dt>
                      <dd className="flex min-w-0 flex-wrap justify-end gap-x-4">
                        {activeProject.builders.slice(0, 3).map((b) => (
                          <button
                            key={b.handle}
                            type="button"
                            onClick={() => setFilters({ builder: b.handle })}
                            className="tap group transition-colors hover:text-blood-lit"
                          >
                            <BuilderAvatar
                              src={
                                builderMap.get(b.handle.toLowerCase())?.avatar
                              }
                              name={b.name}
                              handle={b.handle}
                              className="portrait-mono h-4 w-4"
                              alt=""
                            />
                            <span className="font-mono-tech text-xs">
                              @{b.handle}
                            </span>
                          </button>
                        ))}
                      </dd>
                    </div>
                  </dl>

                  {activeProject.highlights.length > 0 && (
                    <ul className="mt-4 space-y-2 text-[13px] leading-[1.5] text-ink-2">
                      {activeProject.highlights.slice(0, 2).map((h) => (
                        <li key={h} className="line-clamp-2">
                          <InlineCodeText text={h} />
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 text-[13px]">
                    <button
                      type="button"
                      onClick={() => openProduct(activeProject.slug)}
                      className="btn btn-blood"
                    >
                      Open dossier
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <a
                      href={activeProject.githubUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="tap text-ink-2 hover:text-ink"
                    >
                      GitHub
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {activeProject.homepage && (
                      <a
                        href={activeProject.homepage}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="tap text-ink-2 hover:text-ink"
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
                      className="tap text-ink-2 hover:text-ink"
                    >
                      Graph
                    </button>
                  </div>

                  <p className="mt-5 hidden text-xs text-ink-3 lg:block">
                    <kbd className="font-mono-tech">j</kbd> /{" "}
                    <kbd className="font-mono-tech">k</kbd> to move,{" "}
                    <kbd className="font-mono-tech">↵</kbd> to open,{" "}
                    <kbd className="font-mono-tech">⌘K</kbd> to search
                    everything
                  </p>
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
