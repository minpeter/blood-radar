import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Info, Maximize2, Minus, Plus, RotateCcw, X } from "lucide-react";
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

const ORBIT_LABEL_RADIUS = 695;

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
  const [mobileLegendOpen, setMobileLegendOpen] = useState(false);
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

  useEffect(() => {
    const posMap = positionsRef.current;
    for (const node of graph.nodes) {
      const tx = layoutMode === "orbit" ? node.orbitX : node.x;
      const ty = layoutMode === "orbit" ? node.orbitY : node.y;
      const existing = posMap.get(node.id);
      if (existing) {
        existing.tx = tx;
        existing.ty = ty;
      } else {
        posMap.set(node.id, { x: tx, y: ty, tx, ty });
      }
    }
    scheduleDrawRef.current();
  }, [graph, layoutMode]);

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
        const lx = Math.cos(ring.midAngle) * (ORBIT_LABEL_RADIUS + 40);
        const ly = Math.sin(ring.midAngle) * (ORBIT_LABEL_RADIUS + 20);
        if (lx < minX) minX = lx;
        if (lx > maxX) maxX = lx;
        if (ly < minY) minY = ly;
        if (ly > maxY) maxY = ly;
      }
    }

    const spanX = Math.max(260, maxX - minX + 200);
    const spanY = Math.max(260, maxY - minY + 200);
    const pad = size.w < 640 ? 0.86 : 0.9;
    const scale = Math.min(
      1.35,
      Math.max(0.24, Math.min((size.w * pad) / spanX, (size.h * pad) / spanY)),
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
        const threshold = node.radius + hitPad;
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

      // Architectural coordinate grid
      const gridStep = Math.max(36, Math.round(72 * cam.scale));
      const offX =
        (((size.w / 2 - cam.x * cam.scale) % gridStep) + gridStep) % gridStep;
      const offY =
        (((size.h / 2 - cam.y * cam.scale) % gridStep) + gridStep) % gridStep;

      ctx.strokeStyle = "rgba(255, 255, 255, 0.032)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let gx = offX; gx < size.w; gx += gridStep) {
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, size.h);
      }
      for (let gy = offY; gy < size.h; gy += gridStep) {
        ctx.moveTo(0, gy);
        ctx.lineTo(size.w, gy);
      }
      ctx.stroke();

      ctx.translate(size.w / 2, size.h / 2);
      ctx.scale(cam.scale, cam.scale);
      ctx.translate(-cam.x, -cam.y);

      if (layoutMode === "orbit") {
        ctx.save();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
        ctx.lineWidth = 1 / cam.scale;
        ctx.setLineDash([4 / cam.scale, 6 / cam.scale]);
        for (const r of [240, 505, 570]) {
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.setLineDash([]);

        const labelFontSize =
          10.5 / Math.max(0.52, Math.min(1.1, cam.scale));
        ctx.font = `500 ${labelFontSize}px "IBM Plex Mono", monospace`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const padX = 7 / Math.max(0.52, Math.min(1.1, cam.scale));
        const padY = 4 / Math.max(0.52, Math.min(1.1, cam.scale));

        for (const ring of graph.stackRings) {
          const lx = Math.cos(ring.midAngle) * ORBIT_LABEL_RADIUS;
          const ly = Math.sin(ring.midAngle) * ORBIT_LABEL_RADIUS;
          const label = `${ring.index} · ${ring.name.split(/[&,]/)[0].trim().toUpperCase()}`;
          const m = ctx.measureText(label);
          const bw = m.width + padX * 2;
          const bh = labelFontSize + padY * 2;

          ctx.fillStyle = "rgba(0, 0, 0, 0.86)";
          ctx.fillRect(lx - bw / 2, ly - bh / 2, bw, bh);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
          ctx.lineWidth = 0.8 / cam.scale;
          ctx.strokeRect(lx - bw / 2, ly - bh / 2, bw, bh);

          ctx.fillStyle = "rgba(255, 255, 255, 0.62)";
          ctx.fillText(label, lx, ly);
        }
        ctx.restore();
      } else {
        ctx.save();
        ctx.strokeStyle = "rgba(220, 31, 58, 0.14)";
        ctx.lineWidth = 1 / cam.scale;
        ctx.beginPath();
        ctx.arc(0, 0, 210, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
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

        const isOfficialEdge = edge.source === "b:anomalyco";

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

        const alpha = focusId ? 0.025 : isSearchDimmed ? 0.02 : 0.11;

        ctx.strokeStyle = isOfficialEdge
          ? `rgba(220, 31, 58, ${focusId ? 0.05 : 0.24})`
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

        const alpha = dimmed ? 0.1 : 1;

        ctx.save();
        ctx.globalAlpha = alpha;

        if (node.kind === "project") {
          const r = node.radius * (isFocused ? 1.24 : 1);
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
              : "rgba(255, 255, 255, 0.56)";
            ctx.fill();
            ctx.strokeStyle = "rgba(255, 255, 255, 0.82)";
            ctx.lineWidth = 0.8 / cam.scale;
            ctx.stroke();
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
        } else {
          const isAnomalyHub = node.id === "b:anomalyco";
          const r = node.radius * (isFocused ? 1.12 : 1);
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
            ctx.font = `600 ${Math.max(8, r * 0.78)}px "IBM Plex Mono", monospace`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillStyle = isAnomalyHub
              ? "#ff7083"
              : "rgba(255, 255, 255, 0.82)";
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

        const shouldLabel =
          isFocused ||
          isSelected ||
          (focusId !== null && isNeighbor) ||
          (searchHighlightIds !== null && isSearchMatch) ||
          showAllLabels ||
          node.id === "b:anomalyco" ||
          (node.kind === "builder" && (node.degree >= 2 || cam.scale >= 0.95)) ||
          (node.kind === "project" &&
            (node.project?.official ||
              (node.project?.stars ?? 0) >= 80 ||
              cam.scale >= 1.1));

        if (shouldLabel && !dimmed) {
          const fontSize =
            (node.kind === "builder" ? 10.5 : 10) /
            Math.max(0.65, Math.min(1.25, cam.scale));
          ctx.font = `${isFocused || isSelected || node.id === "b:anomalyco" ? "600" : "400"} ${fontSize}px "IBM Plex Mono", monospace`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          const labelY = pos.y + node.radius + 5 / cam.scale;
          const text = node.label;

          const metrics = ctx.measureText(text);
          const padX = 3.5 / cam.scale;
          const padY = 1.5 / cam.scale;
          ctx.fillStyle = "rgba(0, 0, 0, 0.82)";
          ctx.fillRect(
            pos.x - metrics.width / 2 - padX,
            labelY - padY,
            metrics.width + padX * 2,
            fontSize + padY * 2,
          );

          ctx.fillStyle =
            isFocused || isSelected
              ? "#ffffff"
              : node.id === "b:anomalyco" || node.project?.official
                ? "#ff7083"
                : node.kind === "builder"
                  ? "rgba(255, 255, 255, 0.86)"
                  : "rgba(255, 255, 255, 0.68)";
          ctx.fillText(text, pos.x, labelY);
        }

        ctx.restore();
      };

      for (const n of graph.nodes) {
        if (n.kind === "project") drawNode(n);
      }
      for (const n of graph.nodes) {
        if (n.kind === "builder") drawNode(n);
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
    (e: React.WheelEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      const rect = e.currentTarget.getBoundingClientRect();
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

  return (
    <div
      ref={containerRef}
      className="relative h-[56vh] min-h-[360px] sm:h-[64vh] sm:min-h-[480px] max-h-[820px] w-full overflow-hidden border border-white/[0.12] bg-black select-none"
    >
      <canvas
        ref={canvasRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
        onPointerLeave={() => setHoveredId(null)}
        className={`h-full w-full touch-none ${
          hoveredId ? "cursor-pointer" : "cursor-grab active:cursor-grabbing"
        }`}
      />

      {/* Minimal zoom & reset control rail */}
      <div className="absolute top-3 right-3 flex flex-col border border-white/[0.14] bg-black/85 backdrop-blur-md">
        <button
          type="button"
          onClick={() => zoomBy(1.25)}
          aria-label="Zoom in"
          title="Zoom in"
          className="flex h-10 w-10 sm:h-8 sm:w-8 cursor-pointer items-center justify-center border-b border-white/[0.08] text-white/66 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(0.8)}
          aria-label="Zoom out"
          title="Zoom out"
          className="flex h-10 w-10 sm:h-8 sm:w-8 cursor-pointer items-center justify-center border-b border-white/[0.08] text-white/66 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={fitToView}
          aria-label="Fit graph to view"
          title="Reset & fit view"
          className="flex h-10 w-10 sm:h-8 sm:w-8 cursor-pointer items-center justify-center text-white/66 transition-colors hover:bg-white/[0.06] hover:text-white"
        >
          {selectedNodeId ? (
            <RotateCcw className="h-3.5 w-3.5" />
          ) : (
            <Maximize2 className="h-3.5 w-3.5" />
          )}
        </button>
      </div>

      {/* Desktop legend top-left */}
      <div className="pointer-events-none absolute top-3 left-3 hidden sm:flex items-center gap-4 border border-white/[0.1] bg-black/80 px-3 py-1.5 font-mono-tech text-[10px] text-white/66 backdrop-blur-md">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full border border-white/60 bg-white/15" />
          Builder
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rotate-45 bg-[#dc1f3a]" />
          Official Core
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rotate-45 bg-white" />
          Breakout
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-white/55" />
          Community
        </span>
        <span className="text-white/58">· Drag to pan · Scroll to zoom</span>
      </div>

      {/* Compact mobile legend toggle pill (bottom-left) */}
      <div className="absolute bottom-3 left-3 sm:hidden">
        {mobileLegendOpen && (
          <div className="mb-2 flex flex-col gap-1.5 border border-white/[0.14] bg-black/92 px-3 py-2.5 font-mono-tech text-[10px] text-white/74 backdrop-blur-md">
            <span className="inline-flex items-center gap-2">
              <span className="h-2.5 w-2.5 rounded-full border border-white/60 bg-white/15" />
              Builder
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rotate-45 bg-[#dc1f3a]" />
              Official Core
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rotate-45 bg-white" />
              Breakout
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="h-2 w-2 rounded-full bg-white/55" />
              Community
            </span>
            <span className="pt-1 text-[9.5px] text-white/54">
              Pinch to zoom · Drag to pan · Tap node
            </span>
          </div>
        )}
        <button
          type="button"
          onClick={() => setMobileLegendOpen((v) => !v)}
          aria-expanded={mobileLegendOpen}
          aria-label={mobileLegendOpen ? "Hide graph legend" : "Show graph legend"}
          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 border border-white/[0.16] bg-black/88 px-2.5 py-1 font-mono-tech text-[10px] text-white/75 backdrop-blur-md transition-colors hover:border-white/35 hover:text-white"
        >
          {mobileLegendOpen ? (
            <X className="h-3 w-3" />
          ) : (
            <Info className="h-3 w-3" />
          )}
          <span>Legend</span>
        </button>
      </div>
    </div>
  );
}
