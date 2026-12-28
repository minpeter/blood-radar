import type {
  BloodDataset,
  BloodProjectItem,
  BuilderProfile,
  ProjectCategory,
  ProjectDossierMap,
  StackLayer,
} from "../data/types";

export type GraphLayoutMode = "constellation" | "orbit";
export type GraphLensMode = "builders" | "deps";

export interface GraphPackageInfo {
  name: string;
  source: "Blood" | "Git";
  url?: string | null;
  dependents: number;
}

export interface GraphNode {
  id: string;
  kind: "builder" | "project" | "package";
  label: string;
  sublabel: string;
  x: number;
  y: number;
  orbitX: number;
  orbitY: number;
  radius: number;
  degree: number;
  builder?: BuilderProfile;
  project?: BloodProjectItem;
  packageInfo?: GraphPackageInfo;
  category?: ProjectCategory;
  stackLayerId?: string;
}

export interface GraphEdge {
  id: string;
  source: string;
  target: string;
  weight: number;
  commits?: number;
}

export interface ConstellationGraphData {
  nodes: GraphNode[];
  edges: GraphEdge[];
  nodeById: Map<string, GraphNode>;
  neighbors: Map<string, Set<string>>;
  stackRings: Array<{
    id: string;
    index: string;
    name: string;
    startAngle: number;
    endAngle: number;
    midAngle: number;
    count: number;
  }>;
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967296;
}

function resolveProjectStackLayer(
  project: BloodProjectItem,
  stackLayers: StackLayer[],
): string {
  if (project.stackLayer) {
    const matched = stackLayers.find((l) => l.id === project.stackLayer);
    if (matched) return matched.id;
  }
  const bySlug = stackLayers.find((l) => l.projectSlugs.includes(project.slug));
  if (bySlug) return bySlug.id;
  if (project.category === "Official & Core") return "compiler";
  if (project.category === "DevTools & Awesome") return "toolchain";
  if (project.category === "Systems & DB") return "systems";
  if (project.category === "CLI & Shell") return "cli";
  if (project.category === "Web & WASM") return "web";
  if (project.category === "Native & Mobile") return "native";
  return stackLayers[stackLayers.length - 1]?.id || "ai";
}

/**
 * Orbit layout for builders: ordered by the direction of their own projects and
 * spread evenly, so links run outward instead of crossing the whole disc. The
 * most prolific sit on an inner ring; the rest alternate over three outer ones,
 * which is what keeps ~100 avatars from overlapping.
 */
function placeOrbitBuilders(builders: GraphNode[], projects: GraphNode[]) {
  const pull = new Map<string, { x: number; y: number }>();
  for (const p of projects) {
    const len = Math.hypot(p.orbitX, p.orbitY) || 1;
    for (const credit of p.project?.builders ?? []) {
      const id = `b:${credit.handle.toLowerCase()}`;
      const v = pull.get(id) ?? { x: 0, y: 0 };
      v.x += p.orbitX / len;
      v.y += p.orbitY / len;
      pull.set(id, v);
    }
  }
  const heading = (n: GraphNode) => {
    const v = pull.get(n.id);
    return v ? Math.atan2(v.y, v.x) : 0;
  };

  const place = (ring: GraphNode[], radii: number[]) => {
    const sorted = [...ring].sort(
      (a, b) => heading(a) - heading(b) || a.id.localeCompare(b.id),
    );
    const step = (Math.PI * 2) / Math.max(1, sorted.length);
    let sx = 0;
    let sy = 0;
    sorted.forEach((n, i) => {
      sx += Math.cos(heading(n) - i * step);
      sy += Math.sin(heading(n) - i * step);
    });
    const turn = Math.atan2(sy, sx);
    sorted.forEach((n, i) => {
      const r = radii[i % radii.length];
      n.orbitX = Math.cos(turn + i * step) * r;
      n.orbitY = Math.sin(turn + i * step) * r;
    });
  };

  place(builders.slice(0, 13), [135]);
  place(builders.slice(13), [240, 300, 360]);
}

