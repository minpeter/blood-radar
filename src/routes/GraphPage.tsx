import { useCallback, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryStates } from "nuqs";
import { ArrowUpRight, Search, X } from "lucide-react";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { ConstellationGraph } from "../components/ConstellationGraph";
import { MinimalSelect } from "../components/MinimalSelect";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import {
  hydrateBuildersWithExtra,
  useBuildersExtra,
  useStackLayers,
} from "../data/catalogClient";
import type { BloodDataset } from "../data/types";
import {
  CATEGORIES,
  formatLoc,
  formatNumber,
  formatReleaseTag,
} from "../lib/format";
import {
  buildConstellationGraph,
  type GraphLayoutMode,
} from "../lib/graphModel";
import { useProductNav } from "../lib/productNavContext";
import { graphParsers } from "../lib/urlState";

interface GraphPageProps {
  dataset: BloodDataset;
}

export function GraphPage({ dataset }: GraphPageProps) {
  const navigate = useNavigate();
  const { openProduct, isOverlayOpen } = useProductNav();
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [graphState, setGraphState] = useQueryStates(graphParsers, {
    clearOnDefault: true,
  });

  const layoutMode: GraphLayoutMode = graphState.mode;
  const categoryFilter = graphState.cat;
  const layerFilter = graphState.layer;
  const officialOnly = graphState.officialOnly;
  const showAllLabels = graphState.labels;
  const searchQuery = graphState.q;
  const selectedNodeId = graphState.node;

  const setLayoutMode = useCallback(
    (mode: GraphLayoutMode) => void setGraphState({ mode }),
    [setGraphState],
  );
  const setCategoryFilter = useCallback(
    (cat: string) => void setGraphState({ cat }),
    [setGraphState],
  );
  const setLayerFilter = useCallback(
    (layer: string) => void setGraphState({ layer }),
    [setGraphState],
  );
  const setOfficialOnly = useCallback(
    (updater: boolean | ((prev: boolean) => boolean)) =>
      void setGraphState((prev) => ({
        officialOnly:
          typeof updater === "function"
            ? updater(prev.officialOnly)
            : updater,
      })),
    [setGraphState],
  );
  const setShowAllLabels = useCallback(
    (updater: boolean | ((prev: boolean) => boolean)) =>
      void setGraphState((prev) => ({
        labels: typeof updater === "function" ? updater(prev.labels) : updater,
      })),
    [setGraphState],
  );
  const setSearchQuery = useCallback(
    (q: string) => void setGraphState({ q }),
    [setGraphState],
  );
  const setSelectedNodeId = useCallback(
    (node: string | null) => void setGraphState({ node }),
    [setGraphState],
  );

  const graph = useMemo(() => buildConstellationGraph(dataset), [dataset]);

  const visibleNodeIds = useMemo(() => {
    const visibleProjects = new Set<string>();
    for (const node of graph.nodes) {
      if (node.kind !== "project" || !node.project) continue;
      if (categoryFilter !== "all" && node.category !== categoryFilter) continue;
      if (layerFilter !== "all" && node.stackLayerId !== layerFilter) continue;
      if (officialOnly && !node.project.official) continue;
      visibleProjects.add(node.id);
    }

    const visible = new Set<string>(visibleProjects);
    const hasFilter =
      categoryFilter !== "all" || layerFilter !== "all" || officialOnly;

    for (const node of graph.nodes) {
      if (node.kind !== "builder") continue;
      if (!hasFilter) {
        visible.add(node.id);
      } else {
        const neigh = graph.neighbors.get(node.id);
        if (neigh) {
          for (const target of neigh) {
            if (visibleProjects.has(target)) {
              visible.add(node.id);
              break;
            }
          }
        }
      }
    }
    return visible;
  }, [graph, categoryFilter, layerFilter, officialOnly]);

  const searchHighlightIds = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return null;
    const matched = new Set<string>();
    for (const n of graph.nodes) {
      if (!visibleNodeIds.has(n.id)) continue;
      const hay =
        n.kind === "builder"
          ? `${n.builder?.name} ${n.builder?.handle} ${n.builder?.role}`
          : `${n.project?.name} ${n.project?.fullName} ${n.project?.slug} ${n.project?.tagline} ${n.project?.category}`;
      if (hay.toLowerCase().includes(q)) {
        matched.add(n.id);
      }
    }
    return matched;
  }, [graph.nodes, visibleNodeIds, searchQuery]);

  const effectiveSelectedNodeId =
    selectedNodeId && visibleNodeIds.has(selectedNodeId)
      ? selectedNodeId
      : null;

  useEffect(() => {
    if (
      graph.nodes.length > 0 &&
      selectedNodeId &&
      !visibleNodeIds.has(selectedNodeId)
    ) {
      setSelectedNodeId(null);
    }
  }, [graph.nodes.length, selectedNodeId, visibleNodeIds, setSelectedNodeId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isOverlayOpen) return;
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable);

      if (e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping) {
        e.preventDefault();
        searchRef.current?.focus();
        return;
      }

      if (e.key === "Escape") {
        if (document.activeElement === searchRef.current) {
          if (searchQuery) {
            e.preventDefault();
            setSearchQuery("");
          } else {
            searchRef.current?.blur();
          }
          return;
        }
        if (!isTyping && effectiveSelectedNodeId) {
          e.preventDefault();
          setSelectedNodeId(null);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isOverlayOpen,
    searchQuery,
    effectiveSelectedNodeId,
    setSearchQuery,
    setSelectedNodeId,
  ]);

  const selectedNode = useMemo(
    () =>
      effectiveSelectedNodeId
        ? graph.nodeById.get(effectiveSelectedNodeId) || null
        : null,
    [graph.nodeById, effectiveSelectedNodeId],
  );

  const selectedConnections = useMemo(() => {
    if (!selectedNode) return [];
    const neigh = graph.neighbors.get(selectedNode.id);
    if (!neigh) return [];
    return Array.from(neigh)
      .filter((id) => visibleNodeIds.has(id))
      .map((id) => graph.nodeById.get(id))
      .filter((n): n is NonNullable<typeof n> => Boolean(n))
      .sort((a, b) => {
        if (a.kind === "project" && b.kind === "project") {
          return (b.project?.stars ?? 0) - (a.project?.stars ?? 0);
        }
        return b.degree - a.degree;
      });
  }, [selectedNode, graph.neighbors, graph.nodeById, visibleNodeIds]);

  const visibleCounts = useMemo(() => {
    let builders = 0;
    let projects = 0;
    let edges = 0;
    for (const id of visibleNodeIds) {
      const n = graph.nodeById.get(id);
      if (n?.kind === "builder") builders++;
      else if (n?.kind === "project") projects++;
    }
    for (const e of graph.edges) {
      if (visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)) edges++;
    }
    return { builders, projects, edges };
  }, [graph, visibleNodeIds]);

  const hasFilters =
    categoryFilter !== "all" ||
    layerFilter !== "all" ||
    officialOnly ||
    searchQuery.trim() !== "";

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 pb-16 sm:px-8">
      {/* Header */}
      <section className="border-b border-white/[0.12] pt-10 pb-6 sm:pt-12 sm:pb-7">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <div className="blood-eyebrow mb-2 text-[#ff5a70]">
              Builder × Project Constellation
            </div>
            <h1 className="blood-display text-4xl text-white sm:text-6xl">
              Constellation.
            </h1>
          </div>
          <div className="max-w-sm space-y-1.5 text-[13px] leading-relaxed text-white/66 md:text-right">
            <p>
              Tap or hover any builder or repository to isolate connections.
              Open any project dossier from the inspector or double-click.
            </p>
            <p className="font-mono-tech text-[11px] text-white/62">
              {visibleCounts.builders} builders · {visibleCounts.projects}{" "}
              projects · {visibleCounts.edges} links
            </p>
          </div>
        </div>

        {/* Hairline filter bar */}
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <div className="relative min-w-[200px] max-w-xs flex-1 border-b border-white/[0.18] transition-colors focus-within:border-[#dc1f3a]">
            <Search className="pointer-events-none absolute top-1/2 left-0 h-3.5 w-3.5 -translate-y-1/2 text-white/58" />
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Highlight builder or repo..."
              className="w-full bg-transparent py-1.5 pr-7 pl-6 text-[13px] text-white placeholder:text-white/58 focus-visible:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear highlight search"
                className="absolute top-1/2 right-0 -translate-y-1/2 cursor-pointer p-1 text-white/62 hover:text-white"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-[12px] text-white/66 sm:gap-5">
            <MinimalSelect
              ariaLabel="Filter by stack layer"
              value={layerFilter}
              onChange={setLayerFilter}
              menuWidthClass="w-64"
              options={[
                {
                  value: "all",
                  label: "All stack layers",
                  meta: String(dataset.stackLayers.length),
                },
                ...dataset.stackLayers.map((l) => ({
                  value: l.id,
                  label: `${l.index} · ${l.name}`,
                  meta: String(l.projectSlugs.length),
                })),
              ]}
            />

            <MinimalSelect
              ariaLabel="Filter by category"
              value={categoryFilter}
              onChange={setCategoryFilter}
              menuWidthClass="w-52"
              options={[
                { value: "all", label: "All categories" },
                ...CATEGORIES.map((c) => ({ value: c, label: c })),
              ]}
            />

            <button
              type="button"
              onClick={() => setOfficialOnly((v) => !v)}
              className={`min-h-[36px] sm:min-h-0 cursor-pointer transition-colors ${
                officialOnly
                  ? "font-medium text-[#ff5a70]"
                  : "text-white/66 hover:text-white"
              }`}
            >
              Official core
            </button>

            <button
              type="button"
              onClick={() => setShowAllLabels((v) => !v)}
              className={`min-h-[36px] sm:min-h-0 cursor-pointer transition-colors ${
                showAllLabels
                  ? "font-medium text-white"
                  : "text-white/66 hover:text-white"
              }`}
            >
              All labels
            </button>

            <div className="flex items-center gap-3 sm:border-l sm:border-white/[0.12] sm:pl-4">
              <button
                type="button"
                onClick={() => setLayoutMode("constellation")}
                className={`min-h-[36px] sm:min-h-0 cursor-pointer transition-colors ${
                  layoutMode === "constellation"
                    ? "font-medium text-white"
                    : "text-white/62 hover:text-white"
                }`}
              >
                Constellation
              </button>
              <button
                type="button"
                onClick={() => setLayoutMode("orbit")}
                className={`min-h-[36px] sm:min-h-0 cursor-pointer transition-colors ${
                  layoutMode === "orbit"
                    ? "font-medium text-white"
                    : "text-white/62 hover:text-white"
                }`}
              >
                Stack orbit
              </button>
            </div>

            {hasFilters && (
              <button
                type="button"
                onClick={() => {
                  void setGraphState({
                    cat: "all",
                    layer: "all",
                    officialOnly: false,
                    q: "",
                    node: null,
                  });
                }}
                className="min-h-[36px] sm:min-h-0 cursor-pointer text-white/62 underline decoration-white/30 underline-offset-4 hover:text-white"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Canvas Stage */}
      <section className="relative mt-6">
        <ConstellationGraph
          graph={graph}
          layoutMode={layoutMode}
          visibleNodeIds={visibleNodeIds}
          selectedNodeId={effectiveSelectedNodeId}
          searchHighlightIds={searchHighlightIds}
          showAllLabels={showAllLabels}
          onSelectNode={setSelectedNodeId}
          onOpenProject={(slug) => openProduct(slug)}
        />

        {/* Selected Node Inspector HUD */}
        {selectedNode && (
          <div className="mt-4 border border-white/[0.14] bg-[#070709] p-5 sm:p-6">
            {selectedNode.kind === "project" && selectedNode.project ? (
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-2.5 max-w-2xl">
                  <div className="flex flex-wrap items-center gap-2.5 font-mono-tech text-[11px] text-white/66">
                    <span
                      className={`uppercase tracking-[0.1em] ${
                        selectedNode.project.official
                          ? "text-[#ff5a70]"
                          : "text-white/75"
                      }`}
                    >
                      {selectedNode.project.category}
                    </span>
                    {selectedNode.project.stars > 0 && (
                      <>
                        <span>·</span>
                        <span className="text-white/80">
                          {formatNumber(selectedNode.project.stars)}★
                        </span>
                      </>
                    )}
                    {selectedNode.project.bloodLoc &&
                      selectedNode.project.bloodLoc > 0 && (
                        <>
                          <span>·</span>
                          <span>{formatLoc(selectedNode.project.bloodLoc)}</span>
                        </>
                      )}
                    {formatReleaseTag(selectedNode.project.latestRelease) && (
                      <>
                        <span>·</span>
                        <span>
                          {formatReleaseTag(selectedNode.project.latestRelease)}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="blood-heading text-2xl text-white">
                    {selectedNode.project.name}
                  </h2>
                  <p className="text-sm leading-relaxed text-white/68">
                    {selectedNode.project.tagline}
                  </p>
                  {selectedConnections.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="blood-eyebrow text-[10px] text-white/58 mr-1">
                        Builders:
                      </span>
                      {selectedConnections.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => setSelectedNodeId(b.id)}
                          className="inline-flex min-h-[36px] sm:min-h-0 cursor-pointer items-center gap-1.5 border border-white/[0.14] bg-white/[0.03] px-2.5 py-1 text-xs text-white/80 transition-colors hover:border-[#dc1f3a]/60 hover:text-white"
                        >
                          {b.builder && (
                            <BuilderAvatar
                              src={b.builder.avatar}
                              name={b.builder.name}
                              handle={b.builder.handle}
                              className="h-4 w-4"
                              alt=""
                            />
                          )}
                          <span>{b.sublabel}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openProduct(selectedNode.project!.slug)}
                    className="inline-flex cursor-pointer items-center gap-1.5 border border-[#dc1f3a] bg-[#dc1f3a] px-4 py-2.5 sm:py-2 text-xs font-medium text-white transition-colors hover:bg-[#c51a33]"
                  >
                    Open dossier
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(null)}
                    className="cursor-pointer border border-white/[0.14] px-3 py-2.5 sm:py-2 text-xs text-white/66 transition-colors hover:border-white/40 hover:text-white"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : selectedNode.kind === "builder" && selectedNode.builder ? (
              <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
                <div className="space-y-3 max-w-3xl">
                  <div className="flex items-center gap-3.5">
                    <BuilderAvatar
                      src={selectedNode.builder.avatar}
                      name={selectedNode.builder.name}
                      handle={selectedNode.builder.handle}
                      className="h-12 w-12 border border-white/25"
                    />
                    <div>
                      <h2 className="blood-heading text-2xl text-white">
                        {selectedNode.builder.name}
                      </h2>
                      <div className="font-mono-tech text-xs text-white/66">
                        @{selectedNode.builder.handle} ·{" "}
                        {selectedNode.builder.role}
                      </div>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-white/68">
                    {selectedNode.builder.bio}
                  </p>
                  {selectedConnections.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="blood-eyebrow text-[10px] text-white/58 mr-1">
                        Connected repos ({selectedConnections.length}):
                      </span>
                      {selectedConnections.slice(0, 14).map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => setSelectedNodeId(p.id)}
                          className="min-h-[34px] sm:min-h-0 cursor-pointer border border-white/[0.14] bg-white/[0.02] px-2.5 py-1 text-xs text-white/75 transition-colors hover:border-[#dc1f3a]/60 hover:text-white"
                        >
                          {p.label}
                        </button>
                      ))}
                      {selectedConnections.length > 14 && (
                        <span className="font-mono-tech text-[11px] text-white/62">
                          +{selectedConnections.length - 14} more
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        to: "/",
                        search: { builder: selectedNode.builder!.handle },
                      })
                    }
                    className="inline-flex cursor-pointer items-center gap-1.5 border border-[#dc1f3a] bg-[#dc1f3a] px-4 py-2.5 sm:py-2 text-xs font-medium text-white transition-colors hover:bg-[#c51a33]"
                  >
                    Filter index
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      navigate({
                        to: "/team",
                        search: { builder: selectedNode.builder!.handle },
                      })
                    }
                    className="cursor-pointer border border-white/[0.18] px-3.5 py-2.5 sm:py-2 text-xs text-white/70 transition-colors hover:border-white/45 hover:text-white"
                  >
                    Builder profile
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedNodeId(null)}
                    className="cursor-pointer border border-white/[0.14] px-3 py-2.5 sm:py-2 text-xs text-white/66 transition-colors hover:border-white/40 hover:text-white"
                  >
                    Close
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </section>
    </div>
  );
}

export function GraphRoute() {
  const { dataset } = useBloodDatasetContext();
  const { stackLayers, loaded: stackLoaded } = useStackLayers();
  const { extra, loaded: buildersLoaded } = useBuildersExtra();
  const fullDataset = useMemo(
    () => ({
      ...dataset,
      builders: hydrateBuildersWithExtra(dataset.builders, extra),
      stackLayers,
    }),
    [dataset, extra, stackLayers],
  );
  if (!stackLoaded || !buildersLoaded) {
    return <div className="min-h-[60vh] bg-black" aria-busy="true" />;
  }
  return <GraphPage dataset={fullDataset} />;
}
