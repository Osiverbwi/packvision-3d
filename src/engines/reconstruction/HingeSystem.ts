import * as THREE from 'three';
import type { FoldDirection, HingeEdge } from '../../types/packaging';
import type { CreaseReferenceMm, FoldGraphEdge, PackagingBlueprint, PanelNodeSpec } from './GeometryBuilder';

export interface HingePivotState {
  panelId: string;
  parentId: string;
  hingeEdge: HingeEdge;
  foldDirection: FoldDirection;
  pivotPosition: [number, number, number];
  axis: 'x' | 'y' | 'z';
  targetAngleDeg: number;
  targetAngleRad: number;
  currentAngleRad: number;
  startPhase: number;
  endPhase: number;
  creaseRef?: CreaseReferenceMm;
}

export interface HingeSystemGraph {
  anchorPanelId: string;
  hinges: HingePivotState[];
  hingeByPanelId: Map<string, HingePivotState>;
  edges: FoldGraphEdge[];
}

export function smoothstepPhase(edge0: number, edge1: number, x: number): number {
  const span = Math.max(1e-5, edge1 - edge0);
  const t = THREE.MathUtils.clamp((x - edge0) / span, 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Computes the signed target angle in radians from a hinge edge, fold direction, and angle in degrees.
 */
export function computeSignedFoldAngleRad(
  hingeEdge: HingeEdge,
  angleDeg: number,
  foldDirection: FoldDirection = 'valley'
): number {
  const dirSign = foldDirection === 'mountain' ? -1 : 1;
  const rad = THREE.MathUtils.degToRad(angleDeg);
  if (hingeEdge === 'bottom' || hingeEdge === 'left') {
    return -rad * dirSign;
  }
  return rad * dirSign;
}

/**
 * Builds the fold relationship graph and hinge pivot states from a PackagingBlueprint.
 */
export function createHingeSystem(blueprint: PackagingBlueprint): HingeSystemGraph {
  const hinges: HingePivotState[] = [];
  const hingeByPanelId = new Map<string, HingePivotState>();

  const walk = (panel: PanelNodeSpec) => {
    for (const child of panel.children) {
      if (child.hingeEdge) {
        const state: HingePivotState = {
          panelId: child.id,
          parentId: panel.id,
          hingeEdge: child.hingeEdge,
          foldDirection: child.foldDirection ?? 'valley',
          pivotPosition: [...child.pivotPosition],
          axis: child.foldAxis,
          targetAngleDeg: child.targetAngleDeg,
          targetAngleRad: child.targetAngleRad,
          currentAngleRad: 0,
          startPhase: child.startPhase,
          endPhase: child.endPhase,
          creaseRef: child.creaseRef,
        };
        hinges.push(state);
        hingeByPanelId.set(child.id, state);
      }
      walk(child);
    }
  };

  walk(blueprint.rootPanel);

  return {
    anchorPanelId: blueprint.rootPanel.id,
    hinges,
    hingeByPanelId,
    edges: blueprint.foldEdges,
  };
}

/**
 * Updates a panel's configurable target fold angle (degrees) at runtime.
 */
export function setHingeTargetAngle(
  graph: HingeSystemGraph,
  panelId: string,
  angleDeg: number
): boolean {
  const state = graph.hingeByPanelId.get(panelId);
  if (!state) return false;
  state.targetAngleDeg = angleDeg;
  state.targetAngleRad = computeSignedFoldAngleRad(
    state.hingeEdge,
    angleDeg,
    state.foldDirection
  );
  return true;
}

/**
 * Evaluates a single hinge's rotation angle (radians) at a normalized foldProgress [0..1].
 */
export function evaluateHingeAngleRad(hinge: HingePivotState, foldProgress: number): number {
  const phase = smoothstepPhase(hinge.startPhase, hinge.endPhase, foldProgress);
  const angle = hinge.targetAngleRad * phase;
  return angle === 0 ? 0 : angle;
}

/**
 * Applies fold rotations for all hinges at foldProgress [0..1] onto a map of Three.js Object3D pivots.
 */
export function applyHingeSystemProgress(
  graph: HingeSystemGraph,
  pivotObjects: Map<string, THREE.Object3D>,
  foldProgress: number
): void {
  const clamped = THREE.MathUtils.clamp(foldProgress, 0, 1);

  for (let i = 0; i < graph.hinges.length; i++) {
    const h = graph.hinges[i];
    const angle = evaluateHingeAngleRad(h, clamped);
    h.currentAngleRad = angle;

    const pivot = pivotObjects.get(h.panelId);
    if (!pivot) continue;

    if (h.axis === 'x') {
      pivot.rotation.x = angle;
    } else if (h.axis === 'y') {
      pivot.rotation.y = angle;
    } else {
      pivot.rotation.z = angle;
    }
  }
}

/**
 * Checks that the hinge relationship graph is a valid connected tree with no cycles.
 */
export function validateFoldGraph(graph: HingeSystemGraph): { valid: boolean; cyclePanelId?: string } {
  const visited = new Set<string>([graph.anchorPanelId]);
  const childrenMap = new Map<string, string[]>();

  for (const edge of graph.edges) {
    const list = childrenMap.get(edge.parentId) || [];
    list.push(edge.childId);
    childrenMap.set(edge.parentId, list);
  }

  const stack = [graph.anchorPanelId];
  while (stack.length > 0) {
    const curr = stack.pop()!;
    const kids = childrenMap.get(curr) || [];
    for (const kid of kids) {
      if (visited.has(kid)) {
        return { valid: false, cyclePanelId: kid };
      }
      visited.add(kid);
      stack.push(kid);
    }
  }

  return { valid: true };
}