export function buildConstellationGraph(
  dataset: BloodDataset,
): ConstellationGraphData {
  const activeBuilders = dataset.builders.filter(
    (b) => b.projectSlugs.length > 0,
  );
  const builderByHandle = new Map<string, BuilderProfile>();
  for (const b of activeBuilders) {
    builderByHandle.set(b.handle.toLowerCase(), b);
  }

  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const nodeById = new Map<string, GraphNode>();
  const neighbors = new Map<string, Set<string>>();

  const addNeighbor = (a: string, b: string) => {
    if (!neighbors.has(a)) neighbors.set(a, new Set());
    if (!neighbors.has(b)) neighbors.set(b, new Set());
    neighbors.get(a)!.add(b);
    neighbors.get(b)!.add(a);
  };

  // Sort builders: @anomalyco hub first, then multi-project builders, then stars
  const sortedBuilders = [...activeBuilders].sort((a, b) => {
    if (a.handle.toLowerCase() === "anomalyco") return -1;
    if (b.handle.toLowerCase() === "anomalyco") return 1;
    if (b.projectSlugs.length !== a.projectSlugs.length) {
      return b.projectSlugs.length - a.projectSlugs.length;
    }
    return b.totalStars - a.totalStars || a.name.localeCompare(b.name);
  });

  // Inner hubs (anomalyco + multi-project builders + top starred) vs outer ring
  sortedBuilders.forEach((b, idx) => {
    const isAnomaly = b.handle.toLowerCase() === "anomalyco";
    const angle =
      (idx / Math.max(1, sortedBuilders.length)) * Math.PI * 2 - Math.PI / 2;

    const ringRadius = isAnomaly
      ? 0
      : idx < 12
        ? 185
        : idx < 42
          ? 340
          : 470;
    const id = `b:${b.handle.toLowerCase()}`;

    const radius = isAnomaly
      ? 22
      : 10 + Math.min(10, Math.sqrt(Math.max(1, b.projectSlugs.length)) * 3.1);

    const node: GraphNode = {
      id,
      kind: "builder",
      label: `@${b.handle}`,
      sublabel: b.name,
      x: Math.cos(angle) * ringRadius,
      y: Math.sin(angle) * ringRadius,
      orbitX: 0, // placed by placeOrbitBuilders once project angles are known
      orbitY: 0,
      radius,
      degree: 0,
      builder: b,
    };
    nodes.push(node);
    nodeById.set(id, node);
    neighbors.set(id, new Set());
  });

  // Group projects by stack layer for Orbit layout
  const effectiveLayers: StackLayer[] = [...dataset.stackLayers];
  const knownLayerIds = new Set(effectiveLayers.map((l) => l.id));
  const projectsByLayer = new Map<string, BloodProjectItem[]>();
  for (const l of effectiveLayers) projectsByLayer.set(l.id, []);

  for (const p of dataset.projects) {
    const layerId = resolveProjectStackLayer(p, effectiveLayers);
    if (!knownLayerIds.has(layerId)) {
      knownLayerIds.add(layerId);
      effectiveLayers.push({
        id: layerId,
        index: String(effectiveLayers.length + 1).padStart(2, "0"),
        name: layerId.charAt(0).toUpperCase() + layerId.slice(1),
        subtitle: "",
        description: "",
        projectSlugs: [],
      });
      projectsByLayer.set(layerId, []);
    }
    projectsByLayer.get(layerId)!.push(p);
  }

  // Compute radial sectors for Orbit layout
  const totalProjects = Math.max(1, dataset.projects.length);
  const stackRings: ConstellationGraphData["stackRings"] = [];
  let cursorAngle = -Math.PI / 2;
  const layerCount = effectiveLayers.length;
  const sectorGap =
    layerCount > 1 ? Math.min(0.12, (Math.PI * 2 * 0.2) / layerCount) : 0;
  const availableAngle = Math.max(0.1, Math.PI * 2 - sectorGap * layerCount);
  const minSpan =
    layerCount > 0 ? Math.min(0.24, availableAngle / layerCount) : 0;
  const remainingAngle = Math.max(0, availableAngle - minSpan * layerCount);

  for (const layer of effectiveLayers) {
    const list = projectsByLayer.get(layer.id) || [];
    const span = minSpan + (list.length / totalProjects) * remainingAngle;
    const startAngle = cursorAngle;
    const endAngle = startAngle + span;
    const midAngle = (startAngle + endAngle) / 2;
    stackRings.push({
      id: layer.id,
      index: layer.index,
      name: layer.name,
      startAngle,
      endAngle,
      midAngle,
      count: list.length,
    });

    list.forEach((p, i) => {
      const t = list.length === 1 ? 0.5 : i / (list.length - 1);
      const pad = Math.min(0.04, span * 0.14);
      const a = startAngle + pad + t * Math.max(0, span - pad * 2);
      const ringTier = i % 3;
      const stagger = ringTier === 0 ? 440 : ringTier === 1 ? 505 : 570;
      const orbitX = Math.cos(a) * stagger;
      const orbitY = Math.sin(a) * stagger;

      const primaryHandle = p.builders.find((b) =>
        builderByHandle.has(b.handle.toLowerCase()),
      )?.handle;
      const anchor = primaryHandle
        ? nodeById.get(`b:${primaryHandle.toLowerCase()}`)
        : null;
      const seedA = hashSeed(p.slug) * Math.PI * 2;
      const seedR = p.official
        ? 90 + hashSeed(`${p.slug}-r`) * 110
        : 55 + hashSeed(`${p.slug}-r`) * 75;
      const initX = anchor ? anchor.x + Math.cos(seedA) * seedR : orbitX * 0.85;
      const initY = anchor ? anchor.y + Math.sin(seedA) * seedR : orbitY * 0.85;

      const starWeight = p.stars > 0 ? Math.log10(p.stars + 10) : 1;
      const radius = p.official
        ? 7.2 + starWeight * 1.45
        : p.status === "breakout"
          ? 6.4 + starWeight * 1.15
          : 4.5 + starWeight * 0.9;

      const id = `p:${p.slug}`;
      const node: GraphNode = {
        id,
        kind: "project",
        label: p.name,
        sublabel: p.category,
        x: initX,
        y: initY,
        orbitX,
        orbitY,
        radius,
        degree: 0,
        project: p,
        category: p.category,
        stackLayerId: layer.id,
      };
      nodes.push(node);
      nodeById.set(id, node);
      neighbors.set(id, new Set());
    });

    cursorAngle = endAngle + sectorGap;
  }

  placeOrbitBuilders(
    nodes.filter((n) => n.kind === "builder" && n.id !== "b:anomalyco"),
    nodes.filter((n) => n.kind === "project"),
  );

  // Create builder <-> project edges
  const seenEdge = new Set<string>();
  for (const p of dataset.projects) {
    const pId = `p:${p.slug}`;
    const pNode = nodeById.get(pId);
    if (!pNode) continue;

    for (const credit of p.builders) {
      const bId = `b:${credit.handle.toLowerCase()}`;
      const bNode = nodeById.get(bId);
      if (!bNode) continue;
      const edgeKey = `${bId}->${pId}`;
      if (seenEdge.has(edgeKey)) continue;
      seenEdge.add(edgeKey);

      const weight = credit.commits
        ? Math.min(3, 1 + Math.log10(credit.commits + 1) * 0.45)
        : 1;
      edges.push({
        id: edgeKey,
        source: bId,
        target: pId,
        weight,
        commits: credit.commits,
      });
      bNode.degree++;
      pNode.degree++;
      addNeighbor(bId, pId);
    }
  }

  // Deterministic force-directed relaxation for Constellation coordinates
  const vx = new Float64Array(nodes.length);
  const vy = new Float64Array(nodes.length);
  const idxById = new Map<string, number>();
  nodes.forEach((n, i) => idxById.set(n.id, i));

  const edgePairs = edges
    .map(
      (e) =>
        [idxById.get(e.source)!, idxById.get(e.target)!, e.weight] as const,
    )
    .filter(([a, b]) => a !== undefined && b !== undefined);

  const ITERATIONS = 110;
  for (let iter = 0; iter < ITERATIONS; iter++) {
    const cooling = 1 - iter / (ITERATIONS * 1.15);

    for (let i = 0; i < nodes.length; i++) {
      const ni = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const nj = nodes[j];
        let dx = nj.x - ni.x;
        let dy = nj.y - ni.y;
        let distSq = dx * dx + dy * dy;
        if (distSq > 260000) continue; // fast cutoff for distant pairs
        if (distSq < 1) {
          dx = (hashSeed(`${ni.id}${nj.id}`) - 0.5) * 4;
          dy = (hashSeed(`${nj.id}${ni.id}`) - 0.5) * 4;
          distSq = dx * dx + dy * dy + 1;
        }
        const dist = Math.sqrt(distSq);
        const minGap =
          ni.kind === "builder" && nj.kind === "builder"
            ? 108
            : ni.radius + nj.radius + 26;
        const charge =
          ni.kind === "builder" && nj.kind === "builder"
            ? 5200
            : ni.kind === "builder" || nj.kind === "builder"
              ? 2800
              : 1850;

        let force = charge / distSq;
        if (dist < minGap) {
          force += (minGap - dist) * 0.22;
        }
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        vx[i] -= fx;
        vy[i] -= fy;
        vx[j] += fx;
        vy[j] += fy;
      }
    }

    for (const [a, b, w] of edgePairs) {
      const na = nodes[a];
      const nb = nodes[b];
      const dx = nb.x - na.x;
      const dy = nb.y - na.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetLen = 68 + Math.min(72, na.degree * 3.5);
      const spring = (dist - targetLen) * 0.025 * Math.min(1.6, w);
      const fx = (dx / dist) * spring;
      const fy = (dy / dist) * spring;
      const isCenterHub = na.id === "b:anomalyco";
      vx[a] += fx * (isCenterHub ? 0.08 : 0.35);
      vy[a] += fy * (isCenterHub ? 0.08 : 0.35);
      vx[b] -= fx * 0.65;
      vy[b] -= fy * 0.65;
    }

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const isCenterHub = n.id === "b:anomalyco";
      const pull = isCenterHub
        ? 0.06
        : n.kind === "builder"
          ? n.degree >= 2
            ? 0.015
            : 0.0085
          : 0.0065;
      vx[i] -= n.x * pull;
      vy[i] -= n.y * pull;

      vx[i] *= 0.82;
      vy[i] *= 0.82;
      const mag = Math.hypot(vx[i], vy[i]);
      const step = Math.min(28, mag);
      if (step > 0.001) {
        const scale = (step / mag) * cooling;
        n.x += vx[i] * scale;
        n.y += vy[i] * scale;
      }
    }
  }

  // Re-center around (0, 0)
  if (nodes.length > 0) {
    let cx = 0;
    let cy = 0;
    for (const n of nodes) {
      cx += n.x;
      cy += n.y;
    }
    cx /= nodes.length;
    cy /= nodes.length;
    for (const n of nodes) {
      n.x -= cx;
      n.y -= cy;
    }
  }

  return {
    nodes,
    edges,
    nodeById,
    neighbors,
    stackRings,
  };
}

