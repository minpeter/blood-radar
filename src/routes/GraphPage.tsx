import { useCallback, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryStates } from "nuqs";
import { ArrowUpRight, X } from "lucide-react";
import { BuilderAvatar } from "../components/BuilderAvatar";
import { ConstellationGraph } from "../components/ConstellationGraph";
import { Masthead } from "../components/Masthead";
import { MinimalSelect } from "../components/MinimalSelect";
import { SearchField } from "../components/SearchField";
import { useBloodDatasetContext } from "../data/bloodDatasetContext";
import {
  hydrateBuildersWithExtra,
  useBuildersExtra,
  useDossiers,
  useStackLayers,
} from "../data/catalogClient";
import type { BloodDataset, ProjectDossierMap } from "../data/types";
import {
  CATEGORIES,
  formatLoc,
  formatNumber,
  formatReleaseTag,
} from "../lib/format";
import {
  buildConstellationGraph,
  buildDependencyGraph,
  type GraphLayoutMode,
  type GraphLensMode,
  type GraphNode,
} from "../lib/graphModel";
import { useProductNav } from "../lib/productNavContext";
import { graphParsers } from "../lib/urlState";

interface GraphPageProps {
  dataset: BloodDataset;
  dossiers?: ProjectDossierMap;
}

export function GraphPage({ dataset, dossiers = {} }: GraphPageProps) {
  const navigate = useNavigate();
  const { openProduct, isOverlayOpen } = useProductNav();
  const searchRef = useRef<HTMLInputElement | null>(null);

  const [graphState, setGraphState] = useQueryStates(graphParsers, {
    clearOnDefault: true,
  });

  const lensMode: GraphLensMode = graphState.lens;
  const layoutMode: GraphLayoutMode = graphState.mode;
  const categoryFilter = graphState.cat;
  const layerFilter = graphState.layer;
  const officialOnly = graphState.officialOnly;
  const showAllLabels = graphState.labels;
  const searchQuery = graphState.q;
  const selectedNodeId = graphState.node;

  const setLensMode = useCallback(
    (lens: GraphLensMode) => void setGraphState({ lens, node: null }),
    [setGraphState],
  );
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

  const graph = useMemo(
    () =>
      lensMode === "deps"
        ? buildDependencyGraph(dataset, dossiers)
        : buildConstellationGraph(dataset),
    [dataset, dossiers, lensMode],
  );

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
      if (node.kind !== "builder" && node.kind !== "package") continue;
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
          : n.kind === "package"
            ? `${n.packageInfo?.name} ${n.packageInfo?.source} ${n.sublabel}`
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
    let hubs = 0;
    let projects = 0;
    let edges = 0;
    for (const id of visibleNodeIds) {
      const n = graph.nodeById.get(id);
      if (n?.kind === "builder" || n?.kind === "package") hubs++;
      else if (n?.kind === "project") projects++;
    }
    for (const e of graph.edges) {
      if (visibleNodeIds.has(e.source) && visibleNodeIds.has(e.target)) edges++;
    }
    return { hubs, projects, edges };
  }, [graph, visibleNodeIds]);

  const mostConnected = useMemo(
    () =>
      graph.nodes
        .filter(
          (n) =>
            (lensMode === "deps" ? n.kind === "package" : n.kind === "builder") &&
            visibleNodeIds.has(n.id),
        )
        .sort((a, b) => b.degree - a.degree)
        .slice(0, 12),
    [graph.nodes, visibleNodeIds, lensMode],
  );

  const hasFilters =
    categoryFilter !== "all" ||
    layerFilter !== "all" ||
    officialOnly ||
    searchQuery.trim() !== "";

  const project =
    selectedNode?.kind === "project" ? selectedNode.project : undefined;
  const builder =
    selectedNode?.kind === "builder" ? selectedNode.builder : undefined;
  const pkgInfo =
    selectedNode?.kind === "package" ? selectedNode.packageInfo : undefined;

  return (
    <div className="animate-view-enter mx-auto max-w-[1380px] px-5 pb-16 sm:px-8">
      <Masthead
        title="Constellation."
        lead={
          lensMode === "deps"
            ? "Real package.blood dependency graph"
            : "Builder × project constellation"
        }
        meta={
          lensMode === "deps"
            ? `${visibleCounts.hubs} packages, ${visibleCounts.projects} projects, ${visibleCounts.edges} declared deps`
            : `${visibleCounts.hubs} builders, ${visibleCounts.projects} projects, ${visibleCounts.edges} links`
        }
      >
        {lensMode === "deps"
          ? "First-party pkg/* modules (.Blood) and cross-repo .Git dependencies harvested directly from workspace.blood and package.blood manifests."
          : "Tap or hover any builder or repository to isolate connections. Open any project dossier from the inspector or double-click."}
      </Masthead>

      <section className="grid items-center gap-x-12 border-t border-rule py-2 lg:py-0 lg:grid-cols-[minmax(0,1fr)_auto]">
        <SearchField
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={
            lensMode === "deps"
              ? "Highlight pkg/http, repo, or dep..."
              : "Highlight builder or repo..."
          }
          clearLabel="Clear highlight search"
          inputRef={searchRef}
        />

        <div className="flex flex-wrap items-center gap-x-5 pt-1 lg:pt-0">
          <div className="segmented my-1">
            <button
              type="button"
              aria-pressed={lensMode === "builders"}
              onClick={() => setLensMode("builders")}
              className="ctl"
            >
              Builders
            </button>
            <button
              type="button"
              aria-pressed={lensMode === "deps"}
              onClick={() => setLensMode("deps")}
              className="ctl"
            >
              Dependencies
            </button>
          </div>
          <MinimalSelect
            ariaLabel="Filter by stack layer"
            value={layerFilter}
            onChange={setLayerFilter}
            menuWidthClass="w-72"
            options={[
              {
                value: "all",
                label: "All stack layers",
                meta: String(dataset.stackLayers.length),
              },
              ...dataset.stackLayers.map((l) => ({
                value: l.id,
                label: `${l.index} ${l.name}`,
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
            aria-pressed={officialOnly}
            onClick={() => setOfficialOnly((v) => !v)}
            className="ctl"
          >
            Official core
          </button>
          <button
            type="button"
            aria-pressed={showAllLabels}
            onClick={() => setShowAllLabels((v) => !v)}
            title="Show every label that fits at this zoom"
            className="ctl"
          >
            All labels
          </button>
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
              className="ctl underline decoration-ink-3 underline-offset-4"
            >
              Reset
            </button>
          )}
          <div className="segmented my-1">
            <button
              type="button"
              aria-pressed={layoutMode === "constellation"}
              onClick={() => setLayoutMode("constellation")}
              className="ctl"
            >
              Constellation
            </button>
            <button
              type="button"
              aria-pressed={layoutMode === "orbit"}
              onClick={() => setLayoutMode("orbit")}
              className="ctl"
            >
              Stack orbit
            </button>
          </div>
        </div>
      </section>

      <section className="relative grid h-[68svh] max-h-[860px] min-h-[440px] border border-rule lg:h-[74svh] lg:min-h-[560px] lg:grid-cols-[minmax(0,1fr)_336px]">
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

        {/* Inspector: docked beside the stage on desktop, over its foot when a node is picked on smaller screens */}
        <aside
          aria-label="Graph inspector"
          className={`overflow-y-auto border-rule bg-plate p-5 lg:static lg:block lg:max-h-none lg:border-t-0 lg:border-l ${
            selectedNode
              ? "absolute inset-x-0 bottom-0 max-h-[52%] border-t"
              : "hidden"
          }`}
        >
          {project ? (
            <>
              <InspectorHead
                eyebrow={project.category}
                official={Boolean(project.official)}
                onClose={() => setSelectedNodeId(null)}
              />
              <h2 className="blood-heading mt-1 text-[28px] [overflow-wrap:anywhere] text-ink lg:mt-3">
                {project.name}
              </h2>
              <p className="mt-2 text-[15px] leading-[1.5] text-ink-2">
                {project.tagline}
              </p>
              <p className="mt-3 flex flex-wrap gap-x-4 text-[13px] text-ink-2 tabular-nums">
                {project.stars > 0 && (
                  <span>
                    {formatNumber(project.stars)}
                    <span className="star ml-0.5">★</span>
                  </span>
                )}
                {project.bloodLoc ? (
                  <span>{formatLoc(project.bloodLoc)}</span>
                ) : null}
                {formatReleaseTag(project.latestRelease) && (
                  <span className="font-mono-tech text-xs leading-5">
                    {formatReleaseTag(project.latestRelease)}
                  </span>
                )}
              </p>
              <button
                type="button"
                onClick={() => openProduct(project.slug)}
                className="btn btn-blood mt-5"
              >
                Open dossier
                <ArrowUpRight className="h-3.5 w-3.5" />
              </button>
            </>
          ) : builder ? (
            <>
              <InspectorHead
                eyebrow={`@${builder.handle}`}
                mono
                onClose={() => setSelectedNodeId(null)}
              />
              <div className="mt-1 flex items-center gap-3.5 lg:mt-3">
                <BuilderAvatar
                  src={builder.avatar}
                  name={builder.name}
                  handle={builder.handle}
                  rounded="none"
                  className="h-14 w-14"
                  alt=""
                />
                <h2 className="blood-heading min-w-0 text-[26px] [overflow-wrap:anywhere] text-ink">
                  {builder.name}
                </h2>
              </div>
              <p className="mt-3 text-[13px] text-ink-3">{builder.role}</p>
              <p className="mt-1 text-[15px] leading-[1.5] text-ink-2">
                {builder.bio}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate({ to: "/", search: { builder: builder.handle } })
                  }
                  className="btn btn-blood"
                >
                  Filter index
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate({
                      to: "/team",
                      search: { builder: builder.handle },
                    })
                  }
                  className="btn"
                >
                  Builder profile
                </button>
              </div>
            </>
          ) : pkgInfo ? (
            <>
              <InspectorHead
                eyebrow={
                  pkgInfo.source === "Blood"
                    ? "Official .Blood pkg/"
                    : "External .Git dependency"
                }
                official={pkgInfo.source === "Blood"}
                onClose={() => setSelectedNodeId(null)}
              />
              <h2 className="blood-heading font-mono-tech mt-2 text-[24px] [overflow-wrap:anywhere] text-ink">
                {pkgInfo.name}
              </h2>
              <p className="mt-2 text-[14px] leading-[1.5] text-ink-2">
                Declared in{" "}
                <strong className="font-semibold text-ink tabular-nums">
                  {pkgInfo.dependents}
                </strong>{" "}
                curated{" "}
                {pkgInfo.dependents === 1 ? "repository" : "repositories"} via{" "}
                <code className="font-mono-tech text-xs">package.blood</code>.
              </p>
              {pkgInfo.url && (
                <a
                  href={pkgInfo.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-blood mt-5"
                >
                  Inspect source
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
            </>
          ) : (
            <>
              <h2 className="blood-heading text-[18px] text-ink">
                {lensMode === "deps" ? "Top packages" : "Most connected"}
              </h2>
              <p className="mt-1 text-[13px] leading-[1.45] text-ink-3">
                {lensMode === "deps"
                  ? "Pick a package hub here, or any node on the stage."
                  : "Pick a builder here, or any node on the stage."}
              </p>
              <NodeList
                nodes={mostConnected}
                onSelect={setSelectedNodeId}
                meta={(n) => `${n.degree} repos`}
              />
            </>
          )}

          {selectedNode && selectedConnections.length > 0 && (
            <div className="mt-6">
              <h3 className="label text-ink-3">
                {builder || pkgInfo
                  ? "Connected repos"
                  : lensMode === "deps"
                    ? "Declared packages"
                    : "Builders"}
                <span className="ml-2 tabular-nums">
                  {selectedConnections.length}
                </span>
              </h3>
              <NodeList
                nodes={selectedConnections}
                onSelect={setSelectedNodeId}
                meta={(n) =>
                  n.project
                    ? n.project.stars > 0
                      ? `${formatNumber(n.project.stars)}★`
                      : ""
                    : n.degree > 1
                      ? `${n.degree} repos`
                      : ""
                }
              />
            </div>
          )}
        </aside>
      </section>

      {/* Key */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 pt-3.5 text-[13px] text-ink-2">
        {lensMode === "deps" ? (
          <>
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-3 border border-blood bg-[#18080c]" />
              First-party pkg/* (.Blood)
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-3 w-3 border border-ink-2 bg-[#141418]" />
              External .Git dep
            </span>
          </>
        ) : (
          <span className="inline-flex items-center gap-2">
            <span className="h-3 w-3 rounded-full border border-ink-2 bg-[#3d3b3f]" />
            Builder
          </span>
        )}
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rotate-45 bg-blood" />
          Official Core
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rotate-45 bg-ink" />
          Breakout
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-ink-3" />
          Community
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="h-3 w-3 rounded-full border border-blood-lit" />
          New stars or release
        </span>
        <span className="text-ink-3 lg:ml-auto">
          Drag to pan,{" "}
          <span className="pointer-coarse:hidden">scroll to zoom</span>
          <span className="hidden pointer-coarse:inline">pinch to zoom</span>
        </span>
      </div>
    </div>
  );
}

function InspectorHead({
  eyebrow,
  official,
  mono,
  onClose,
}: {
  eyebrow: string;
  official?: boolean;
  mono?: boolean;
  onClose: () => void;
}) {
  return (
    <div className="-mt-2 -mr-3 flex items-center justify-between gap-3">
      <span
        className={`truncate ${mono ? "font-mono-tech text-xs" : "label"} ${
          official ? "text-blood-lit" : "text-ink-2"
        }`}
      >
        {eyebrow}
      </span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Close inspector"
        className="flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center text-ink-3 transition-colors hover:text-ink"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}

function NodeList({
  nodes,
  onSelect,
  meta,
}: {
  nodes: GraphNode[];
  onSelect: (id: string) => void;
  meta: (node: GraphNode) => string;
}) {
  return (
    <ul className="mt-2 border-t border-rule">
      {nodes.map((n) => (
        <li key={n.id} className="border-b border-rule-2">
          <button
            type="button"
            onClick={() => onSelect(n.id)}
            className="group flex min-h-11 w-full cursor-pointer items-center gap-3 text-left text-[13px] text-ink transition-colors hover:text-blood-lit lg:pointer-fine:min-h-9"
          >
            {n.builder && (
              <BuilderAvatar
                src={n.builder.avatar}
                name={n.builder.name}
                handle={n.builder.handle}
                className="portrait-mono h-5 w-5"
                alt=""
              />
            )}
            <span className="min-w-0 flex-1 truncate">
              {n.builder ? n.builder.name : n.label}
            </span>
            <span className="text-ink-3 tabular-nums">{meta(n)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

export function GraphRoute() {
  const { dataset } = useBloodDatasetContext();
  const { stackLayers, loaded: stackLoaded } = useStackLayers();
  const { extra, loaded: buildersLoaded } = useBuildersExtra();
  const { dossiers } = useDossiers(true);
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
  return <GraphPage dataset={fullDataset} dossiers={dossiers} />;
}
