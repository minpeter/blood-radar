import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import {
  ArrowRight,
  Filter,
  MessageSquare,
  Search,
  Sparkles,
  X,
} from "lucide-react";
import {
  coreStackLayersCount,
  hydrateBuildersWithExtra,
  useBuildersExtra,
  useDispatches,
} from "../data/catalogClient";
import type {
  BloodDataset,
  BloodProjectItem,
  BuilderProfile,
  DispatchItem,
} from "../data/types";
import { formatLoc, formatNumber } from "../lib/format";
import {
  matchesDispatchFacets,
  matchesProjectFacets,
  normalizeStatusFilter,
  parseSearchFacets,
} from "../lib/searchFacets";
import { useFocusTrap } from "../lib/useFocusTrap";
import { BuilderAvatar } from "./BuilderAvatar";

interface CommandPaletteProps {
  open: boolean;
  dataset: BloodDataset;
  onSelectProject: (slug: string) => void;
  onClose: () => void;
}

type RoutePath = "/" | "/feed" | "/team" | "/pulse" | "/stack" | "/graph";

type ResultItem =
  | {
      kind: "action";
      id: string;
      label: string;
      hint: string;
      run: () => void;
    }
  | { kind: "project"; project: BloodProjectItem }
  | { kind: "dispatch"; dispatch: DispatchItem }
  | { kind: "builder"; builder: BuilderProfile }
  | {
      kind: "route";
      to: RoutePath;
      label: string;
      hint: string;
      shortcut: string;
    };

const FACET_SUGGESTIONS = [
  "by:ananjaemin",
  "cat:ai",
  "target:wasm",
  "is:official",
  "has:demo",
];