/**
 * Package Dependency Lens: connects indexed Blood projects to first-party
 * `.Blood` (`pkg/*`) packages and external `.Git` cross-repo dependencies
 * harvested directly from `package.blood` / `workspace.blood` manifests.
 */
export function buildDependencyGraph(
  dataset: BloodDataset,
  dossiers: ProjectDossierMap,
): ConstellationGraphData {
  const nodes: GraphNode[] = [];
  const edges: GraphEdge[] = [];
  const nodeById = new Map<string, GraphNode>();
  const neighbors = new Map<string, Set<string>>();

  const addNeighbor = (a: string, b: string) => {
    if (!neighbors.has(a)) neighbors.set(a, new Set());
    if (!neighbors.has(b)) neighbors.set(b, new Set());
    neighbors.get(a)!.add(b);
    neighbors.get(b)!.add(a);
  };

  // Collect package usage counts across curated projects
  const pkgStats = new Map<
    string,
    { name: string; source: "Blood" | "Git"; url?: string | null; projects: BloodProjectItem[] }
  >();
  const connectedProjects: BloodProjectItem[] = [];

  for (const p of dataset.projects) {
    const d = dossiers[p.slug];
    const deps = (d?.deps || []).filter(
      (dep) => dep.source === "Blood" || dep.source === "Git",
    );
    if (deps.length === 0) continue;
    connectedProjects.push(p);
    const seenInProject = new Set<string>();
    for (const dep of deps) {
      const key =
        dep.source === "Blood"
          ? `pkg:${dep.name.toLowerCase()}`
          : `git:${(dep.url || dep.name).toLowerCase().replace(/\.git$/, "")}`;
      if (seenInProject.has(key)) continue;
      seenInProject.add(key);
      const existing = pkgStats.get(key) || {
        name:
          dep.source === "Blood"
            ? `pkg/${dep.name}`
            : dep.url
              ? dep.url
                  .replace(/^https?:\/\/github\.com\//i, "")
                  .replace(/\.git$/i, "")
              : dep.name,
        source: dep.source as "Blood" | "Git",
        url:
          dep.source === "Blood"
            ? `https://github.com/anomalyco/blood/tree/main/pkg/${encodeURIComponent(dep.name.split(".")[0] || dep.name)}`
            : dep.url,
        projects: [],
      };
      existing.projects.push(p);
      pkgStats.set(key, existing);
    }
  }

  // Sort package hubs: most depended-upon first
  const sortedPkgs = Array.from(pkgStats.entries()).sort(
    (a, b) =>
      b[1].projects.length - a[1].projects.length ||
      a[1].name.localeCompare(b[1].name),
  );

  // Place package hubs in center & inner rings
  sortedPkgs.forEach(([key, info], idx) => {
    const angle =
      (idx / Math.max(1, sortedPkgs.length)) * Math.PI * 2 - Math.PI / 2;
    const ringRadius = idx < 6 ? 130 : idx < 18 ? 245 : 350;
    const orbitR = idx < 10 ? 155 : idx < 26 ? 255 : 340;
    const radius =
      9 + Math.min(13, Math.sqrt(Math.max(1, info.projects.length)) * 2.8);
    const node: GraphNode = {
      id: key,
      kind: "package",
      label: info.name,
      sublabel: info.source === "Blood" ? "Official pkg/" : "External Git dep",
      x: Math.cos(angle) * ringRadius,
      y: Math.sin(angle) * ringRadius,
      orbitX: Math.cos(angle) * orbitR,
      orbitY: Math.sin(angle) * orbitR,
      radius,
      degree: 0,
      packageInfo: {
        name: info.name,
        source: info.source,
        url: info.url,
        dependents: info.projects.length,
      },
    };
    nodes.push(node);
    nodeById.set(key, node);
    neighbors.set(key, new Set());
  });

  // Group connected projects by stack layer for Orbit sectors
  const effectiveLayers: StackLayer[] = [...dataset.stackLayers];
  const projectsByLayer = new Map<string, BloodProjectItem[]>();
  for (const l of effectiveLayers) projectsByLayer.set(l.id, []);
  for (const p of connectedProjects) {
    const layerId = resolveProjectStackLayer(p, effectiveLayers);
    if (!projectsByLayer.has(layerId)) projectsByLayer.set(layerId, []);
    projectsByLayer.get(layerId)!.push(p);
  }

  const totalProjects = Math.max(1, connectedProjects.length);
  const stackRings: ConstellationGraphData["stackRings"] = [];
  let cursorAngle = -Math.PI / 2;
  const layerCount = effectiveLayers.length;
  const sectorGap =
    layerCount > 1 ? Math.min(0.12, (Math.PI * 2 * 0.2) / layerCount) : 0;
  const availableAngle = Math.max(0.1, Math.PI * 2 - sectorGap * layerCount);
  const minSpan =
    layerCount > 0 ? Math.min(0.24, availableAngle / layerCount) : 0;
  const remainingAngle = Math.max(0, availableAngle - minSpan * layerCount);

  for (const layer of effectiveLayers) {
    const list = projectsByLayer.get(layer.id) || [];
    const span = minSpan + (list.length / totalProjects) * remainingAngle;
    const startAngle = cursorAngle;
    const endAngle = startAngle + span;
    const midAngle = (startAngle + endAngle) / 2;
    stackRings.push({
      id: layer.id,
      index: layer.index,
      name: layer.name,
      startAngle,
      endAngle,
      midAngle,
      count: list.length,
    });

    list.forEach((p, i) => {
      const t = list.length === 1 ? 0.5 : i / (list.length - 1);
      const pad = Math.min(0.04, span * 0.14);
      const a = startAngle + pad + t * Math.max(0, span - pad * 2);
      const stagger = i % 3 === 0 ? 445 : i % 3 === 1 ? 505 : 565;
      const orbitX = Math.cos(a) * stagger;
      const orbitY = Math.sin(a) * stagger;

      const seedA = hashSeed(p.slug) * Math.PI * 2;
      const seedR = 390 + hashSeed(`${p.slug}-dr`) * 140;
      const starWeight = p.stars > 0 ? Math.log10(p.stars + 10) : 1;
      const radius = p.official
        ? 7.2 + starWeight * 1.4
        : p.status === "breakout"
          ? 6.4 + starWeight * 1.1
          : 4.5 + starWeight * 0.85;

      const id = `p:${p.slug}`;
      const node: GraphNode = {
        id,
        kind: "project",
        label: p.name,
        sublabel: p.category,
        x: Math.cos(seedA) * seedR,
        y: Math.sin(seedA) * seedR,
        orbitX,
        orbitY,
        radius,
        degree: 0,
        project: p,
        category: p.category,
        stackLayerId: layer.id,
      };
      nodes.push(node);
      nodeById.set(id, node);
      neighbors.set(id, new Set());
    });

    cursorAngle = endAngle + sectorGap;
  }

  // Create package <-> project dependency edges
  for (const [pkgId, info] of sortedPkgs) {
    const pkgNode = nodeById.get(pkgId);
    if (!pkgNode) continue;
    for (const p of info.projects) {
      const pId = `p:${p.slug}`;
      const pNode = nodeById.get(pId);
      if (!pNode) continue;
      edges.push({
        id: `${pkgId}->${pId}`,
        source: pkgId,
        target: pId,
        weight: info.source === "Git" ? 1.8 : 1.15,
      });
      pkgNode.degree++;
      pNode.degree++;
      addNeighbor(pkgId, pId);
    }
  }

  // Deterministic force-directed relaxation for Constellation layout
  const vx = new Float64Array(nodes.length);
  const vy = new Float64Array(nodes.length);
  const idxById = new Map<string, number>();
  nodes.forEach((n, i) => idxById.set(n.id, i));
  const edgePairs = edges
    .map(
      (e) =>
        [idxById.get(e.source)!, idxById.get(e.target)!, e.weight] as const,
    )
    .filter(([a, b]) => a !== undefined && b !== undefined);

  const ITERATIONS = 95;
  for (let iter = 0; iter < ITERATIONS; iter++) {
    const cooling = 1 - iter / (ITERATIONS * 1.15);
    for (let i = 0; i < nodes.length; i++) {
      const ni = nodes[i];
      for (let j = i + 1; j < nodes.length; j++) {
        const nj = nodes[j];
        let dx = nj.x - ni.x;
        let dy = nj.y - ni.y;
        let distSq = dx * dx + dy * dy;
        if (distSq > 260000) continue;
        if (distSq < 1) {
          dx = (hashSeed(`${ni.id}${nj.id}`) - 0.5) * 4;
          dy = (hashSeed(`${nj.id}${ni.id}`) - 0.5) * 4;
          distSq = dx * dx + dy * dy + 1;
        }
        const dist = Math.sqrt(distSq);
        const minGap =
          ni.kind === "package" && nj.kind === "package"
            ? 112
            : ni.radius + nj.radius + 28;
        const charge =
          ni.kind === "package" && nj.kind === "package"
            ? 5600
            : ni.kind === "package" || nj.kind === "package"
              ? 3000
              : 1850;
        let force = charge / distSq;
        if (dist < minGap) force += (minGap - dist) * 0.22;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        vx[i] -= fx;
        vy[i] -= fy;
        vx[j] += fx;
        vy[j] += fy;
      }
    }

    for (const [a, b, w] of edgePairs) {
      const na = nodes[a];
      const nb = nodes[b];
      const dx = nb.x - na.x;
      const dy = nb.y - na.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;
      const targetLen = 84 + Math.min(80, na.degree * 3.2);
      const spring = (dist - targetLen) * 0.022 * Math.min(1.5, w);
      const fx = (dx / dist) * spring;
      const fy = (dy / dist) * spring;
      vx[a] += fx * 0.3;
      vy[a] += fy * 0.3;
      vx[b] -= fx * 0.7;
      vy[b] -= fy * 0.7;
    }

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const pull = n.kind === "package" ? (n.degree >= 6 ? 0.032 : 0.015) : 0.007;
      vx[i] -= n.x * pull;
      vy[i] -= n.y * pull;
      vx[i] *= 0.82;
      vy[i] *= 0.82;
      const mag = Math.hypot(vx[i], vy[i]);
      const step = Math.min(28, mag);
      if (step > 0.001) {
        const scale = (step / mag) * cooling;
        n.x += vx[i] * scale;
        n.y += vy[i] * scale;
      }
    }
  }

  if (nodes.length > 0) {
    let cx = 0;
    let cy = 0;
    for (const n of nodes) {
      cx += n.x;
      cy += n.y;
    }
    cx /= nodes.length;
    cy /= nodes.length;
    for (const n of nodes) {
      n.x -= cx;
      n.y -= cy;
    }
  }

  return {
    nodes,
    edges,
    nodeById,
    neighbors,
    stackRings,
  };
}
