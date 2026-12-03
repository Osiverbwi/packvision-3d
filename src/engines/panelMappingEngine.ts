import type {
  DielineGeometry,
  DielineLine,
  HingeEdge,
  MappedPanelNode,
  PanelMappingConfig,
  PanelMappingResult,
  PanelRegion,
  PanelSemanticRole,
} from '../types/packaging';
import { applyPanelBoundaryCorrections } from './services/PanelDetector';

interface AdjacencyLink {
  neighborId: string;
  edgeOnCurrent: HingeEdge;
  overlapLength: number;
  creaseSupported: boolean;
}

function intervalOverlap(a1: number, a2: number, b1: number, b2: number): number {
  return Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));
}

function hasCreaseNearSegment(
  creaseLines: DielineLine[],
  isHorizontal: boolean,
  coord: number,
  spanStart: number,
  spanEnd: number,
  tol = 4.0
): boolean {
  for (const l of creaseLines) {
    if (isHorizontal) {
      if (Math.abs(l.y1 - coord) <= tol && Math.abs(l.y2 - coord) <= tol) {
        const minX = Math.min(l.x1, l.x2);
        const maxX = Math.max(l.x1, l.x2);
        if (intervalOverlap(minX, maxX, spanStart, spanEnd) > 4) return true;
      }
    } else {
      if (Math.abs(l.x1 - coord) <= tol && Math.abs(l.x2 - coord) <= tol) {
        const minY = Math.min(l.y1, l.y2);
        const maxY = Math.max(l.y1, l.y2);
        if (intervalOverlap(minY, maxY, spanStart, spanEnd) > 4) return true;
      }
    }
  }
  return false;
}

function buildAdjacencyGraph(
  panels: PanelRegion[],
  creaseLines: DielineLine[]
): Map<string, AdjacencyLink[]> {
  const graph = new Map<string, AdjacencyLink[]>();
  for (const p of panels) graph.set(p.id, []);

  const edgeTol = 4.5;

  for (let i = 0; i < panels.length; i++) {
    for (let j = i + 1; j < panels.length; j++) {
      const a = panels[i];
      const b = panels[j];

      const xOverlap = intervalOverlap(a.x, a.x + a.width, b.x, b.x + b.width);
      const yOverlap = intervalOverlap(a.y, a.y + a.height, b.y, b.y + b.height);

      // B is on A's bottom edge
      if (Math.abs(a.y + a.height - b.y) <= edgeTol && xOverlap > 6) {
        const spanStart = Math.max(a.x, b.x);
        const spanEnd = Math.min(a.x + a.width, b.x + b.width);
        const creaseSupported = hasCreaseNearSegment(
          creaseLines,
          true,
          (a.y + a.height + b.y) / 2,
          spanStart,
          spanEnd
        );
        graph.get(a.id)!.push({
          neighborId: b.id,
          edgeOnCurrent: 'bottom',
          overlapLength: xOverlap,
          creaseSupported,
        });
        graph.get(b.id)!.push({
          neighborId: a.id,
          edgeOnCurrent: 'top',
          overlapLength: xOverlap,
          creaseSupported,
        });
      }
      // B is on A's top edge
      else if (Math.abs(b.y + b.height - a.y) <= edgeTol && xOverlap > 6) {
        const spanStart = Math.max(a.x, b.x);
        const spanEnd = Math.min(a.x + a.width, b.x + b.width);
        const creaseSupported = hasCreaseNearSegment(
          creaseLines,
          true,
          (a.y + b.y + b.height) / 2,
          spanStart,
          spanEnd
        );
        graph.get(a.id)!.push({
          neighborId: b.id,
          edgeOnCurrent: 'top',
          overlapLength: xOverlap,
          creaseSupported,
        });
        graph.get(b.id)!.push({
          neighborId: a.id,
          edgeOnCurrent: 'bottom',
          overlapLength: xOverlap,
          creaseSupported,
        });
      }
      // B is on A's right edge
      else if (Math.abs(a.x + a.width - b.x) <= edgeTol && yOverlap > 6) {
        const spanStart = Math.max(a.y, b.y);
        const spanEnd = Math.min(a.y + a.height, b.y + b.height);
        const creaseSupported = hasCreaseNearSegment(
          creaseLines,
          false,
          (a.x + a.width + b.x) / 2,
          spanStart,
          spanEnd
        );
        graph.get(a.id)!.push({
          neighborId: b.id,
          edgeOnCurrent: 'right',
          overlapLength: yOverlap,
          creaseSupported,
        });
        graph.get(b.id)!.push({
          neighborId: a.id,
          edgeOnCurrent: 'left',
          overlapLength: yOverlap,
          creaseSupported,
        });
      }
      // B is on A's left edge
      else if (Math.abs(b.x + b.width - a.x) <= edgeTol && yOverlap > 6) {
        const spanStart = Math.max(a.y, b.y);
        const spanEnd = Math.min(a.y + a.height, b.y + b.height);
        const creaseSupported = hasCreaseNearSegment(
          creaseLines,
          false,
          (a.x + b.x + b.width) / 2,
          spanStart,
          spanEnd
        );
        graph.get(a.id)!.push({
          neighborId: b.id,
          edgeOnCurrent: 'left',
          overlapLength: yOverlap,
          creaseSupported,
        });
        graph.get(b.id)!.push({
          neighborId: a.id,
          edgeOnCurrent: 'right',
          overlapLength: yOverlap,
          creaseSupported,
        });
      }
    }
  }

  return graph;
}