export function CommandPalette({
  open,
  dataset,
  onSelectProject,
  onClose,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const [mounted, setMounted] = useState(open);
  const [visible, setVisible] = useState(false);
  const { dispatches: lazyDispatches } = useDispatches(
    open && dataset.dispatches.length === 0,
  );
  const { extra: buildersExtra } = useBuildersExtra(open);

  const effectiveDispatches =
    dataset.dispatches.length > 0 ? dataset.dispatches : lazyDispatches;
  const effectiveBuilders = useMemo(
    () => hydrateBuildersWithExtra(dataset.builders, buildersExtra),
    [dataset.builders, buildersExtra],
  );
  const stackLayersCount = dataset.stackLayers.length || coreStackLayersCount;

  useFocusTrap(dialogRef, open);

  useEffect(() => {
    if (open) {
      setMounted(true);
      setQuery("");
      setCursor(0);
      const raf = requestAnimationFrame(() => {
        setVisible(true);
        inputRef.current?.focus();
      });
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const t = window.setTimeout(() => setMounted(false), 180);
    return () => window.clearTimeout(t);
  }, [open]);

  const routes = useMemo<Array<Extract<ResultItem, { kind: "route" }>>>(
    () => [
      {
        kind: "route",
        to: "/",
        label: "Index",
        hint: `${dataset.stats.indexedProjects} Blood projects & telemetry plate`,
        shortcut: "g i",
      },
      {
        kind: "route",
        to: "/feed",
        label: "Releases",
        hint: `${dataset.stats.dispatchesCount} compiler releases & community drops`,
        shortcut: "g f",
      },
      {
        kind: "route",
        to: "/team",
        label: "Builders",
        hint: `${dataset.stats.buildersCount} authors & orgs shipping in Blood`,
        shortcut: "g t",
      },
      {
        kind: "route",
        to: "/pulse",
        label: "Ecosystem pulse",
        hint: `${formatNumber(dataset.stats.ecosystemRepos)} repos · ${formatLoc(dataset.stats.ecosystemLoc)}`,
        shortcut: "g p",
      },
      {
        kind: "route",
        to: "/stack",
        label: "The Blood stack",
        hint: `${stackLayersCount} layers from compiler core to AI & native`,
        shortcut: "g s",
      },
      {
        kind: "route",
        to: "/graph",
        label: "Constellation graph",
        hint: "Interactive builder × project constellation",
        shortcut: "g g",
      },
    ],
    [
      dataset.stats.buildersCount,
      dataset.stats.dispatchesCount,
      dataset.stats.ecosystemLoc,
      dataset.stats.ecosystemRepos,
      dataset.stats.indexedProjects,
      stackLayersCount,
    ],
  );

  const parsed = useMemo(() => parseSearchFacets(query), [query]);

  const results = useMemo<ResultItem[]>(() => {
    const out: ResultItem[] = [];
    const hasQuery = query.trim().length > 0;
    const hasFacets = parsed.tokens.length > 0;

    // 1. Contextual Quick Filter Action when shorthand facets are entered
    if (hasFacets) {
      const matchedBuilder = parsed.by
        ? effectiveBuilders.find((b) => b.handle.toLowerCase() === parsed.by) ||
          effectiveBuilders.find(
            (b) =>
              b.handle.toLowerCase().includes(parsed.by!) ||
              b.name.toLowerCase().includes(parsed.by!),
          )
        : null;

      const indexSearch: Record<string, string | boolean | undefined> = {};
      if (parsed.text) indexSearch.q = parsed.text;
      if (parsed.cat) indexSearch.cat = parsed.cat;
      if (matchedBuilder) indexSearch.builder = matchedBuilder.handle;
      else if (parsed.by) indexSearch.builder = parsed.by;
      if (parsed.target) indexSearch.target = parsed.target;
      if (parsed.isOfficial) indexSearch.officialOnly = true;
      if (parsed.isLive) indexSearch.liveOnly = true;
      if (parsed.hasDemo) indexSearch.demoOnly = true;
      const normalizedStatus = normalizeStatusFilter(parsed.status);
      if (normalizedStatus) {
        indexSearch.status = normalizedStatus;
      }

      out.push({
        kind: "action",
        id: "apply-index-facets",
        label: `Filter Index by ${parsed.tokens.map((t) => `${t.key}:${t.value}`).join(" ")}`,
        hint: "Jump to filtered Index view",
        run: () => {
          navigate({ to: "/", search: indexSearch });
        },
      });
    } else if (!hasQuery) {
      out.push(
        {
          kind: "action",
          id: "preset-official",
          label: "Official @anomalyco core",
          hint: `${dataset.stats.officialProjects} official Blood repos`,
          run: () => navigate({ to: "/", search: { officialOnly: true } }),
        },
        {
          kind: "action",
          id: "preset-breakout",
          label: "Breakout community builds",
          hint: "Top starred community projects in Blood",
          run: () =>
            navigate({ to: "/", search: { status: "breakout", sort: "stars" } }),
        },
      );
    }

    // 2. Projects
    const matchedProjects = hasQuery
      ? dataset.projects
          .filter((p) => matchesProjectFacets(p, parsed))
          .slice(0, hasFacets ? 12 : 8)
      : dataset.projects.slice(0, 6);

    for (const p of matchedProjects) out.push({ kind: "project", project: p });

    // 3. Dispatches (full-text search)
    if (hasQuery && (parsed.text.length >= 2 || parsed.by)) {
      const matchedDispatches = effectiveDispatches
        .filter((d) => matchesDispatchFacets(d, parsed))
        .slice(0, 8);
      for (const d of matchedDispatches) {
        out.push({ kind: "dispatch", dispatch: d });
      }
    }

    // 4. Builders
    if (!parsed.catRaw && !parsed.target && !parsed.status && !parsed.hasDemo) {
      const matchedBuilders = hasQuery
        ? effectiveBuilders
            .filter((b) => {
              if (parsed.by) {
                return (
                  b.handle.toLowerCase().includes(parsed.by) ||
                  b.name.toLowerCase().includes(parsed.by)
                );
              }
              return `${b.name} ${b.handle} ${b.role} ${b.bio}`
                .toLowerCase()
                .includes(parsed.text);
            })
            .slice(0, 5)
        : effectiveBuilders.slice(0, 4);

      for (const b of matchedBuilders) out.push({ kind: "builder", builder: b });
    }

    // 5. Routes
    if (!hasFacets) {
      const matchedRoutes = hasQuery
        ? routes.filter((r) =>
            `${r.label} ${r.hint} ${r.shortcut}`
              .toLowerCase()
              .includes(parsed.text),
          )
        : routes;
      for (const r of matchedRoutes) out.push(r);
    }

    return out;
  }, [
    query,
    parsed,
    dataset.projects,
    effectiveDispatches,
    effectiveBuilders,
    dataset.stats.officialProjects,
    routes,
    navigate,
  ]);

  const safeCursor =
    results.length > 0 ? Math.min(cursor, results.length - 1) : 0;

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    itemRefs.current[safeCursor]?.scrollIntoView({ block: "nearest" });
  }, [safeCursor]);

  const execute = useCallback(
    (item: ResultItem) => {
      onClose();
      if (item.kind === "action") {
        item.run();
      } else if (item.kind === "project") {
        onSelectProject(item.project.slug);
      } else if (item.kind === "dispatch") {
        if (item.dispatch.projectSlug) {
          onSelectProject(item.dispatch.projectSlug);
        } else {
          navigate({
            to: "/feed",
            search: {
              q: parsed.text || item.dispatch.projectName,
              builder: item.dispatch.builderHandle,
            },
          });
        }
      } else if (item.kind === "builder") {
        navigate({ to: "/", search: { builder: item.builder.handle } });
      } else {
        navigate({ to: item.to });
      }
    },
    [navigate, onClose, onSelectProject, parsed.text],
  );

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown" || (e.ctrlKey && e.key === "n")) {
        e.preventDefault();
        setCursor((c) => (results.length ? (c + 1) % results.length : 0));
      } else if (e.key === "ArrowUp" || (e.ctrlKey && e.key === "p")) {
        e.preventDefault();
        setCursor((c) =>
          results.length ? (c - 1 + results.length) % results.length : 0,
        );
      } else if (e.key === "Enter" && results[safeCursor]) {
        e.preventDefault();
        execute(results[safeCursor]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, results, safeCursor, execute, onClose]);

  if (!mounted) return null;

  const appendFacetToken = (token: string) => {
    const next = query.trim() ? `${query.trim()} ${token} ` : `${token} `;
    setQuery(next);
    inputRef.current?.focus();
  };

  return (
    <div
      className={`fixed inset-0 z-[60] flex items-start justify-center px-4 pt-[8vh] sm:pt-[11vh] transition-all duration-180 ease-out ${
        visible
          ? "bg-black/75 backdrop-blur-sm opacity-100"
          : "pointer-events-none bg-black/0 opacity-0"
      }`}
      onClick={onClose}
    >
      <div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Command search"
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-2xl overflow-hidden border border-white/[0.15] bg-[#08080a] shadow-2xl transition-all duration-180 ease-[cubic-bezier(0.16,1,0.3,1)] ${
          visible
            ? "translate-y-0 scale-100 opacity-100"
            : "-translate-y-2 scale-[0.98] opacity-0"
        }`}
      >
        {/* Search header */}
        <div className="flex items-center gap-3 border-b border-white/[0.1] px-4 py-3.5">
          <Search className="h-4 w-4 shrink-0 text-white/62" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${dataset.stats.indexedProjects} Blood projects, ${dataset.stats.dispatchesCount} releases, builders — or try by:ananjaemin target:wasm`}
            className="w-full bg-transparent text-sm text-white placeholder:text-white/58 focus-visible:outline-none"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="Clear"
              className="cursor-pointer p-1 text-white/62 hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <kbd className="hidden sm:inline font-mono-tech border border-white/[0.12] px-1.5 py-0.5 text-[10px] text-white/62">
            ESC
          </kbd>
        </div>

        {/* Facet chips / syntax bar */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 border-b border-white/[0.07] bg-white/[0.015] px-4 py-2 font-mono-tech text-[10px]">
          {parsed.tokens.length > 0 ? (
            <>
              <span className="shrink-0 uppercase tracking-[0.1em] text-white/58">
                Active facets:
              </span>
              {parsed.tokens.map((t, i) => (
                <span
                  key={`${t.key}-${t.value}-${i}`}
                  className="shrink-0 border border-[#dc1f3a]/55 bg-[#dc1f3a]/14 px-1.5 py-0.5 text-white/90"
                >
                  {t.key}:{t.value}
                </span>
              ))}
            </>
          ) : (
            <>
              <span className="shrink-0 uppercase tracking-[0.1em] text-white/58">
                Facets:
              </span>
              {FACET_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => appendFacetToken(s)}
                  className="shrink-0 cursor-pointer border border-white/[0.1] px-1.5 py-0.5 text-white/66 transition-colors hover:border-[#dc1f3a]/60 hover:text-white"
                >
                  {s}
                </button>
              ))}
            </>
          )}
        </div>

        {/* Results */}
        <div className="max-h-[58vh] overflow-y-auto py-2">
          {results.length === 0 ? (
            <div className="px-4 py-12 text-center text-xs text-white/62">
              No matching Blood projects, releases, builders, or views.
            </div>
          ) : (
            results.map((item, idx) => {
              const active = idx === safeCursor;
              const prevKind = idx > 0 ? results[idx - 1].kind : null;
              const showGroupLabel = prevKind !== item.kind;
              const groupLabel =
                item.kind === "action"
                  ? "Quick actions"
                  : item.kind === "project"
                    ? "Projects"
                    : item.kind === "dispatch"
                      ? "Releases & dispatches"
                      : item.kind === "builder"
                        ? "Builders"
                        : "Navigation";

              const key =
                item.kind === "action"
                  ? `a-${item.id}`
                  : item.kind === "project"
                    ? `p-${item.project.slug}`
                    : item.kind === "dispatch"
                      ? `d-${item.dispatch.id}`
                      : item.kind === "builder"
                        ? `b-${item.builder.handle}`
                        : `r-${item.to}`;

              return (
                <div key={key}>
                  {showGroupLabel && (
                    <div className="px-4 pt-2.5 pb-1.5 blood-eyebrow text-[10px] text-white/58">
                      {groupLabel}
                    </div>
                  )}
                  <button
                    ref={(el) => {
                      itemRefs.current[idx] = el;
                    }}
                    type="button"
                    onMouseEnter={() => setCursor(idx)}
                    onClick={() => execute(item)}
                    className={`flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors ${
                      active
                        ? "bg-[#dc1f3a]/14 text-white"
                        : "text-white/70 hover:bg-white/[0.04]"
                    }`}
                  >
                    {item.kind === "action" ? (
                      <>
                        <div className="flex min-w-0 items-center gap-2.5">
                          {item.id === "apply-index-facets" ? (
                            <Filter className="h-3.5 w-3.5 shrink-0 text-[#ff5a70]" />
                          ) : (
                            <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#ff5a70]" />
                          )}
                          <span className="truncate text-sm text-white/92">
                            {item.label}
                          </span>
                          <span className="hidden sm:inline truncate text-xs text-white/62">
                            {item.hint}
                          </span>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-white/58" />
                      </>
                    ) : item.kind === "project" ? (
                      <>
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span className="shrink-0 font-medium text-sm text-white">
                            {item.project.name}
                          </span>
                          {item.project.official && (
                            <span className="font-mono-tech shrink-0 border border-[#dc1f3a]/55 bg-[#dc1f3a]/12 px-1 py-0.2 text-[9px] uppercase text-[#ff5a70]">
                              Core
                            </span>
                          )}
                          {item.project.live?.hasNewRelease && (
                            <span className="font-mono-tech shrink-0 border border-white/25 px-1 py-0.2 text-[9px] uppercase text-white/80">
                              New
                            </span>
                          )}
                          <span className="hidden sm:inline truncate text-xs text-white/62">
                            {item.project.tagline}
                          </span>
                        </div>
                        <span className="font-mono-tech shrink-0 text-[11px] text-white/62">
                          {item.project.stars > 0
                            ? `${formatNumber(item.project.stars)}★`
                            : item.project.category}
                        </span>
                      </>
                    ) : item.kind === "dispatch" ? (
                      <>
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono-tech text-[10px] text-white/62">
                            <MessageSquare className="h-2.5 w-2.5 shrink-0 text-[#dc1f3a]" />
                            <span className="whitespace-nowrap">
                              @{item.dispatch.builderHandle}
                            </span>
                            <span>·</span>
                            <span className="whitespace-nowrap text-white/75">
                              {item.dispatch.projectName}
                            </span>
                            {item.dispatch.tag && (
                              <>
                                <span>·</span>
                                <span className="whitespace-nowrap text-[#ff5a70]">
                                  {item.dispatch.tag}
                                </span>
                              </>
                            )}
                            <span>·</span>
                            <span className="whitespace-nowrap">
                              {item.dispatch.date}
                            </span>
                          </div>
                          <p className="line-clamp-1 text-xs text-white/75">
                            {item.dispatch.summary}
                          </p>
                        </div>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-white/58" />
                      </>
                    ) : item.kind === "builder" ? (
                      <>
                        <div className="flex min-w-0 items-center gap-3">
                          <BuilderAvatar
                            src={item.builder.avatar}
                            name={item.builder.name}
                            handle={item.builder.handle}
                            className="h-6 w-6"
                          />
                          <div className="min-w-0 truncate">
                            <span className="text-sm text-white/90">
                              {item.builder.name}
                            </span>
                            <span className="ml-2 font-mono-tech text-[11px] text-white/62">
                              @{item.builder.handle}
                            </span>
                          </div>
                        </div>
                        <span className="font-mono-tech shrink-0 whitespace-nowrap text-[11px] text-white/62">
                          {item.builder.projectSlugs.length} repos
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="min-w-0 truncate">
                          <span className="text-sm text-white/90">
                            {item.label}
                          </span>
                          <span className="ml-2.5 text-xs text-white/62">
                            {item.hint}
                          </span>
                        </div>
                        <kbd className="font-mono-tech shrink-0 whitespace-nowrap border border-white/[0.12] px-1.5 py-0.5 text-[10px] text-white/62">
                          {item.shortcut}
                        </kbd>
                      </>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        {/* Footer keyboard hints */}
        <div className="hidden sm:flex items-center justify-between border-t border-white/[0.08] px-4 py-2 font-mono-tech text-[10px] text-white/58">
          <span>↑↓ navigate · ↵ open · by: cat: target: is:official has:demo</span>
          <span>? shortcuts · ⌘K anywhere</span>
        </div>
      </div>
    </div>
  );
}
