import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Maximize2, Minus, Plus } from "lucide-react";
import type {
  ConstellationGraphData,
  GraphLayoutMode,
  GraphNode,
} from "../lib/graphModel";

interface ConstellationGraphProps {
  graph: ConstellationGraphData;
  layoutMode: GraphLayoutMode;
  visibleNodeIds: Set<string>;
  selectedNodeId: string | null;
  searchHighlightIds: Set<string> | null;
  showAllLabels: boolean;
  onSelectNode: (nodeId: string | null) => void;
  onOpenProject: (slug: string) => void;
}

interface Camera {
  x: number;
  y: number;
  scale: number;
}

interface RenderNodePos {
  x: number;
  y: number;
  tx: number;
  ty: number;
}

const ORBIT_ARC_RADIUS = 612;
const ORBIT_LABEL_RADIUS = 636;
/** Below this width layer names do not fit beside the ring; show their number. */
const SMALL_STAGE = 560;
const SANS = '"Inter", "Helvetica Neue", Arial, sans-serif';

/** Nodes grow slightly in world units when zoomed out, so avatars stay readable. */
function nodeBoost(scale: number): number {
  return Math.max(1, Math.min(1.55, 0.82 / scale));
}

function getBuilderInitials(node: GraphNode): string {
  const source = (node.builder?.name || node.builder?.handle || node.label)
    .replace(/^@/, "")
    .trim();
  const words = source.split(/[\s._-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase() || "BL";
}

export function ConstellationGraph({
  graph,
  layoutMode,
  visibleNodeIds,
  selectedNodeId,
  searchHighlightIds,
  showAllLabels,
  onSelectNode,
  onOpenProject,
}: ConstellationGraphProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [size, setSize] = useState<{ w: number; h: number }>({ w: 960, h: 620 });

  const cameraRef = useRef<Camera>({ x: 0, y: 0, scale: 0.65 });
  const targetCameraRef = useRef<Camera>({ x: 0, y: 0, scale: 0.65 });
  const positionsRef = useRef<Map<string, RenderNodePos>>(new Map());
  const avatarImagesRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const brokenAvatarsRef = useRef<Set<string>>(new Set());
  const scheduleDrawRef = useRef<() => void>(() => {});

  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(
    new Map(),
  );
  const dragRef = useRef<{
    mode: "pan" | "node" | null;
    nodeId?: string;
    startX: number;
    startY: number;
    camStartX: number;
    camStartY: number;
    moved: boolean;
  }>({
    mode: null,
    startX: 0,
    startY: 0,
    camStartX: 0,
    camStartY: 0,
    moved: false,
  });
  const pinchRef = useRef<{
    startDist: number;
    startScale: number;
    anchorWorldX: number;
    anchorWorldY: number;
  } | null>(null);
  const lastClickRef = useRef<{ id: string; at: number } | null>(null);

  // The force layout settles into a disc; stretch it to the stage's own aspect so
  // the constellation fills the frame and horizontal labels get horizontal room.
  const aspect = size.w / Math.max(1, size.h);
  const stretchX =
    layoutMode === "orbit" ? 1 : Math.max(1, Math.min(1.8, aspect * 0.96));
  const stretchY =
    layoutMode === "orbit" ? 1 : Math.max(1, Math.min(1.5, 0.92 / aspect));

  useEffect(() => {
    const posMap = positionsRef.current;
    for (const node of graph.nodes) {
      const tx = layoutMode === "orbit" ? node.orbitX : node.x * stretchX;
      const ty = layoutMode === "orbit" ? node.orbitY : node.y * stretchY;
      const existing = posMap.get(node.id);
      if (existing) {
        existing.tx = tx;
        existing.ty = ty;
      } else {
        posMap.set(node.id, { x: tx, y: ty, tx, ty });
      }
    }
    scheduleDrawRef.current();
  }, [graph, layoutMode, stretchX, stretchY]);

  useEffect(() => {
    for (const node of graph.nodes) {
      if (node.kind !== "builder" || !node.builder?.avatar) continue;
      if (avatarImagesRef.current.has(node.id)) continue;
      const img = new Image();
      img.decoding = "async";
      img.onload = () => {
        scheduleDrawRef.current();
      };
      img.onerror = () => {
        brokenAvatarsRef.current.add(node.id);
        scheduleDrawRef.current();
      };
      img.src = node.builder.avatar;
      avatarImagesRef.current.set(node.id, img);
    }
  }, [graph.nodes]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ w: Math.round(rect.width), h: Math.round(rect.height) });
      }
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitToView = useCallback(() => {
    const visibleNodes = graph.nodes.filter((n) => visibleNodeIds.has(n.id));
    const list = visibleNodes.length > 0 ? visibleNodes : graph.nodes;
    if (list.length === 0) return;

    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of list) {
      const pos = positionsRef.current.get(n.id);
      const x = pos ? pos.tx : layoutMode === "orbit" ? n.orbitX : n.x;
      const y = pos ? pos.ty : layoutMode === "orbit" ? n.orbitY : n.y;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }

    if (layoutMode === "orbit") {
      const visibleLayerIds = new Set<string>();
      for (const n of list) {
        if (n.stackLayerId) visibleLayerIds.add(n.stackLayerId);
      }
      for (const ring of graph.stackRings) {
        if (visibleLayerIds.size > 0 && !visibleLayerIds.has(ring.id)) continue;
        const lx = Math.cos(ring.midAngle) * ORBIT_LABEL_RADIUS;
        const ly = Math.sin(ring.midAngle) * ORBIT_LABEL_RADIUS;
        if (lx < minX) minX = lx;
        if (lx > maxX) maxX = lx;
        if (ly < minY) minY = ly;
        if (ly > maxY) maxY = ly;
      }
    }

    const orbit = layoutMode === "orbit";
    const margin = orbit ? 20 : 90;
    const spanX = Math.max(260, maxX - minX + margin);
    const spanY = Math.max(260, maxY - minY + margin);
    const pad = 0.96;
    // Layer names keep a constant screen size outside the ring, so reserve pixels
    const labelW = orbit ? (size.w < SMALL_STAGE ? 26 : 125) : 0;
    const labelH = orbit ? 14 : 0;
    const scale = Math.min(
      1.35,
      Math.max(0.24, Math.min(
          (size.w * pad - labelW * 2) / spanX,
          (size.h * pad - labelH * 2) / spanY,
        )),
    );

    targetCameraRef.current = {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2,
      scale,
    };
    scheduleDrawRef.current();
  }, [graph.nodes, graph.stackRings, visibleNodeIds, layoutMode, size.w, size.h]);

  useEffect(() => {
    fitToView();
  }, [fitToView]);

  // Selecting a node frames it with its connections; below `lg` the inspector
  // covers the lower part of the stage, so centre on what stays visible.
  useEffect(() => {
    if (!selectedNodeId) return;
    const ids = [selectedNodeId, ...(graph.neighbors.get(selectedNodeId) ?? [])];
    const pts = ids
      .filter((id) => visibleNodeIds.has(id))
      .map((id) => positionsRef.current.get(id))
      .filter((p): p is RenderNodePos => Boolean(p));
    if (pts.length === 0) return;
    const xs = pts.map((p) => p.tx);
    const ys = pts.map((p) => p.ty);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minY = Math.min(...ys);
    const maxY = Math.max(...ys);
    const covered = window.innerWidth < 1024 ? size.h * 0.52 : 0;
    const scale = Math.max(
      0.5,
      Math.min(
        1.15,
        (size.w * 0.86) / (maxX - minX + 220),
        ((size.h - covered) * 0.86) / (maxY - minY + 160),
      ),
    );
    targetCameraRef.current = {
      x: (minX + maxX) / 2,
      y: (minY + maxY) / 2 + covered / 2 / scale,
      scale,
    };
    scheduleDrawRef.current();
  }, [selectedNodeId, graph, visibleNodeIds, stretchX, stretchY, size.w, size.h]);

  const screenToWorld = useCallback(
    (sx: number, sy: number, cam: Camera = cameraRef.current) => ({
      x: (sx - size.w / 2) / cam.scale + cam.x,
      y: (sy - size.h / 2) / cam.scale + cam.y,
    }),
    [size.w, size.h],
  );

  const hitTest = useCallback(
    (sx: number, sy: number): GraphNode | null => {
      const { x, y } = screenToWorld(sx, sy);
      const cam = cameraRef.current;
      const hitPad = Math.max(6, 12 / cam.scale);
      let best: GraphNode | null = null;
      let bestDist = Infinity;

      for (const node of graph.nodes) {
        if (!visibleNodeIds.has(node.id)) continue;
        const pos = positionsRef.current.get(node.id);
        const nx = pos ? pos.x : node.x;
        const ny = pos ? pos.y : node.y;
        const d = Math.hypot(x - nx, y - ny);
        const threshold = node.radius * nodeBoost(cam.scale) + hitPad;
        if (d <= threshold && d < bestDist) {
          best = node;
          bestDist = d;
        }
      }
      return best;
    },
    [graph.nodes, visibleNodeIds, screenToWorld],
  );

  const focusId = hoveredId || selectedNodeId;
  const focusNeighborSet = useMemo(() => {
    if (!focusId) return null;
    const set = new Set<string>([focusId]);
    const neigh = graph.neighbors.get(focusId);
    if (neigh) {
      for (const n of neigh) set.add(n);
    }
    return set;
  }, [focusId, graph.neighbors]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);

    let rafId = 0;
    let disposed = false;

    const drawFrame = () => {
      rafId = 0;
      if (disposed) return;

      const cam = cameraRef.current;
      const tCam = targetCameraRef.current;
      let needsMore = false;

      const camDx = tCam.x - cam.x;
      const camDy = tCam.y - cam.y;
      const camDs = tCam.scale - cam.scale;
      if (
        Math.abs(camDx) < 0.05 &&
        Math.abs(camDy) < 0.05 &&
        Math.abs(camDs) < 0.0005
      ) {
        cam.x = tCam.x;
        cam.y = tCam.y;
        cam.scale = tCam.scale;
      } else {
        cam.x += camDx * 0.18;
        cam.y += camDy * 0.18;
        cam.scale += camDs * 0.18;
        needsMore = true;
      }

      for (const pos of positionsRef.current.values()) {
        const dx = pos.tx - pos.x;
        const dy = pos.ty - pos.y;
        if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) {
          pos.x = pos.tx;
          pos.y = pos.ty;
        } else {
          pos.x += dx * 0.18;
          pos.y += dy * 0.18;
          needsMore = true;
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);

      ctx.fillStyle = "#000000";
      ctx.fillRect(0, 0, size.w, size.h);

      ctx.translate(size.w / 2, size.h / 2);
      ctx.scale(cam.scale, cam.scale);
      ctx.translate(-cam.x, -cam.y);

      const px = 1 / cam.scale;
      const boost = nodeBoost(cam.scale);
      const placed: Array<[number, number, number, number]> = [];

      // Orbit: one labelled arc per stack layer
      if (layoutMode === "orbit") {
        ctx.font = `500 ${12 * px}px ${SANS}`;
        ctx.textBaseline = "middle";
        for (const ring of graph.stackRings) {
          ctx.strokeStyle = "rgba(255, 255, 255, 0.5)";
          ctx.lineWidth = 1.5 * px;
          ctx.beginPath();
          ctx.arc(0, 0, ORBIT_ARC_RADIUS, ring.startAngle, ring.endAngle);
          ctx.stroke();

          const cos = Math.cos(ring.midAngle);
          ctx.textAlign = cos > 0.25 ? "left" : cos < -0.25 ? "right" : "center";
          ctx.fillStyle = "#c6c4c5";
          const text =
            size.w < SMALL_STAGE
              ? ring.index
              : `${ring.index} ${ring.name.split(/[&,]/)[0].trim()}`;
          const lx = cos * ORBIT_LABEL_RADIUS;
          const ly = Math.sin(ring.midAngle) * ORBIT_LABEL_RADIUS;
          ctx.fillText(text, lx, ly);

          // Reserve the space, so node labels never print over a layer name
          const w = ctx.measureText(text).width + 8 * px;
          const x0 = cos > 0.25 ? lx - 4 * px : cos < -0.25 ? lx - w : lx - w / 2;
          placed.push([x0, ly - 9 * px, x0 + w, ly + 9 * px]);
        }
      }

      const highlightedEdges: Array<{
        x1: number;
        y1: number;
        x2: number;
        y2: number;
        weight: number;
        crimson: boolean;
      }> = [];

      for (const edge of graph.edges) {
        if (
          !visibleNodeIds.has(edge.source) ||
          !visibleNodeIds.has(edge.target)
        ) {
          continue;
        }
        const p1 = positionsRef.current.get(edge.source);
        const p2 = positionsRef.current.get(edge.target);
        if (!p1 || !p2) continue;

        const isHighlighted =
          focusId !== null &&
          (edge.source === focusId || edge.target === focusId);

        const isOfficialEdge =
          edge.source === "b:anomalyco" || edge.source.startsWith("pkg:");

        if (isHighlighted) {
          highlightedEdges.push({
            x1: p1.x,
            y1: p1.y,
            x2: p2.x,
            y2: p2.y,
            weight: edge.weight,
            crimson: isOfficialEdge,
          });
          continue;
        }

        const isSearchDimmed =
          searchHighlightIds !== null &&
          !searchHighlightIds.has(edge.source) &&
          !searchHighlightIds.has(edge.target);

        const alpha = focusId ? 0.07 : isSearchDimmed ? 0.05 : 0.3;

        ctx.strokeStyle = isOfficialEdge
          ? `rgba(220, 31, 58, ${focusId ? 0.14 : 0.62})`
          : `rgba(255, 255, 255, ${alpha})`;
        ctx.lineWidth = (0.75 + edge.weight * 0.2) / cam.scale;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.stroke();
      }

      for (const he of highlightedEdges) {
        ctx.strokeStyle = he.crimson
          ? "rgba(220, 31, 58, 0.9)"
          : "rgba(255, 255, 255, 0.72)";
        ctx.lineWidth = Math.min(2.3, 0.95 + he.weight * 0.45) / cam.scale;
        ctx.beginPath();
        ctx.moveTo(he.x1, he.y1);
        ctx.lineTo(he.x2, he.y2);
        ctx.stroke();
      }

      const bodies: Array<{ id: string; x: number; y: number; r: number }> = [];
      const labels: Array<{
        id: string;
        text: string;
        x: number;
        y: number;
        r: number;
        rank: number;
        stars: number;
        strong: boolean;
        color: string;
      }> = [];

      const drawNode = (node: GraphNode) => {
        if (!visibleNodeIds.has(node.id)) return;
        const pos = positionsRef.current.get(node.id);
        if (!pos) return;

        const isFocused = focusId === node.id;
        const isSelected = selectedNodeId === node.id;
        const isNeighbor = focusNeighborSet
          ? focusNeighborSet.has(node.id)
          : true;
        const isSearchMatch =
          searchHighlightIds === null || searchHighlightIds.has(node.id);

        const dimmed =
          (focusId !== null && !isNeighbor) ||
          (focusId === null && !isSearchMatch);

        const alpha = dimmed ? 0.24 : 1;

        const reach = node.radius * boost * (node.kind === "project" ? 1.18 : 1);
        if (!dimmed) bodies.push({ id: node.id, x: pos.x, y: pos.y, r: reach });

        ctx.save();
        ctx.globalAlpha = alpha;

        if (node.kind === "project") {
          const r = node.radius * boost * (isFocused ? 1.24 : 1);
          const isOfficial = Boolean(node.project?.official);
          const isBreakout = node.project?.status === "breakout";

          if (isFocused || isSelected) {
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r + 6 / cam.scale, 0, Math.PI * 2);
            ctx.strokeStyle = isOfficial
              ? "rgba(220, 31, 58, 0.75)"
              : "rgba(255, 255, 255, 0.48)";
            ctx.lineWidth = 1.2 / cam.scale;
            ctx.stroke();
          }

          if (isOfficial || isBreakout) {
            ctx.beginPath();
            ctx.moveTo(pos.x, pos.y - r * 1.18);
            ctx.lineTo(pos.x + r * 1.18, pos.y);
            ctx.lineTo(pos.x, pos.y + r * 1.18);
            ctx.lineTo(pos.x - r * 1.18, pos.y);
            ctx.closePath();
            ctx.fillStyle = isOfficial ? "#dc1f3a" : "#fafafa";
            ctx.fill();
            ctx.strokeStyle = "#000000";
            ctx.lineWidth = 1.2 / cam.scale;
            ctx.stroke();
          } else {
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
            ctx.fillStyle = isFocused
              ? "#ffffff"
              : "#99979a";
            ctx.fill();
          }

          if (
            !dimmed &&
            (node.project?.live?.hasNewRelease ||
              (node.project?.live?.starDelta ?? 0) > 0)
          ) {
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r + 3.5 / cam.scale, 0, Math.PI * 2);
            ctx.strokeStyle = "rgba(220, 31, 58, 0.65)";
            ctx.lineWidth = 1 / cam.scale;
            ctx.stroke();
          }
        } else if (node.kind === "package") {
          const isBloodPkg = node.packageInfo?.source === "Blood";
          const r = node.radius * boost * (isFocused ? 1.15 : 1);

          if (isFocused || isSelected) {
            ctx.beginPath();
            ctx.rect(
              pos.x - r - 4 / cam.scale,
              pos.y - r - 4 / cam.scale,
              (r + 4 / cam.scale) * 2,
              (r + 4 / cam.scale) * 2,
            );
            ctx.strokeStyle = isBloodPkg
              ? "rgba(220, 31, 58, 0.82)"
              : "rgba(255, 255, 255, 0.72)";
            ctx.lineWidth = 1.4 / cam.scale;
            ctx.stroke();
          }

          ctx.fillStyle = isBloodPkg ? "#18080c" : "#141418";
          ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);
          ctx.strokeStyle = isBloodPkg
            ? "#dc1f3a"
            : isFocused || isSelected
              ? "#ffffff"
              : "rgba(255, 255, 255, 0.55)";
          ctx.lineWidth = (isBloodPkg || isFocused ? 1.7 : 1.15) / cam.scale;
          ctx.strokeRect(pos.x - r, pos.y - r, r * 2, r * 2);

          const shortCode = (node.packageInfo?.name || node.label)
            .replace(/^pkg\//, "")
            .split("/")[0]
            .slice(0, 3)
            .toUpperCase();
          ctx.font = `600 ${Math.max(7.5, r * 0.62)}px "IBM Plex Mono", monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = isBloodPkg ? "#f5455e" : "#f8f6f5";
          ctx.fillText(shortCode, pos.x, pos.y + 0.5);
        } else {
          const isAnomalyHub = node.id === "b:anomalyco";
          const r = node.radius * boost * (isFocused ? 1.12 : 1);
          const img = avatarImagesRef.current.get(node.id);
          const isBroken = brokenAvatarsRef.current.has(node.id);

          if (isFocused || isSelected || isAnomalyHub) {
            ctx.beginPath();
            ctx.arc(pos.x, pos.y, r + 5 / cam.scale, 0, Math.PI * 2);
            ctx.strokeStyle = isAnomalyHub
              ? "rgba(220, 31, 58, 0.82)"
              : "rgba(255, 255, 255, 0.72)";
            ctx.lineWidth = (isAnomalyHub ? 1.6 : 1.2) / cam.scale;
            ctx.stroke();
          }

          ctx.save();
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
          ctx.closePath();
          ctx.clip();

          ctx.fillStyle = isAnomalyHub ? "#18080c" : "#141418";
          ctx.fillRect(pos.x - r, pos.y - r, r * 2, r * 2);

          if (!isBroken && img && img.complete && img.naturalWidth > 0) {
            if (!isFocused && !isSelected && !isAnomalyHub) {
              ctx.filter = "grayscale(100%) contrast(1.06)";
            }
            ctx.drawImage(img, pos.x - r, pos.y - r, r * 2, r * 2);
            ctx.filter = "none";
          } else {
            ctx.font = `600 ${Math.max(8, r * 0.78)}px ${SANS}`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = isAnomalyHub
              ? "#f5455e"
              : "#f8f6f5";
            ctx.fillText(getBuilderInitials(node), pos.x, pos.y + 0.5);
          }
          ctx.restore();

          ctx.beginPath();
          ctx.arc(pos.x, pos.y, r, 0, Math.PI * 2);
          ctx.strokeStyle = isAnomalyHub
            ? "#dc1f3a"
            : isFocused || isSelected
              ? "#ffffff"
              : "rgba(255, 255, 255, 0.4)";
          ctx.lineWidth =
            (isAnomalyHub || isFocused || isSelected ? 1.8 : 1.1) / cam.scale;
          ctx.stroke();
        }

        // Lower rank wins when labels compete for the same space.
        const official = Boolean(node.project?.official);
        const stars = node.project?.stars ?? node.builder?.totalStars ?? 0;
        const rank =
          isFocused || isSelected
            ? 0
            : focusId !== null
              ? 1
              : searchHighlightIds !== null
                ? 2
                : node.id === "b:anomalyco"
                  ? 3
                  : node.kind === "package"
                    ? node.degree >= 8
                      ? 3
                      : node.degree >= 4
                        ? 5
                        : 6
                    : official
                      ? 4
                      : node.kind === "builder"
                        ? node.degree >= 2
                          ? 5
                          : 7
                        : 6;
        const wanted =
          rank <= 5 || showAllLabels || stars >= 80 || cam.scale >= 0.95;
        if (wanted && !dimmed) {
          labels.push({
            id: node.id,
            text: node.label,
            x: pos.x,
            y: pos.y,
            r: reach,
            rank,
            stars: node.kind === "package" ? node.degree * 100 : stars,
            strong:
              rank === 0 ||
              node.id === "b:anomalyco" ||
              (node.kind === "package" && node.degree >= 8),
            color:
              rank === 0
                ? "#ffffff"
                : node.id === "b:anomalyco" ||
                    official ||
                    (node.kind === "package" &&
                      node.packageInfo?.source === "Blood")
                  ? "#f5455e"
                  : node.kind === "builder" || node.kind === "package"
                    ? "#f8f6f5"
                    : "#c6c4c5",
          });
        }

        ctx.restore();
      };

      for (const n of graph.nodes) {
        if (n.kind === "project") drawNode(n);
      }
      for (const n of graph.nodes) {
        if (n.kind === "builder" || n.kind === "package") drawNode(n);
      }

      // Labels hold a constant 12px on screen and are placed by rank. Each tries
      // below, above, right, then left of its node; one that would collide with a
      // label, leave the stage or cover another node waits for a closer zoom.
      labels.sort((a, b) => a.rank - b.rank || b.stars - a.stars);
      const stageL = cam.x - (size.w / 2) * px;
      const stageR = cam.x + (size.w / 2) * px;
      const lineH = 14 * px;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.lineJoin = "round";
      for (const l of labels) {
        ctx.font = `${l.strong ? 600 : 500} ${12 * px}px ${SANS}`;
        const half = ctx.measureText(l.text).width / 2 + 3 * px;
        const cx = Math.min(stageR - half, Math.max(stageL + half, l.x));
        const gap = 5 * px;
        const spots: Array<[number, number]> = [
          [cx, l.y + l.r + gap],
          [cx, l.y - l.r - gap - lineH],
          [l.x + l.r + gap + half, l.y - lineH / 2],
          [l.x - l.r - gap - half, l.y - lineH / 2],
        ];
        let best: { x: number; y: number; hits: number; near: number } | null =
          null;
        for (const [x, y] of spots) {
          const x0 = x - half;
          const x1 = x + half;
          const y1 = y + lineH;
          if (x0 < stageL - px || x1 > stageR + px) continue;
          if (
            placed.some((o) => x0 < o[2] && x1 > o[0] && y < o[3] && y1 > o[1])
          ) {
            continue;
          }
          let hits = 0;
          let near = 0;
          for (const b of bodies) {
            if (b.id === l.id) continue;
            const dx = b.x - Math.max(x0, Math.min(x1, b.x));
            const dy = b.y - Math.max(y, Math.min(y1, b.y));
            const d = Math.hypot(dx, dy) - b.r;
            if (d < 0) hits++;
            else if (d < 4 * px) near++;
          }
          if (!best || hits * 10 + near < best.hits * 10 + best.near) {
            best = { x, y, hits, near };
          }
          if (hits + near === 0) break;
        }
        // The hub and anything in focus are always named, even in a crowd. Official
        // repos may sit close to a neighbour; for the rest that reads as ambiguous.
        if (!best || (best.hits > 0 && l.rank > 3)) continue;
        if (best.near > 0 && l.rank > 4) continue;
        placed.push([best.x - half, best.y, best.x + half, best.y + lineH]);
        if (best.hits > 0) {
          // A halo is not enough over a solid node, so back the text fully
          ctx.fillStyle = "#000000";
          ctx.fillRect(best.x - half, best.y - px, half * 2, lineH + px);
        }
        ctx.strokeStyle = "rgba(0, 0, 0, 0.88)";
        ctx.lineWidth = 4 * px;
        ctx.strokeText(l.text, best.x, best.y);
        ctx.fillStyle = l.color;
        ctx.fillText(l.text, best.x, best.y);
      }

      ctx.restore();

      if (needsMore && !disposed) {
        rafId = requestAnimationFrame(drawFrame);
      }
    };

    const scheduleDraw = () => {
      if (disposed || rafId !== 0) return;
      rafId = requestAnimationFrame(drawFrame);
    };

    scheduleDrawRef.current = scheduleDraw;
    scheduleDraw();

    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!disposed) scheduleDraw();
      });
    }

    return () => {
      disposed = true;
      if (rafId !== 0) cancelAnimationFrame(rafId);
    };
  }, [
    graph,
    layoutMode,
    visibleNodeIds,
    selectedNodeId,
    hoveredId,
    focusId,
    focusNeighborSet,
    searchHighlightIds,
    showAllLabels,
    size.w,
    size.h,
  ]);

  const handleWheel = useCallback(
    (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvasRef.current!.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      const before = screenToWorld(sx, sy);

      const factor = e.deltaY < 0 ? 1.14 : 0.88;
      const nextScale = Math.min(
        3.2,
        Math.max(0.22, targetCameraRef.current.scale * factor),
      );
      targetCameraRef.current = {
        scale: nextScale,
        x: before.x - (sx - size.w / 2) / nextScale,
        y: before.y - (sy - size.h / 2) / nextScale,
      };
      scheduleDrawRef.current();
    },
    [screenToWorld, size.w, size.h],
  );

  // React registers wheel listeners as passive, so preventDefault only works
  // from a native listener; without it the page scrolls while the graph zooms.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener("wheel", handleWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", handleWheel);
  }, [handleWheel]);

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if capture is unsupported on synthetic pointer events
      }

      activePointersRef.current.set(e.pointerId, { x: sx, y: sy });

      if (activePointersRef.current.size >= 2) {
        // Cancel single-finger drag/pan and begin midpoint-anchored pinch zoom
        dragRef.current.mode = null;
        dragRef.current.nodeId = undefined;
        dragRef.current.moved = true;

        const pts = Array.from(activePointersRef.current.values());
        const a = pts[0]!;
        const b = pts[1]!;
        const startDist = Math.max(10, Math.hypot(b.x - a.x, b.y - a.y));
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const anchor = screenToWorld(mx, my, targetCameraRef.current);

        pinchRef.current = {
          startDist,
          startScale: targetCameraRef.current.scale,
          anchorWorldX: anchor.x,
          anchorWorldY: anchor.y,
        };
        scheduleDrawRef.current();
        return;
      }

      const hit = hitTest(sx, sy);
      if (hit) {
        dragRef.current = {
          mode: "node",
          nodeId: hit.id,
          startX: sx,
          startY: sy,
          camStartX: targetCameraRef.current.x,
          camStartY: targetCameraRef.current.y,
          moved: false,
        };
      } else {
        dragRef.current = {
          mode: "pan",
          startX: sx,
          startY: sy,
          camStartX: targetCameraRef.current.x,
          camStartY: targetCameraRef.current.y,
          moved: false,
        };
      }
      scheduleDrawRef.current();
    },
    [hitTest, screenToWorld],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      if (activePointersRef.current.has(e.pointerId)) {
        activePointersRef.current.set(e.pointerId, { x: sx, y: sy });
      }

      if (activePointersRef.current.size >= 2 && pinchRef.current) {
        const pts = Array.from(activePointersRef.current.values());
        const a = pts[0]!;
        const b = pts[1]!;
        const dist = Math.hypot(b.x - a.x, b.y - a.y);
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const ratio = dist / Math.max(10, pinchRef.current.startDist);
        const nextScale = Math.min(
          3.2,
          Math.max(0.22, pinchRef.current.startScale * ratio),
        );
        targetCameraRef.current = {
          scale: nextScale,
          x: pinchRef.current.anchorWorldX - (mx - size.w / 2) / nextScale,
          y: pinchRef.current.anchorWorldY - (my - size.h / 2) / nextScale,
        };
        scheduleDrawRef.current();
        return;
      }

      const drag = dragRef.current;

      if (drag.mode === "pan") {
        const dx = sx - drag.startX;
        const dy = sy - drag.startY;
        if (Math.hypot(dx, dy) > 4) drag.moved = true;
        const cam = targetCameraRef.current;
        targetCameraRef.current = {
          ...cam,
          x: drag.camStartX - dx / cam.scale,
          y: drag.camStartY - dy / cam.scale,
        };
        scheduleDrawRef.current();
        return;
      }

      if (drag.mode === "node" && drag.nodeId) {
        const dx = sx - drag.startX;
        const dy = sy - drag.startY;
        if (Math.hypot(dx, dy) > 5) {
          drag.moved = true;
          const world = screenToWorld(sx, sy);
          const pos = positionsRef.current.get(drag.nodeId);
          if (pos) {
            pos.tx = world.x;
            pos.ty = world.y;
          }
          scheduleDrawRef.current();
        }
        return;
      }

      if (e.pointerType !== "touch") {
        const hit = hitTest(sx, sy);
        const nextId = hit ? hit.id : null;
        setHoveredId((prev) => (prev === nextId ? prev : nextId));
      }
    },
    [hitTest, screenToWorld, size.w, size.h],
  );

  const handlePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const drag = dragRef.current;
      const rect = e.currentTarget.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;

      activePointersRef.current.delete(e.pointerId);
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
      } catch {
        // Ignore if not captured
      }

      if (pinchRef.current) {
        if (activePointersRef.current.size < 2) {
          pinchRef.current = null;
        }
        // Prevent 2->1 finger lift from causing a stray click or jump
        dragRef.current.mode = null;
        dragRef.current.nodeId = undefined;
        dragRef.current.moved = true;
        scheduleDrawRef.current();
        return;
      }

      if (
        e.type === "pointerup" &&
        !drag.moved &&
        activePointersRef.current.size === 0
      ) {
        const hit = hitTest(sx, sy);
        if (hit) {
          const now = Date.now();
          if (
            hit.kind === "project" &&
            hit.project &&
            lastClickRef.current &&
            lastClickRef.current.id === hit.id &&
            now - lastClickRef.current.at < 360
          ) {
            onOpenProject(hit.project.slug);
          } else {
            onSelectNode(hit.id === selectedNodeId ? null : hit.id);
          }
          lastClickRef.current = { id: hit.id, at: now };
        } else {
          onSelectNode(null);
        }
      }

      dragRef.current.mode = null;
      dragRef.current.nodeId = undefined;
      scheduleDrawRef.current();
    },
    [hitTest, onOpenProject, onSelectNode, selectedNodeId],
  );

  const zoomBy = (mult: number) => {
    targetCameraRef.current = {
      ...targetCameraRef.current,
      scale: Math.min(
        3.2,
        Math.max(0.22, targetCameraRef.current.scale * mult),
      ),
    };
    scheduleDrawRef.current();
  };

  const zoomButton =
    "flex h-11 w-11 cursor-pointer items-center justify-center text-ink-2 transition-colors hover:bg-white/[0.08] hover:text-ink sm:pointer-fine:h-9 sm:pointer-fine:w-9";

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-black select-none"
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label="Constellation of Blood builders and the repositories they work on"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={() => setHoveredId(null)}
        className={`h-full w-full touch-none ${
          hoveredId ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
        }`}
      />

      <div className="absolute top-0 right-0 flex border-b border-l border-rule bg-black">
        <button
          type="button"
          onClick={() => zoomBy(1.25)}
          aria-label="Zoom in"
          title="Zoom in"
          className={zoomButton}
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(0.8)}
          aria-label="Zoom out"
          title="Zoom out"
          className={zoomButton}
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={fitToView}
          aria-label="Fit graph to view"
          title="Fit graph to view"
          className={zoomButton}
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