function selectAnchorPanel(
  panels: PanelRegion[],
  graph: Map<string, AdjacencyLink[]>,
  preferredAnchorId: string | null
): PanelRegion | null {
  if (panels.length === 0) return null;
  if (preferredAnchorId) {
    const found = panels.find((p) => p.id === preferredAnchorId);
    if (found) return found;
  }

  const explicitBottom = panels.find((p) => p.role === 'bottom');
  if (explicitBottom) return explicitBottom;

  // Score non-glue panels by crease connectivity & area
  const candidates = panels.filter((p) => p.role !== 'glue_flap');
  const pool = candidates.length > 0 ? candidates : panels;

  let best = pool[0];
  let bestScore = -Infinity;

  for (const p of pool) {
    const links = graph.get(p.id) || [];
    const creaseDegree = links.filter((l) => l.creaseSupported).length;
    const area = p.width * p.height;
    const score = creaseDegree * 100000 + links.length * 25000 + area;
    if (score > bestScore) {
      bestScore = score;
      best = p;
    }
  }

  return best;
}

function inferSemanticRole(
  panel: PanelRegion,
  depth: number,
  edgeFromParent: HingeEdge | null,
  parentRole: PanelSemanticRole | null
): { role: PanelSemanticRole; defaultName: string; defaultAngleDeg: number } {
  if (panel.role === 'glue_flap' || panel.id === 'glue') {
    return { role: 'glue_flap', defaultName: panel.name || 'Glue Flap', defaultAngleDeg: 92 };
  }
  if (depth === 0) {
    return { role: 'bottom', defaultName: 'Bottom Base', defaultAngleDeg: 0 };
  }

  const isSmallTab = Math.min(panel.width, panel.height) < 32;

  if (
    panel.role === 'front' ||
    panel.role === 'back' ||
    panel.role === 'left' ||
    panel.role === 'right' ||
    panel.role === 'top'
  ) {
    return {
      role: panel.role,
      defaultName: panel.name,
      defaultAngleDeg: 90,
    };
  }

  if (depth === 1) {
    if (edgeFromParent === 'top') {
      return { role: 'back', defaultName: 'Back Panel', defaultAngleDeg: 90 };
    }
    if (edgeFromParent === 'bottom') {
      return { role: 'front', defaultName: 'Front Panel', defaultAngleDeg: 90 };
    }
    if (edgeFromParent === 'left') {
      return { role: 'left', defaultName: 'Left Side', defaultAngleDeg: 90 };
    }
    return { role: 'right', defaultName: 'Right Side', defaultAngleDeg: 90 };
  }

  if (depth === 2) {
    if ((parentRole === 'back' || parentRole === 'front') && edgeFromParent === 'top' && !isSmallTab) {
      return { role: 'top', defaultName: 'Top Lid', defaultAngleDeg: 90 };
    }
    if (parentRole === 'back' && (edgeFromParent === 'left' || edgeFromParent === 'right') && !isSmallTab) {
      return {
        role: edgeFromParent === 'left' ? 'right' : 'left',
        defaultName: edgeFromParent === 'left' ? 'Right Side' : 'Left Side',
        defaultAngleDeg: 90,
      };
    }
    if (
      (parentRole === 'right' || parentRole === 'left') &&
      (edgeFromParent === 'right' || edgeFromParent === 'left') &&
      !isSmallTab
    ) {
      return { role: 'front', defaultName: 'Front Panel', defaultAngleDeg: 90 };
    }
    return { role: 'flap', defaultName: `Flap (${panel.id})`, defaultAngleDeg: 91 };
  }

  return { role: 'flap', defaultName: `Tuck / Flap (${panel.id})`, defaultAngleDeg: 91 };
}

function phaseForDepth(depth: number): { startPhase: number; endPhase: number } {
  if (depth <= 1) return { startPhase: 0, endPhase: 0.5 };
  if (depth === 2) return { startPhase: 0.38, endPhase: 0.82 };
  return { startPhase: 0.68, endPhase: 1.0 };
}

/**
 * Engine 3: Panel Mapping Engine
 * Builds an adjacency graph along Crease lines, computes a hierarchical BFS hinge tree
 * rooted at the Bottom/Anchor panel, and applies user manual overrides.
 */
export function buildPanelMapping(
  geometry: DielineGeometry,
  mappingConfig?: PanelMappingConfig
): PanelMappingResult {
  const safeConfig: PanelMappingConfig = mappingConfig ?? {
    anchorPanelId: null,
    overrides: {},
  };
  const panels = applyPanelBoundaryCorrections(geometry.panels, safeConfig);
  if (panels.length === 0) {
    return { anchorPanelId: null, nodes: [], unconnectedPanelIds: [] };
  }

  // Order: anchor first, followed by ascending depth
  const anchorNodeProps = (p: PanelRegion): Partial<MappedPanelNode> => ({
    foldDirection: p.foldDirection,
    polygonMm: p.polygonMm,
    isInternal: p.isInternal,
  });

  // When no custom anchor is set and the dieline provides explicit structural hierarchy
  // (e.g. FEFCO 0427 / ECMA A20.20), preserve its true 1:1 parent-child fold graph and crease directions
  // while still honoring user overrides on individual panels.
  const hasExplicitHierarchy =
    !safeConfig.anchorPanelId &&
    panels.some((p) => p.parentId !== undefined);

  if (hasExplicitHierarchy) {
    const panelMap = new Map<string, PanelRegion>(panels.map((p) => [p.id, p]));
    const rootPanel =
      panels.find((p) => p.parentId === null) ||
      panels.find((p) => p.role === 'bottom') ||
      panels[0];

    const overrideMap = safeConfig.overrides || {};
    const childrenByParent = new Map<string, PanelRegion[]>();
    for (const p of panels) {
      if (p.id === rootPanel.id) continue;
      const ov = overrideMap[p.id];
      const pid = ov?.parentId !== undefined ? ov.parentId : (p.parentId ?? rootPanel.id);
      if (pid) {
        const arr = childrenByParent.get(pid) || [];
        arr.push(p);
        childrenByParent.set(pid, arr);
      }
    }

    const nodeMap = new Map<string, MappedPanelNode>();
    const rootOv = overrideMap[rootPanel.id];
    nodeMap.set(rootPanel.id, {
      id: rootPanel.id,
      name: rootOv?.name || rootPanel.name,
      role: rootOv?.role || rootPanel.role,
      x: rootPanel.x,
      y: rootPanel.y,
      width: rootPanel.width,
      height: rootPanel.height,
      isAnchor: true,
      parentId: null,
      hingeEdge: null,
      foldAngleDeg: 0,
      startPhase: 0,
      endPhase: 0.1,
      depth: 0,
      ...anchorNodeProps(rootPanel),
    });

    const visited = new Set<string>([rootPanel.id]);
    const queue: string[] = [rootPanel.id];

    while (queue.length > 0) {
      const currId = queue.shift()!;
      const currNode = nodeMap.get(currId)!;
      const kids = childrenByParent.get(currId) || [];

      for (const child of kids) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        const ov = overrideMap[child.id];
        const depth = currNode.depth + 1;
        const phase = phaseForDepth(depth);
        const hingeEdge = ov?.hingeEdge ?? child.hingeEdge ?? 'top';
        const inferred = inferSemanticRole(child, depth, hingeEdge, currNode.role);

        nodeMap.set(child.id, {
          id: child.id,
          name: ov?.name || child.name,
          role: ov?.role || child.role,
          x: child.x,
          y: child.y,
          width: child.width,
          height: child.height,
          isAnchor: false,
          parentId: ov?.parentId !== undefined ? ov.parentId : currId,
          hingeEdge,
          foldAngleDeg:
            ov?.foldAngleDeg ?? child.defaultFoldAngleDeg ?? inferred.defaultAngleDeg,
          startPhase: phase.startPhase,
          endPhase: phase.endPhase,
          depth,
          ...anchorNodeProps(child),
        });
        queue.push(child.id);
      }
    }

    const unconnectedPanelIds: string[] = [];
    for (const p of panels) {
      if (!visited.has(p.id)) {
        unconnectedPanelIds.push(p.id);
        const ov = overrideMap[p.id];
        nodeMap.set(p.id, {
          id: p.id,
          name: ov?.name || p.name,
          role: ov?.role || p.role,
          x: p.x,
          y: p.y,
          width: p.width,
          height: p.height,
          isAnchor: false,
          parentId: ov?.parentId ?? null,
          hingeEdge: ov?.hingeEdge ?? null,
          foldAngleDeg: ov?.foldAngleDeg ?? p.defaultFoldAngleDeg ?? 0,
          startPhase: 0.5,
          endPhase: 0.9,
          depth: 1,
          ...anchorNodeProps(p),
        });
      }
    }

    // Preserve any unreferenced panels from panelMap safely
    void panelMap;
    const nodes = Array.from(nodeMap.values()).sort((a, b) => a.depth - b.depth);
    return {
      anchorPanelId: rootPanel.id,
      nodes,
      unconnectedPanelIds,
    };
  }

  const graph = buildAdjacencyGraph(panels, geometry.creaseLines);
  const anchor = selectAnchorPanel(panels, graph, safeConfig.anchorPanelId);
  if (!anchor) {
    return { anchorPanelId: null, nodes: [], unconnectedPanelIds: panels.map((p) => p.id) };
  }

  const panelMap = new Map<string, PanelRegion>(panels.map((p) => [p.id, p]));
  const visited = new Set<string>([anchor.id]);
  const nodeMap = new Map<string, MappedPanelNode>();

  const anchorOverride = safeConfig.overrides[anchor.id];
  nodeMap.set(anchor.id, {
    id: anchor.id,
    name: anchorOverride?.name || (geometry.templateId === 'imported' ? 'Bottom Base' : anchor.name),
    role: anchorOverride?.role || 'bottom',
    x: anchor.x,
    y: anchor.y,
    width: anchor.width,
    height: anchor.height,
    isAnchor: true,
    parentId: null,
    hingeEdge: null,
    foldAngleDeg: 0,
    startPhase: 0,
    endPhase: 0.1,
    depth: 0,
    ...anchorNodeProps(anchor),
  });

  const queue: string[] = [anchor.id];

  while (queue.length > 0) {
    const currId = queue.shift()!;
    const currNode = nodeMap.get(currId)!;
    const links = [...(graph.get(currId) || [])].sort((a, b) => {
      if (a.creaseSupported !== b.creaseSupported) return a.creaseSupported ? -1 : 1;
      return b.overlapLength - a.overlapLength;
    });

    for (const link of links) {
      if (visited.has(link.neighborId)) continue;
      const neighbor = panelMap.get(link.neighborId);
      if (!neighbor) continue;

      visited.add(neighbor.id);
      const depth = currNode.depth + 1;
      const inferred = inferSemanticRole(neighbor, depth, link.edgeOnCurrent, currNode.role);
      const override = safeConfig.overrides[neighbor.id];
      const phase = phaseForDepth(depth);

      const finalRole =
        override?.role ??
        (geometry.templateId === 'imported' ? inferred.role : neighbor.role);
      const finalName =
        override?.name ??
        (geometry.templateId === 'imported' ? inferred.defaultName : neighbor.name);

      nodeMap.set(neighbor.id, {
        id: neighbor.id,
        name: finalName,
        role: finalRole,
        x: neighbor.x,
        y: neighbor.y,
        width: neighbor.width,
        height: neighbor.height,
        isAnchor: false,
        parentId: override?.parentId !== undefined ? override.parentId : currId,
        hingeEdge: override?.hingeEdge ?? link.edgeOnCurrent,
        foldAngleDeg:
          override?.foldAngleDeg ?? neighbor.defaultFoldAngleDeg ?? inferred.defaultAngleDeg,
        startPhase: phase.startPhase,
        endPhase: phase.endPhase,
        depth,
        ...anchorNodeProps(neighbor),
      });

      queue.push(neighbor.id);
    }
  }

  const unconnectedPanelIds: string[] = [];
  for (const p of panels) {
    if (!visited.has(p.id)) {
      unconnectedPanelIds.push(p.id);
      const override = safeConfig.overrides[p.id];
      nodeMap.set(p.id, {
        id: p.id,
        name: override?.name || p.name,
        role: override?.role || p.role,
        x: p.x,
        y: p.y,
        width: p.width,
        height: p.height,
        isAnchor: false,
        parentId: override?.parentId ?? null,
        hingeEdge: override?.hingeEdge ?? null,
        foldAngleDeg: override?.foldAngleDeg ?? p.defaultFoldAngleDeg ?? 0,
        startPhase: 0.5,
        endPhase: 0.9,
        depth: 1,
        ...anchorNodeProps(p),
      });
    }
  }

  // Order nodes with anchor first, then ascending BFS depth
  const nodes = Array.from(nodeMap.values()).sort((a, b) => a.depth - b.depth);

  return {
    anchorPanelId: anchor.id,
    nodes,
    unconnectedPanelIds,
  };
}
