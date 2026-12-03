import * as THREE from 'three';
import type {
  DielineGeometry,
  DielineLine,
  FoldDirection,
  HingeEdge,
  MappedPanelNode,
  PackagingConfig,
  PanelMappingResult,
  PanelSemanticRole,
  TemplateId,
} from '../../types/packaging';

/**
 * Consistent millimeter-to-3D-scene-unit conversion (100 mm = 1.0 scene unit).
 */
export const MM_TO_SCENE_UNITS = 0.01;

export function mmToSceneUnits(mm: number): number {
  return mm * MM_TO_SCENE_UNITS;
}

export function sceneUnitsToMm(units: number): number {
  return units / MM_TO_SCENE_UNITS;
}

export type PanelOrientation = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'flat';

export interface PanelShapePoint {
  x: number; // mm relative to panel's top-left corner (0..widthMm)
  y: number; // mm relative to panel's top-left corner (0..heightMm)
}

export interface PanelHoleSpec {
  cx: number; // mm relative to panel's top-left corner
  cy: number; // mm relative to panel's top-left corner
  r: number; // mm radius
}

export interface CreaseReferenceMm {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface PanelUvBasis {
  /** Local (X, Z) unit direction mapping to +U (left->right when viewed straight-on) */
  rightLocal: [number, number];
  /** Local (X, Z) unit direction mapping to +V (bottom->top when viewed straight-on) */
  upLocal: [number, number];
  /** Assembled visual width in millimeters along U */
  displayWidthMm: number;
  /** Assembled visual height in millimeters along V */
  displayHeightMm: number;
  /** Assembled face normal in world space */
  assembledNormalWorld: [number, number, number];
}

export interface PanelNodeSpec {
  id: string;
  name: string;
  role: PanelSemanticRole;
  widthMm: number;
  heightMm: number;
  widthUnits: number;
  heightUnits: number;
  thicknessUnits: number;
  /** 2D dieline sheet bounds in millimeters */
  rectMm: { x: number; y: number; width: number; height: number };
  /** Offset of the panel's geometric center relative to its local hinge origin (in 3D units) */
  localOrigin: [number, number, number];
  /** Hinge pivot coordinates inside the parent panel's local frame (in 3D units) */
  pivotPosition: [number, number, number];
  /** Reference crease line on the 2D dieline (mm) */
  creaseRef?: CreaseReferenceMm;
  orientation: PanelOrientation;
  isAnchor: boolean;
  isInternal?: boolean;
  parentId: string | null;
  hingeEdge: HingeEdge | null;
  foldDirection: FoldDirection;
  foldAxis: 'x' | 'y' | 'z';
  /** Signed target fold angle in radians when foldProgress === 1 */
  targetAngleRad: number;
  /** Configurable positive fold angle in degrees */
  targetAngleDeg: number;
  startPhase: number;
  endPhase: number;
  depth: number;
  /** Optional custom silhouette polygon in mm (0..widthMm, 0..heightMm) */
  shapePolygonMm?: PanelShapePoint[];
  /** Optional circular punch holes in mm */
  holesMm?: PanelHoleSpec[];
  /** Optional inner Z/X shift inside hinge to avoid z-fighting on thick boards */
  thicknessClearanceOffset?: [number, number, number];
  /** Optional local geometry origin shift to keep unfolded flat sheet coplanar with parent */
  localOriginOffset?: [number, number, number];
  /** Assembled outer-face UV orientation & visual dimensions derived from the 3D hinge tree */
  uvBasis?: PanelUvBasis;
  /** Assembled inner-face UV orientation & visual dimensions derived from the 3D hinge tree */
  innerUvBasis?: PanelUvBasis;
  children: PanelNodeSpec[];
}

export interface FoldGraphEdge {
  id: string;
  parentId: string;
  childId: string;
  hingeEdge: HingeEdge;
  creaseRef?: CreaseReferenceMm;
  axis: 'x' | 'y' | 'z';
  targetAngleDeg: number;
  targetAngleRad: number;
  startPhase: number;
  endPhase: number;
}

export interface AccessoryCordSpec {
  id: string;
  parentPanelId: string;
  points: Array<[number, number, number]>;
  radius: number;
}

export interface PackagingBlueprint {
  templateId: TemplateId | 'imported';
  rootPanel: PanelNodeSpec;
  panelsById: Record<string, PanelNodeSpec>;
  flatPanelList: PanelNodeSpec[];
  foldEdges: FoldGraphEdge[];
  cords: AccessoryCordSpec[];
  thicknessMm: number;
  thicknessUnits: number;
  boundingRadius: number;
  centerY: number;
}

/**
 * Generates an independent THREE.BufferGeometry for a single packaging panel.
 * Local origin (0,0,0) is placed at the panel's hinge edge (or center for anchor),
 * with 3 material groups:
 *   group 0 -> Outer printed face (-Y in flat state)
 *   group 1 -> Inner liner face (+Y in flat state)
 *   group 2 -> Cut / fluted edges
 */
export function createPanelBufferGeometry(
  panel: PanelNodeSpec,
  thicknessUnits: number
): THREE.BufferGeometry {
  const w = Math.max(0.01, panel.widthUnits);
  const d = Math.max(0.01, panel.heightUnits);
  const t = Math.max(0.002, thicknessUnits);

  if (
    (panel.shapePolygonMm && panel.shapePolygonMm.length >= 3) ||
    (panel.holesMm && panel.holesMm.length > 0)
  ) {
    return createShapedPanelBufferGeometry(panel, w, d, t);
  }

  return createRectPanelBufferGeometry(
    w,
    t,
    d,
    panel.localOrigin,
    panel.uvBasis,
    panel.innerUvBasis
  );
}

function projectFaceUv(
  cx: number,
  cz: number,
  w: number,
  d: number,
  uvBasis?: PanelUvBasis
): [number, number] {
  if (!uvBasis) {
    return [
      THREE.MathUtils.clamp((cx + w / 2) / w, 0, 1),
      THREE.MathUtils.clamp(1 - (cz + d / 2) / d, 0, 1),
    ];
  }
  const [rx, rz] = uvBasis.rightLocal;
  const [ux, uz] = uvBasis.upLocal;
  const spanR = Math.max(1e-5, Math.abs(rx) * w + Math.abs(rz) * d);
  const spanU = Math.max(1e-5, Math.abs(ux) * w + Math.abs(uz) * d);
  const u = THREE.MathUtils.clamp(0.5 + (cx * rx + cz * rz) / spanR, 0, 1);
  const v = THREE.MathUtils.clamp(0.5 + (cx * ux + cz * uz) / spanU, 0, 1);
  return [u, v];
}

/**
 * Builds an indexed 24-vertex rectangular panel BufferGeometry with clean
 * [0..1] UVs and 3 material groups (0: outer, 1: inner, 2: cut edges).
 */
function createRectPanelBufferGeometry(
  w: number,
  t: number,
  d: number,
  localOrigin: [number, number, number],
  uvBasis?: PanelUvBasis,
  innerUvBasis?: PanelUvBasis
): THREE.BufferGeometry {
  const hx = w / 2;
  const hy = t / 2;
  const hz = d / 2;
  const [ox, oy, oz] = localOrigin;

  // 24 vertices (4 per face) so normals and UVs are crisp and planar
  const positions = new Float32Array([
    // Face 0: Outer face (-Y, normal 0, -1, 0)
    -hx + ox, -hy + oy, -hz + oz,
     hx + ox, -hy + oy, -hz + oz,
     hx + ox, -hy + oy,  hz + oz,
    -hx + ox, -hy + oy,  hz + oz,

    // Face 1: Inner face (+Y, normal 0, +1, 0)
    -hx + ox,  hy + oy,  hz + oz,
     hx + ox,  hy + oy,  hz + oz,
     hx + ox,  hy + oy, -hz + oz,
    -hx + ox,  hy + oy, -hz + oz,

    // Face 2: +X Edge
     hx + ox, -hy + oy,  hz + oz,
     hx + ox, -hy + oy, -hz + oz,
     hx + ox,  hy + oy, -hz + oz,
     hx + ox,  hy + oy,  hz + oz,

    // Face 3: -X Edge
    -hx + ox, -hy + oy, -hz + oz,
    -hx + ox, -hy + oy,  hz + oz,
    -hx + ox,  hy + oy,  hz + oz,
    -hx + ox,  hy + oy, -hz + oz,

    // Face 4: +Z Edge
    -hx + ox, -hy + oy,  hz + oz,
     hx + ox, -hy + oy,  hz + oz,
     hx + ox,  hy + oy,  hz + oz,
    -hx + ox,  hy + oy,  hz + oz,

    // Face 5: -Z Edge
     hx + ox, -hy + oy, -hz + oz,
    -hx + ox, -hy + oy, -hz + oz,
    -hx + ox,  hy + oy, -hz + oz,
     hx + ox,  hy + oy, -hz + oz,
  ]);

  const normals = new Float32Array([
    // Outer (-Y)
    0, -1, 0,  0, -1, 0,  0, -1, 0,  0, -1, 0,
    // Inner (+Y)
    0,  1, 0,  0,  1, 0,  0,  1, 0,  0,  1, 0,
    // +X
    1,  0, 0,  1,  0, 0,  1,  0, 0,  1,  0, 0,
    // -X
    -1, 0, 0, -1,  0, 0, -1,  0, 0, -1,  0, 0,
    // +Z
    0,  0, 1,  0,  0, 1,  0,  0, 1,  0,  0, 1,
    // -Z
    0,  0, -1, 0,  0, -1, 0,  0, -1, 0,  0, -1,
  ]);

  const outerUv0 = projectFaceUv(-hx, -hz, w, d, uvBasis);
  const outerUv1 = projectFaceUv(hx, -hz, w, d, uvBasis);
  const outerUv2 = projectFaceUv(hx, hz, w, d, uvBasis);
  const outerUv3 = projectFaceUv(-hx, hz, w, d, uvBasis);

  const innerUv0 = projectFaceUv(-hx, hz, w, d, innerUvBasis);
  const innerUv1 = projectFaceUv(hx, hz, w, d, innerUvBasis);
  const innerUv2 = projectFaceUv(hx, -hz, w, d, innerUvBasis);
  const innerUv3 = projectFaceUv(-hx, -hz, w, d, innerUvBasis);

  const uvs = new Float32Array([
    // Outer (-Y): oriented upright & non-mirrored for the assembled 3D panel
    outerUv0[0], outerUv0[1],
    outerUv1[0], outerUv1[1],
    outerUv2[0], outerUv2[1],
    outerUv3[0], outerUv3[1],
    // Inner (+Y): oriented upright & non-mirrored when inspecting the interior
    innerUv0[0], innerUv0[1],
    innerUv1[0], innerUv1[1],
    innerUv2[0], innerUv2[1],
    innerUv3[0], innerUv3[1],
    // Edges (mapped for flute texture repeat along perimeter)
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
    0, 0,  1, 0,  1, 1,  0, 1,
  ]);

  // Winding order matches Three.js CCW front faces for outward normals
  const indices = new Uint16Array([
    // Group 0: Outer (-Y)
    0, 1, 2,   0, 2, 3,
    // Group 1: Inner (+Y)
    4, 5, 6,   4, 6, 7,
    // Group 2: Edges (+X, -X, +Z, -Z)
    8, 9, 10,   8, 10, 11,
    12, 13, 14, 12, 14, 15,
    16, 17, 18, 16, 18, 19,
    20, 21, 22, 20, 22, 23,
  ]);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));

  geo.clearGroups();
  geo.addGroup(0, 6, 0);   // Outer face
  geo.addGroup(6, 6, 1);   // Inner face
  geo.addGroup(12, 24, 2); // Cut / flute edges

  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Extrudes a shaped polygon panel (e.g. tapered dust flap, chamfered tuck flap,
 * or gift bag cuff with punch holes) into an individual BufferGeometry with
 * clean UVs and 3 material groups (0: outer, 1: inner, 2: cut edges).
 */
function createShapedPanelBufferGeometry(
  panel: PanelNodeSpec,
  w: number,
  d: number,
  t: number
): THREE.BufferGeometry {
  const poly =
    panel.shapePolygonMm && panel.shapePolygonMm.length >= 3
      ? panel.shapePolygonMm
      : [
          { x: 0, y: 0 },
          { x: panel.widthMm, y: 0 },
          { x: panel.widthMm, y: panel.heightMm },
          { x: 0, y: panel.heightMm },
        ];
  const shape = new THREE.Shape();

  // Map panel 2D mm (0..widthMm, 0..heightMm) into centered shape XY (y inverted so rotateX(-PI/2) aligns +Z down)
  const toShapeX = (mmX: number) => mmToSceneUnits(mmX) - w / 2;
  const toShapeY = (mmY: number) => -(mmToSceneUnits(mmY) - d / 2);

  poly.forEach((pt, i) => {
    const sx = toShapeX(pt.x);
    const sy = toShapeY(pt.y);
    if (i === 0) shape.moveTo(sx, sy);
    else shape.lineTo(sx, sy);
  });
  shape.closePath();

  if (panel.holesMm && panel.holesMm.length > 0) {
    for (const h of panel.holesMm) {
      const hole = new THREE.Path();
      hole.absarc(toShapeX(h.cx), toShapeY(h.cy), mmToSceneUnits(h.r), 0, Math.PI * 2, true);
      shape.holes.push(hole);
    }
  }

  const extrude = new THREE.ExtrudeGeometry(shape, {
    depth: t,
    bevelEnabled: false,
    curveSegments: 14,
    steps: 1,
  });

  // Rotate so extrusion axis (+Z) becomes +Y, and center around Y = 0
  extrude.rotateX(-Math.PI / 2);
  extrude.translate(0, -t / 2, 0);

  // Convert to non-indexed if needed to cleanly partition triangles by face normal into 3 material groups
  const nonIndexed = extrude.index ? extrude.toNonIndexed() : extrude;
  if (nonIndexed !== extrude) {
    extrude.dispose();
  }

  nonIndexed.computeVertexNormals();
  const posAttr = nonIndexed.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = nonIndexed.getAttribute('normal') as THREE.BufferAttribute;
  const uvAttr = nonIndexed.getAttribute('uv') as THREE.BufferAttribute;

  const vertCount = posAttr.count;
  const triCount = Math.floor(vertCount / 3);

  const outerIndices: number[] = [];
  const innerIndices: number[] = [];
  const edgeIndices: number[] = [];

  for (let tri = 0; tri < triCount; tri++) {
    const i0 = tri * 3;
    const ny = normAttr.getY(i0);
    if (ny < -0.5) {
      outerIndices.push(i0, i0 + 1, i0 + 2);
    } else if (ny > 0.5) {
      innerIndices.push(i0, i0 + 1, i0 + 2);
    } else {
      edgeIndices.push(i0, i0 + 1, i0 + 2);
    }

    // Normalize UVs across panel bounds [0..w] x [0..d]
    for (let k = 0; k < 3; k++) {
      const vi = i0 + k;
      const vx = posAttr.getX(vi);
      const vz = posAttr.getZ(vi);
      if (ny < -0.5) {
        const [u, v] = projectFaceUv(vx, vz, w, d, panel.uvBasis);
        uvAttr.setXY(vi, u, v);
      } else if (ny > 0.5) {
        const [u, v] = projectFaceUv(vx, vz, w, d, panel.innerUvBasis);
        uvAttr.setXY(vi, u, v);
      } else {
        uvAttr.setXY(vi, (vx + vz + w) / Math.max(0.05, w), (posAttr.getY(vi) + t / 2) / t);
      }
    }
  }

  const orderedIndices = new Uint32Array([...outerIndices, ...innerIndices, ...edgeIndices]);
  nonIndexed.setIndex(new THREE.BufferAttribute(orderedIndices, 1));
  nonIndexed.clearGroups();
  nonIndexed.addGroup(0, outerIndices.length, 0);
  nonIndexed.addGroup(outerIndices.length, innerIndices.length, 1);
  nonIndexed.addGroup(outerIndices.length + innerIndices.length, edgeIndices.length, 2);

  // Translate geometry to panel localOrigin relative to its crease pivot
  const [ox, oy, oz] = panel.localOrigin;
  nonIndexed.translate(ox, oy, oz);
  uvAttr.needsUpdate = true;
  nonIndexed.computeBoundingBox();
  nonIndexed.computeBoundingSphere();

  return nonIndexed;
}

function findMatchingCrease(
  creaseLines: DielineLine[],
  parentRect: { x: number; y: number; width: number; height: number },
  hingeEdge: HingeEdge
): CreaseReferenceMm | undefined {
  const tol = 5;
  const edgeX =
    hingeEdge === 'left'
      ? parentRect.x
      : hingeEdge === 'right'
        ? parentRect.x + parentRect.width
        : null;
  const edgeY =
    hingeEdge === 'top'
      ? parentRect.y
      : hingeEdge === 'bottom'
        ? parentRect.y + parentRect.height
        : null;

  for (const line of creaseLines) {
    if (edgeY !== null) {
      if (Math.abs(line.y1 - edgeY) <= tol && Math.abs(line.y2 - edgeY) <= tol) {
        const minX = Math.min(line.x1, line.x2);
        const maxX = Math.max(line.x1, line.x2);
        if (Math.min(maxX, parentRect.x + parentRect.width) - Math.max(minX, parentRect.x) > 4) {
          return { id: line.id, x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2 };
        }
      }
    } else if (edgeX !== null) {
      if (Math.abs(line.x1 - edgeX) <= tol && Math.abs(line.x2 - edgeX) <= tol) {
        const minY = Math.min(line.y1, line.y2);
        const maxY = Math.max(line.y1, line.y2);
        if (Math.min(maxY, parentRect.y + parentRect.height) - Math.max(minY, parentRect.y) > 4) {
          return { id: line.id, x1: line.x1, y1: line.y1, x2: line.x2, y2: line.y2 };
        }
      }
    }
  }
  return undefined;
}

interface ChildBuilderInput {
  id: string;
  name: string;
  role: PanelSemanticRole;
  parent: PanelNodeSpec;
  hingeEdge: HingeEdge;
  foldDirection?: FoldDirection;
  isInternal?: boolean;
  widthMm: number;
  heightMm: number;
  rectMm?: { x: number; y: number; width: number; height: number };
  creaseLines: DielineLine[];
  orientation: PanelOrientation;
  targetAngleDeg: number;
  startPhase: number;
  endPhase: number;
  thicknessUnits: number;
  shapePolygonMm?: PanelShapePoint[];
  holesMm?: PanelHoleSpec[];
  thicknessClearanceOffset?: [number, number, number];
  localOriginOffset?: [number, number, number];
  /** Optional lateral offset along the parent edge in mm */
  edgeOffsetMm?: number;
}

function createChildPanelNode(input: ChildBuilderInput): PanelNodeSpec {
  const {
    id,
    name,
    role,
    parent,
    hingeEdge,
    foldDirection = 'valley',
    isInternal = false,
    widthMm,
    heightMm,
    creaseLines,
    orientation,
    targetAngleDeg,
    startPhase,
    endPhase,
    thicknessUnits,
    shapePolygonMm,
    holesMm,
    thicknessClearanceOffset,
    localOriginOffset,
    edgeOffsetMm = 0,
  } = input;

  const wU = mmToSceneUnits(Math.max(1, widthMm));
  const hU = mmToSceneUnits(Math.max(1, heightMm));
  const pWU = parent.widthUnits;
  const pHU = parent.heightUnits;
  const edgeOffU = mmToSceneUnits(edgeOffsetMm);

  const [cxOff, cyOff, czOff] = thicknessClearanceOffset ?? [0, 0, 0];
  const [lxOff, lyOff, lzOff] = localOriginOffset ?? [0, 0, 0];

  // Compute pivot position relative to parent's localOrigin (in parent's coordinate frame)
  const [pOx, pOy, pOz] = parent.localOrigin;

  let pivotPosition: [number, number, number];
  let localOrigin: [number, number, number];
  let axis: 'x' | 'z';
  let signedTargetRad: number;
  const dirSign = foldDirection === 'mountain' ? -1 : 1;
  const rad = THREE.MathUtils.degToRad(targetAngleDeg);

  if (hingeEdge === 'bottom') {
    pivotPosition = [pOx + edgeOffU + cxOff, pOy + cyOff, pOz + pHU / 2 + czOff];
    localOrigin = [lxOff, lyOff, hU / 2 + lzOff];
    axis = 'x';
    signedTargetRad = -rad * dirSign;
  } else if (hingeEdge === 'top') {
    pivotPosition = [pOx + edgeOffU + cxOff, pOy + cyOff, pOz - pHU / 2 + czOff];
    localOrigin = [lxOff, lyOff, -hU / 2 + lzOff];
    axis = 'x';
    signedTargetRad = rad * dirSign;
  } else if (hingeEdge === 'left') {
    pivotPosition = [pOx - pWU / 2 + cxOff, pOy + cyOff, pOz + edgeOffU + czOff];
    localOrigin = [-wU / 2 + lxOff, lyOff, lzOff];
    axis = 'z';
    signedTargetRad = -rad * dirSign;
  } else {
    pivotPosition = [pOx + pWU / 2 + cxOff, pOy + cyOff, pOz + edgeOffU + czOff];
    localOrigin = [wU / 2 + lxOff, lyOff, lzOff];
    axis = 'z';
    signedTargetRad = rad * dirSign;
  }

  const fallbackRect = (() => {
    const pr = parent.rectMm;
    if (hingeEdge === 'bottom') {
      return { x: pr.x + (pr.width - widthMm) / 2 + edgeOffsetMm, y: pr.y + pr.height, width: widthMm, height: heightMm };
    }
    if (hingeEdge === 'top') {
      return { x: pr.x + (pr.width - widthMm) / 2 + edgeOffsetMm, y: pr.y - heightMm, width: widthMm, height: heightMm };
    }
    if (hingeEdge === 'left') {
      return { x: pr.x - widthMm, y: pr.y + (pr.height - heightMm) / 2 + edgeOffsetMm, width: widthMm, height: heightMm };
    }
    return { x: pr.x + pr.width, y: pr.y + (pr.height - heightMm) / 2 + edgeOffsetMm, width: widthMm, height: heightMm };
  })();

  const rectMm = input.rectMm ?? fallbackRect;
  const creaseRef = findMatchingCrease(creaseLines, parent.rectMm, hingeEdge);

  const node: PanelNodeSpec = {
    id,
    name,
    role,
    widthMm,
    heightMm,
    widthUnits: wU,
    heightUnits: hU,
    thicknessUnits,
    rectMm,
    localOrigin,
    pivotPosition,
    creaseRef,
    orientation,
    isAnchor: false,
    isInternal,
    parentId: parent.id,
    hingeEdge,
    foldDirection,
    foldAxis: axis,
    targetAngleRad: signedTargetRad,
    targetAngleDeg,
    startPhase,
    endPhase,
    depth: parent.depth + 1,
    shapePolygonMm,
    holesMm,
    thicknessClearanceOffset,
    localOriginOffset,
    children: [],
  };

  parent.children.push(node);
  return node;
}

function buildBasisForSurfaceNormal(
  node: PanelNodeSpec,
  q: THREE.Quaternion,
  qInv: THREE.Quaternion,
  localNormal: THREE.Vector3
): PanelUvBasis {
  const nWorld = localNormal.clone().applyQuaternion(q).normalize();
  let vUpWorld: THREE.Vector3;
  let vRightWorld: THREE.Vector3;

  if (nWorld.y >= 0.85) {
    // Upward horizontal face: back (-Z) is UP, +X is RIGHT
    vUpWorld = new THREE.Vector3(0, 0, -1);
    vRightWorld = new THREE.Vector3().crossVectors(vUpWorld, nWorld).normalize();
    vUpWorld = new THREE.Vector3().crossVectors(nWorld, vRightWorld).normalize();
  } else if (nWorld.y <= -0.85) {
    // Downward horizontal face (bottom exterior OR underside of top lid): front (+Z) is UP when lifted toward viewer
    vUpWorld = new THREE.Vector3(0, 0, 1);
    vRightWorld = new THREE.Vector3().crossVectors(vUpWorld, nWorld).normalize();
    vUpWorld = new THREE.Vector3().crossVectors(nWorld, vRightWorld).normalize();
  } else {
    // Side / vertical / angled walls: world +Y projected onto face plane is UP
    const worldUp = new THREE.Vector3(0, 1, 0);
    vUpWorld = worldUp
      .clone()
      .sub(nWorld.clone().multiplyScalar(worldUp.dot(nWorld)))
      .normalize();
    vRightWorld = new THREE.Vector3().crossVectors(vUpWorld, nWorld).normalize();
  }

  const rightLocal3 = vRightWorld.clone().applyQuaternion(qInv);
  const upLocal3 = vUpWorld.clone().applyQuaternion(qInv);

  const rLen = Math.hypot(rightLocal3.x, rightLocal3.z) || 1;
  const uLen = Math.hypot(upLocal3.x, upLocal3.z) || 1;
  const rightLocal: [number, number] = [rightLocal3.x / rLen, rightLocal3.z / rLen];
  const upLocal: [number, number] = [upLocal3.x / uLen, upLocal3.z / uLen];

  const displayWidthMm =
    Math.abs(rightLocal[0]) * node.widthMm + Math.abs(rightLocal[1]) * node.heightMm;
  const displayHeightMm =
    Math.abs(upLocal[0]) * node.widthMm + Math.abs(upLocal[1]) * node.heightMm;

  return {
    rightLocal,
    upLocal,
    displayWidthMm,
    displayHeightMm,
    assembledNormalWorld: [nWorld.x, nWorld.y, nWorld.z],
  };
}

function computePanelUvBasisTree(rootPanel: PanelNodeSpec): void {
  const visitBasis = (node: PanelNodeSpec, parentQuat: THREE.Quaternion) => {
    const q = parentQuat.clone();
    if (!node.isAnchor && node.hingeEdge) {
      const axisVec =
        node.foldAxis === 'x'
          ? new THREE.Vector3(1, 0, 0)
          : node.foldAxis === 'y'
            ? new THREE.Vector3(0, 1, 0)
            : new THREE.Vector3(0, 0, 1);
      const localQ = new THREE.Quaternion().setFromAxisAngle(axisVec, node.targetAngleRad);
      q.multiply(localQ);
    }

    const qInv = q.clone().invert();
    node.uvBasis = buildBasisForSurfaceNormal(node, q, qInv, new THREE.Vector3(0, -1, 0));
    node.innerUvBasis = buildBasisForSurfaceNormal(node, q, qInv, new THREE.Vector3(0, 1, 0));

    for (const child of node.children) {
      visitBasis(child, q);
    }
  };

  visitBasis(rootPanel, new THREE.Quaternion());
}

function finalizeBlueprint(
  templateId: TemplateId | 'imported',
  rootPanel: PanelNodeSpec,
  cords: AccessoryCordSpec[],
  thicknessMm: number,
  thicknessUnits: number,
  boundingRadius: number,
  centerY: number
): PackagingBlueprint {
  computePanelUvBasisTree(rootPanel);

  const panelsById: Record<string, PanelNodeSpec> = {};
  const flatPanelList: PanelNodeSpec[] = [];
  const foldEdges: FoldGraphEdge[] = [];

  const visit = (node: PanelNodeSpec) => {
    panelsById[node.id] = node;
    flatPanelList.push(node);
    for (const child of node.children) {
      if (child.hingeEdge) {
        foldEdges.push({
          id: `${node.id}->${child.id}`,
          parentId: node.id,
          childId: child.id,
          hingeEdge: child.hingeEdge,
          creaseRef: child.creaseRef,
          axis: child.foldAxis,
          targetAngleDeg: child.targetAngleDeg,
          targetAngleRad: child.targetAngleRad,
          startPhase: child.startPhase,
          endPhase: child.endPhase,
        });
      }
      visit(child);
    }
  };

  visit(rootPanel);

  return {
    templateId,
    rootPanel,
    panelsById,
    flatPanelList,
    foldEdges,
    cords,
    thicknessMm,
    thicknessUnits,
    boundingRadius,
    centerY,
  };
}

/**
 * Pure, UI-independent GeometryBuilder:
 * Converts millimeter dimensions, dieline crease lines, and optional panel mapping
 * into a hierarchical 3D PackagingBlueprint.
 */
export function buildPackagingBlueprint(
  config: PackagingConfig,
  dieline: DielineGeometry,
  mappingResult?: PanelMappingResult | null
): PackagingBlueprint {
  const thicknessMm = Math.max(0.2, config.thicknessMm);
  const t = mmToSceneUnits(thicknessMm);

  if (config.sourceMode === 'imported' && mappingResult && mappingResult.nodes.length > 0) {
    return buildBlueprintFromMapping(dieline, mappingResult, thicknessMm, t);
  }

  const L = dieline.effectiveLengthMm;
  const W = dieline.effectiveWidthMm;
  const H = dieline.effectiveHeightMm;
  const creaseLines = dieline.creaseLines;
  const overrides = new Map<string, MappedPanelNode>(
    (mappingResult?.nodes ?? []).map((n) => [n.id, n])
  );

  const angleFor = (id: string, fallbackDeg: number): number => {
    const ov = overrides.get(id);
    if (ov && Number.isFinite(ov.foldAngleDeg) && ov.foldAngleDeg !== 0) {
      return ov.foldAngleDeg;
    }
    return fallbackDeg;
  };

  if (config.templateId === 'tuck_end_box') {
    return buildRectangularFoldingCartonBlueprint(L, W, H, thicknessMm, t, creaseLines, angleFor);
  }
  if (config.templateId === 'gift_bag') {
    return buildPaperGiftBagBlueprint(L, W, H, thicknessMm, t, creaseLines, angleFor);
  }
  if (config.templateId === 'mailer_box') {
    return buildMailerBoxBlueprint(L, W, H, thicknessMm, t, creaseLines, angleFor);
  }
  return buildSleeveBoxBlueprint(L, W, H, thicknessMm, t, creaseLines, angleFor);
}

/**
 * 1. Rectangular Folding Carton (ECMA A20.20 / Tuck-End Box)
 * Hierarchical panel tree rooted at Bottom Lid, connected across crease lines:
 *   bottom_lid -> [bottom_tuck, back]
 *   back -> [right, left]
 *   right -> [front, top_dust_right, bottom_dust_right]
 *   front -> [glue, top_lid]
 *   top_lid -> [top_tuck]
 *   left -> [top_dust_left, bottom_dust_left]
 */
function buildRectangularFoldingCartonBlueprint(
  L: number,
  W: number,
  H: number,
  thicknessMm: number,
  t: number,
  creaseLines: DielineLine[],
  angleFor: (id: string, def: number) => number
): PackagingBlueprint {
  const pad = 16;
  const glueW = Math.min(18, Math.max(12, W * 0.25));
  const tuckH = Math.min(26, Math.max(15, W * 0.32));
  const dustH = Math.min(W * 0.68, L * 0.45);
  const topSpace = W + tuckH;

  const xGlue = pad;
  const xFront = xGlue + glueW;
  const xRight = xFront + L;
  const xBack = xRight + W;
  const xLeft = xBack + L;
  const yTop = pad + topSpace;
  const yBot = yTop + H;

  const r = Math.min(6, tuckH * 0.35);
  const dustInset = Math.min(5, W * 0.1);

  const rootPanel: PanelNodeSpec = {
    id: 'bottom_lid',
    name: 'Bottom Lid',
    role: 'bottom',
    widthMm: L,
    heightMm: W,
    widthUnits: mmToSceneUnits(L),
    heightUnits: mmToSceneUnits(W),
    thicknessUnits: t,
    rectMm: { x: xBack, y: yBot, width: L, height: W },
    localOrigin: [0, 0, 0],
    pivotPosition: [0, t / 2, 0],
    orientation: 'bottom',
    isAnchor: true,
    isInternal: false,
    parentId: null,
    hingeEdge: null,
    foldDirection: 'valley',
    foldAxis: 'x',
    targetAngleRad: 0,
    targetAngleDeg: 0,
    startPhase: 0,
    endPhase: 0.1,
    depth: 0,
    children: [],
  };

  // Bottom Tuck Flap (tucks inside front bottom without exterior protrusion)
  const botTuckW = Math.max(10, L - thicknessMm * 2.6);
  createChildPanelNode({
    id: 'bottom_tuck',
    name: 'Bottom Tuck Flap',
    role: 'flap',
    parent: rootPanel,
    hingeEdge: 'bottom',
    isInternal: true,
    widthMm: botTuckW,
    heightMm: tuckH,
    rectMm: { x: xBack + thicknessMm * 1.3, y: yBot + W, width: botTuckW, height: tuckH },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('bottom_tuck', 95),
    startPhase: 0.30,
    endPhase: 0.64,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.5, -t * 1.4],
    shapePolygonMm: [
      { x: 0, y: 0 },
      { x: botTuckW, y: 0 },
      { x: botTuckW - r, y: tuckH },
      { x: r, y: tuckH },
    ],
  });

  // Back Wall (folds up 90 deg from bottom_lid top crease)
  const backPanel = createChildPanelNode({
    id: 'back',
    name: 'Back Panel',
    role: 'back',
    parent: rootPanel,
    hingeEdge: 'top',
    widthMm: L,
    heightMm: H,
    rectMm: { x: xBack, y: yTop, width: L, height: H },
    creaseLines,
    orientation: 'back',
    targetAngleDeg: angleFor('back', 90),
    startPhase: 0.0,
    endPhase: 0.40,
    thicknessUnits: t,
  });

  // Right Side Wall (on back's left crease in flat dieline)
  const rightPanel = createChildPanelNode({
    id: 'right',
    name: 'Right Side',
    role: 'right',
    parent: backPanel,
    hingeEdge: 'left',
    widthMm: W,
    heightMm: H,
    rectMm: { x: xRight, y: yTop, width: W, height: H },
    creaseLines,
    orientation: 'right',
    targetAngleDeg: angleFor('right', 90),
    startPhase: 0.08,
    endPhase: 0.48,
    thicknessUnits: t,
  });

  // Left Side Wall (on back's right crease in flat dieline)
  const leftPanel = createChildPanelNode({
    id: 'left',
    name: 'Left Side',
    role: 'left',
    parent: backPanel,
    hingeEdge: 'right',
    widthMm: W,
    heightMm: H,
    rectMm: { x: xLeft, y: yTop, width: W, height: H },
    creaseLines,
    orientation: 'left',
    targetAngleDeg: angleFor('left', 90),
    startPhase: 0.08,
    endPhase: 0.48,
    thicknessUnits: t,
  });

  // Front Wall (on right's left crease)
  const frontPanel = createChildPanelNode({
    id: 'front',
    name: 'Front Panel',
    role: 'front',
    parent: rightPanel,
    hingeEdge: 'left',
    widthMm: L,
    heightMm: H,
    rectMm: { x: xFront, y: yTop, width: L, height: H },
    creaseLines,
    orientation: 'front',
    targetAngleDeg: angleFor('front', 90),
    startPhase: 0.16,
    endPhase: 0.56,
    thicknessUnits: t,
  });

  // Glue Seam Flap (on front's left crease, tucks strictly inside left wall)
  createChildPanelNode({
    id: 'glue',
    name: 'Glue Flap',
    role: 'glue_flap',
    parent: frontPanel,
    hingeEdge: 'left',
    isInternal: true,
    widthMm: glueW,
    heightMm: Math.max(10, H - thicknessMm * 2.2),
    rectMm: { x: xGlue, y: yTop + thicknessMm * 1.1, width: glueW, height: H - thicknessMm * 2.2 },
    creaseLines,
    orientation: 'flat',
    targetAngleDeg: angleFor('glue', 92),
    startPhase: 0.28,
    endPhase: 0.62,
    thicknessUnits: t,
    thicknessClearanceOffset: [t * 1.5, t * 1.1, 0],
    shapePolygonMm: [
      { x: 0, y: 6 },
      { x: glueW, y: 0 },
      { x: glueW, y: Math.max(10, H - thicknessMm * 2.2) },
      { x: 0, y: Math.max(4, H - thicknessMm * 2.2 - 6) },
    ],
  });

  // Dust Flaps (Top & Bottom on Left & Right walls)
  const dustW = Math.max(10, W - thicknessMm * 2.2);
  const dustShape: PanelShapePoint[] = [
    { x: dustInset, y: 0 },
    { x: dustW - 3, y: 0 },
    { x: dustW, y: dustH },
    { x: 0, y: dustH },
  ];
  const dustShapeTop: PanelShapePoint[] = [
    { x: 3, y: 0 },
    { x: dustW - dustInset, y: 0 },
    { x: dustW, y: dustH },
    { x: 0, y: dustH },
  ];

  createChildPanelNode({
    id: 'top_dust_right',
    name: 'Top Dust Flap (R)',
    role: 'flap',
    parent: rightPanel,
    hingeEdge: 'top',
    isInternal: true,
    widthMm: dustW,
    heightMm: dustH,
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('top_dust_right', 91),
    startPhase: 0.40,
    endPhase: 0.68,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, -t * 0.55],
    shapePolygonMm: dustShapeTop,
  });

  createChildPanelNode({
    id: 'bottom_dust_right',
    name: 'Bottom Dust Flap (R)',
    role: 'flap',
    parent: rightPanel,
    hingeEdge: 'bottom',
    isInternal: true,
    widthMm: dustW,
    heightMm: dustH,
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('bottom_dust_right', 91),
    startPhase: 0.22,
    endPhase: 0.52,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, t * 0.55],
    shapePolygonMm: dustShape,
  });

  createChildPanelNode({
    id: 'top_dust_left',
    name: 'Top Dust Flap (L)',
    role: 'flap',
    parent: leftPanel,
    hingeEdge: 'top',
    isInternal: true,
    widthMm: dustW,
    heightMm: dustH,
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('top_dust_left', 91),
    startPhase: 0.40,
    endPhase: 0.68,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, -t * 0.55],
    shapePolygonMm: dustShapeTop,
  });

  createChildPanelNode({
    id: 'bottom_dust_left',
    name: 'Bottom Dust Flap (L)',
    role: 'flap',
    parent: leftPanel,
    hingeEdge: 'bottom',
    isInternal: true,
    widthMm: dustW,
    heightMm: dustH,
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('bottom_dust_left', 91),
    startPhase: 0.22,
    endPhase: 0.52,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, t * 0.55],
    shapePolygonMm: dustShape,
  });

  // Top Lid (hinged on front top crease, rests cleanly on top wall rims and stops behind back wall inner face)
  const topLidH = Math.max(12, W - thicknessMm * 1.6);
  const topLid = createChildPanelNode({
    id: 'top_lid',
    name: 'Top Lid',
    role: 'top',
    parent: frontPanel,
    hingeEdge: 'top',
    widthMm: L,
    heightMm: topLidH,
    rectMm: { x: xFront, y: pad + tuckH, width: L, height: W },
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('top_lid', 90),
    startPhase: 0.56,
    endPhase: 1.0,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, 0, -t * 0.5],
  });

  // Top Tuck Flap (hinged on top_lid free edge, pre-bends inward before top_lid closes inside back wall)
  const topTuckW = Math.max(10, L - thicknessMm * 2.6);
  createChildPanelNode({
    id: 'top_tuck',
    name: 'Top Tuck Flap',
    role: 'flap',
    parent: topLid,
    hingeEdge: 'top',
    isInternal: true,
    widthMm: topTuckW,
    heightMm: tuckH,
    rectMm: { x: xFront + thicknessMm * 1.3, y: pad, width: topTuckW, height: tuckH },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('top_tuck', 95),
    startPhase: 0.42,
    endPhase: 0.72,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.5, 0],
    shapePolygonMm: [
      { x: r, y: 0 },
      { x: topTuckW - r, y: 0 },
      { x: topTuckW, y: tuckH },
      { x: 0, y: tuckH },
    ],
  });

  const Lu = mmToSceneUnits(L);
  const Wu = mmToSceneUnits(W);
  const Hu = mmToSceneUnits(H);
  const maxSpan = Math.max(Lu * 2 + Wu * 2, Hu + Wu * 2, Hu);

  return finalizeBlueprint(
    'tuck_end_box',
    rootPanel,
    [],
    thicknessMm,
    t,
    Math.max(1.15, maxSpan * 0.56),
    Hu * 0.5
  );
}

/**
 * 2. Paper Gift Bag (BAG-101)
 * Hierarchical panel tree rooted at Bottom Base, featuring:
 * - Separate front & back faces with top turnover cuffs + punched cord holes
 * - Split left & right gusset panels with realistic V-pleat fold angles
 * - Bottom fold flaps and glue seam
 * - Parametric twisted handle cords attached to front & back panels
 */
function buildPaperGiftBagBlueprint(
  L: number,
  W: number,
  H: number,
  thicknessMm: number,
  t: number,
  creaseLines: DielineLine[],
  angleFor: (id: string, def: number) => number
): PackagingBlueprint {
  const pad = 16;
  const glueW = Math.min(20, Math.max(14, W * 0.25));
  const cuffH = Math.min(36, Math.max(22, H * 0.14));
  const bottomFlapH = W * 0.48;

  const xGlue = pad;
  const xFront = xGlue + glueW;
  const xRight = xFront + L;
  const xBack = xRight + W;
  const xLeft = xBack + L;
  const yTop = pad + cuffH;
  const yBot = yTop + H;

  const holeOffsetFromTopMm = 18;
  const holeInsetMm = Math.min(L * 0.28, 36);
  const holeRadiusMm = 2.8;

  const rootPanel: PanelNodeSpec = {
    id: 'bottom',
    name: 'Bottom Fold',
    role: 'bottom',
    widthMm: L,
    heightMm: W,
    widthUnits: mmToSceneUnits(L),
    heightUnits: mmToSceneUnits(W),
    thicknessUnits: t,
    rectMm: { x: xFront, y: yBot, width: L, height: W },
    localOrigin: [0, 0, 0],
    pivotPosition: [0, t / 2, 0],
    orientation: 'bottom',
    isAnchor: true,
    isInternal: false,
    parentId: null,
    hingeEdge: null,
    foldDirection: 'valley',
    foldAxis: 'x',
    targetAngleRad: 0,
    targetAngleDeg: 0,
    startPhase: 0,
    endPhase: 0.1,
    depth: 0,
    children: [],
  };

  // Front Panel
  const frontPanel = createChildPanelNode({
    id: 'front',
    name: 'Front Face',
    role: 'front',
    parent: rootPanel,
    hingeEdge: 'bottom',
    widthMm: L,
    heightMm: H,
    rectMm: { x: xFront, y: yTop, width: L, height: H },
    creaseLines,
    orientation: 'front',
    targetAngleDeg: angleFor('front', 90),
    startPhase: 0.0,
    endPhase: 0.58,
    thicknessUnits: t,
    holesMm: [
      { cx: holeInsetMm, cy: H - holeOffsetFromTopMm, r: holeRadiusMm },
      { cx: L - holeInsetMm, cy: H - holeOffsetFromTopMm, r: holeRadiusMm },
    ],
  });

  // Front Top Turnover Cuff (folds 174 deg inward inside the rim)
  const cuffW = Math.max(10, L - thicknessMm * 2);
  createChildPanelNode({
    id: 'front_cuff',
    name: 'Front Turnover Cuff',
    role: 'top',
    parent: frontPanel,
    hingeEdge: 'bottom',
    widthMm: cuffW,
    heightMm: cuffH,
    rectMm: { x: xFront + thicknessMm, y: pad, width: cuffW, height: cuffH },
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('front_cuff', 174),
    startPhase: 0.45,
    endPhase: 0.92,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.45, -t * 0.3],
    holesMm: [
      { cx: Math.max(8, holeInsetMm - thicknessMm), cy: holeOffsetFromTopMm, r: holeRadiusMm },
      { cx: Math.max(12, cuffW - (holeInsetMm - thicknessMm)), cy: holeOffsetFromTopMm, r: holeRadiusMm },
    ],
  });

  // Glue Seam along front left edge
  createChildPanelNode({
    id: 'glue',
    name: 'Glue Seam',
    role: 'glue_flap',
    parent: frontPanel,
    hingeEdge: 'left',
    widthMm: glueW,
    heightMm: Math.max(10, H - thicknessMm * 2),
    rectMm: { x: xGlue, y: yTop + thicknessMm, width: glueW, height: H - thicknessMm * 2 },
    creaseLines,
    orientation: 'flat',
    targetAngleDeg: angleFor('glue', 92),
    startPhase: 0.25,
    endPhase: 0.72,
    thicknessUnits: t,
    thicknessClearanceOffset: [t * 1.5, t * 1.1, 0],
    shapePolygonMm: [
      { x: 0, y: 6 },
      { x: glueW, y: 0 },
      { x: glueW, y: Math.max(10, H - thicknessMm * 2) },
      { x: 0, y: Math.max(4, H - thicknessMm * 2 - 6) },
    ],
  });

  // Back Panel
  const backPanel = createChildPanelNode({
    id: 'back',
    name: 'Back Face',
    role: 'back',
    parent: rootPanel,
    hingeEdge: 'top',
    widthMm: L,
    heightMm: H,
    rectMm: { x: xBack, y: yTop, width: L, height: H },
    creaseLines,
    orientation: 'back',
    targetAngleDeg: angleFor('back', 90),
    startPhase: 0.0,
    endPhase: 0.58,
    thicknessUnits: t,
    holesMm: [
      { cx: holeInsetMm, cy: holeOffsetFromTopMm, r: holeRadiusMm },
      { cx: L - holeInsetMm, cy: holeOffsetFromTopMm, r: holeRadiusMm },
    ],
  });

  // Back Top Turnover Cuff
  createChildPanelNode({
    id: 'back_cuff',
    name: 'Back Turnover Cuff',
    role: 'top',
    parent: backPanel,
    hingeEdge: 'top',
    widthMm: cuffW,
    heightMm: cuffH,
    rectMm: { x: xBack + thicknessMm, y: pad, width: cuffW, height: cuffH },
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('back_cuff', 174),
    startPhase: 0.45,
    endPhase: 0.92,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.45, t * 0.3],
    holesMm: [
      { cx: Math.max(8, holeInsetMm - thicknessMm), cy: cuffH - holeOffsetFromTopMm, r: holeRadiusMm },
      { cx: Math.max(12, cuffW - (holeInsetMm - thicknessMm)), cy: cuffH - holeOffsetFromTopMm, r: holeRadiusMm },
    ],
  });

  // Split Left Gusset (front half + back half + top cuffs)
  const halfW = W / 2;
  const leftGussetFront = createChildPanelNode({
    id: 'left_gusset_front',
    name: 'Left Gusset (Front)',
    role: 'gusset',
    parent: rootPanel,
    hingeEdge: 'left',
    widthMm: H,
    heightMm: halfW,
    rectMm: { x: xLeft, y: yTop, width: halfW, height: H },
    creaseLines,
    orientation: 'left',
    targetAngleDeg: angleFor('left_gusset_front', 90),
    startPhase: 0.08,
    endPhase: 0.68,
    thicknessUnits: t,
    edgeOffsetMm: halfW / 2,
  });

  createChildPanelNode({
    id: 'left_cuff_front',
    name: 'Left Gusset Cuff (F)',
    role: 'top',
    parent: leftGussetFront,
    hingeEdge: 'left',
    widthMm: cuffH,
    heightMm: Math.max(6, halfW - thicknessMm),
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('left_cuff_front', 174),
    startPhase: 0.48,
    endPhase: 0.92,
    thicknessUnits: t,
    thicknessClearanceOffset: [t * 0.3, t * 0.45, 0],
  });

  const leftGussetBack = createChildPanelNode({
    id: 'left_gusset_back',
    name: 'Left Gusset (Back)',
    role: 'gusset',
    parent: rootPanel,
    hingeEdge: 'left',
    widthMm: H,
    heightMm: halfW,
    rectMm: { x: xLeft + halfW, y: yTop, width: halfW, height: H },
    creaseLines,
    orientation: 'left',
    targetAngleDeg: angleFor('left_gusset_back', 90),
    startPhase: 0.08,
    endPhase: 0.68,
    thicknessUnits: t,
    edgeOffsetMm: -halfW / 2,
  });

  createChildPanelNode({
    id: 'left_cuff_back',
    name: 'Left Gusset Cuff (B)',
    role: 'top',
    parent: leftGussetBack,
    hingeEdge: 'left',
    widthMm: cuffH,
    heightMm: Math.max(6, halfW - thicknessMm),
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('left_cuff_back', 174),
    startPhase: 0.48,
    endPhase: 0.92,
    thicknessUnits: t,
    thicknessClearanceOffset: [t * 0.3, t * 0.45, 0],
  });

  // Split Right Gusset (front half + back half + top cuffs)
  const rightGussetFront = createChildPanelNode({
    id: 'right_gusset_front',
    name: 'Right Gusset (Front)',
    role: 'gusset',
    parent: rootPanel,
    hingeEdge: 'right',
    widthMm: H,
    heightMm: halfW,
    rectMm: { x: xRight, y: yTop, width: halfW, height: H },
    creaseLines,
    orientation: 'right',
    targetAngleDeg: angleFor('right_gusset_front', 90),
    startPhase: 0.08,
    endPhase: 0.68,
    thicknessUnits: t,
    edgeOffsetMm: halfW / 2,
  });

  createChildPanelNode({
    id: 'right_cuff_front',
    name: 'Right Gusset Cuff (F)',
    role: 'top',
    parent: rightGussetFront,
    hingeEdge: 'right',
    widthMm: cuffH,
    heightMm: Math.max(6, halfW - thicknessMm),
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('right_cuff_front', 174),
    startPhase: 0.48,
    endPhase: 0.92,
    thicknessUnits: t,
    thicknessClearanceOffset: [-t * 0.3, t * 0.45, 0],
  });

  const rightGussetBack = createChildPanelNode({
    id: 'right_gusset_back',
    name: 'Right Gusset (Back)',
    role: 'gusset',
    parent: rootPanel,
    hingeEdge: 'right',
    widthMm: H,
    heightMm: halfW,
    rectMm: { x: xRight + halfW, y: yTop, width: halfW, height: H },
    creaseLines,
    orientation: 'right',
    targetAngleDeg: angleFor('right_gusset_back', 90),
    startPhase: 0.08,
    endPhase: 0.68,
    thicknessUnits: t,
    edgeOffsetMm: -halfW / 2,
  });

  createChildPanelNode({
    id: 'right_cuff_back',
    name: 'Right Gusset Cuff (B)',
    role: 'top',
    parent: rightGussetBack,
    hingeEdge: 'right',
    widthMm: cuffH,
    heightMm: Math.max(6, halfW - thicknessMm),
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('right_cuff_back', 174),
    startPhase: 0.48,
    endPhase: 0.92,
    thicknessUnits: t,
    thicknessClearanceOffset: [-t * 0.3, t * 0.45, 0],
  });

  // Bottom Reinforcement Fold Flaps inside bag base
  createChildPanelNode({
    id: 'bottom_inner_flap',
    name: 'Bottom Reinforcement Flap',
    role: 'flap',
    parent: frontPanel,
    hingeEdge: 'top',
    widthMm: Math.max(10, L - thicknessMm * 2),
    heightMm: bottomFlapH,
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('bottom_inner_flap', 90),
    startPhase: 0.35,
    endPhase: 0.78,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, 0],
  });

  // Handle Cords anchored cleanly at punched hole coordinates on Front & Back
  const Lu = mmToSceneUnits(L);
  const Wu = mmToSceneUnits(W);
  const Hu = mmToSceneUnits(H);
  const span = Math.max(0.24, Lu - mmToSceneUnits(holeInsetMm * 2));
  const arch = Math.min(0.45, Math.max(0.22, Hu * 0.22));
  const cordRadius = Math.max(0.011, Math.min(0.018, Lu * 0.012));

  const frontHoleZ = Hu - mmToSceneUnits(holeOffsetFromTopMm);
  const backHoleZ = -(Hu - mmToSceneUnits(holeOffsetFromTopMm));

  const cords: AccessoryCordSpec[] = [
    {
      id: 'cord-front',
      parentPanelId: 'front',
      radius: cordRadius,
      points: [
        [-span / 2, -t * 0.25, frontHoleZ],
        [-span * 0.38, -t * 0.35, frontHoleZ + arch * 0.72],
        [0, -t * 0.35, frontHoleZ + arch],
        [span * 0.38, -t * 0.35, frontHoleZ + arch * 0.72],
        [span / 2, -t * 0.25, frontHoleZ],
      ],
    },
    {
      id: 'cord-back',
      parentPanelId: 'back',
      radius: cordRadius,
      points: [
        [-span / 2, -t * 0.25, backHoleZ],
        [-span * 0.38, -t * 0.35, backHoleZ - arch * 0.72],
        [0, -t * 0.35, backHoleZ - arch],
        [span * 0.38, -t * 0.35, backHoleZ - arch * 0.72],
        [span / 2, -t * 0.25, backHoleZ],
      ],
    },
  ];

  const maxSpan = Math.max(Lu + Hu * 2, Wu + Hu * 2, Hu);

  return finalizeBlueprint(
    'gift_bag',
    rootPanel,
    cords,
    thicknessMm,
    t,
    Math.max(1.25, maxSpan * 0.56),
    Hu * 0.52
  );
}

/**
 * 3. Mailer Box (FEFCO 0427)
 */
function buildMailerBoxBlueprint(
  L: number,
  W: number,
  H: number,
  thicknessMm: number,
  t: number,
  creaseLines: DielineLine[],
  angleFor: (id: string, def: number) => number
): PackagingBlueprint {
  const pad = 16;
  const dustH = Math.min(H * 0.82, W * 0.34);
  const earW = Math.min(H * 0.68, 34);
  const frontTuck = Math.min(H * 0.85, 42);
  const rollH = Math.max(12, H - thicknessMm * 2.5);
  const sideInner = Math.max(12, H - thicknessMm * 2.5);
  const chamfer = Math.min(8, H * 0.2);
  const tabNotch = Math.min(10, L * 0.08);

  const bx = pad + sideInner + H;
  const by = pad + frontTuck + W + H;

  const rootPanel: PanelNodeSpec = {
    id: 'bottom',
    name: 'Bottom Base',
    role: 'bottom',
    widthMm: L,
    heightMm: W,
    widthUnits: mmToSceneUnits(L),
    heightUnits: mmToSceneUnits(W),
    thicknessUnits: t,
    rectMm: { x: bx, y: by, width: L, height: W },
    localOrigin: [0, 0, 0],
    pivotPosition: [0, t / 2, 0],
    orientation: 'bottom',
    isAnchor: true,
    isInternal: false,
    parentId: null,
    hingeEdge: null,
    foldDirection: 'valley',
    foldAxis: 'x',
    targetAngleRad: 0,
    targetAngleDeg: 0,
    startPhase: 0,
    endPhase: 0.1,
    depth: 0,
    children: [],
  };

  // Front & Back structural walls fold upward 90 deg from Bottom Base
  const frontPanel = createChildPanelNode({
    id: 'front',
    name: 'Front Wall',
    role: 'front',
    parent: rootPanel,
    hingeEdge: 'bottom',
    widthMm: L,
    heightMm: H,
    rectMm: { x: bx, y: by + W, width: L, height: H },
    creaseLines,
    orientation: 'front',
    targetAngleDeg: angleFor('front', 90),
    startPhase: 0.06,
    endPhase: 0.40,
    thicknessUnits: t,
  });

  // Front Inner Roll folds 179 deg inward flush against interior face of Front Wall
  const frontRollW = Math.max(10, L - thicknessMm * 5.4);
  createChildPanelNode({
    id: 'front_roll',
    name: 'Front Inner Roll',
    role: 'flap',
    parent: frontPanel,
    hingeEdge: 'bottom',
    isInternal: true,
    widthMm: frontRollW,
    heightMm: rollH,
    rectMm: { x: bx + thicknessMm * 2.7, y: by + W + H, width: frontRollW, height: rollH },
    creaseLines,
    orientation: 'front',
    targetAngleDeg: angleFor('front_roll', 179),
    startPhase: 0.38,
    endPhase: 0.66,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.5, 0],
    localOriginOffset: [0, -t * 0.5, 0],
    shapePolygonMm: [
      { x: 0, y: 0 },
      { x: frontRollW, y: 0 },
      { x: frontRollW - 4, y: rollH },
      { x: frontRollW * 0.75, y: rollH },
      { x: frontRollW * 0.75 - 4, y: rollH - tabNotch },
      { x: frontRollW * 0.25 + 4, y: rollH - tabNotch },
      { x: frontRollW * 0.25, y: rollH },
      { x: 4, y: rollH },
    ],
  });

  const backPanel = createChildPanelNode({
    id: 'back',
    name: 'Back Wall',
    role: 'back',
    parent: rootPanel,
    hingeEdge: 'top',
    widthMm: L,
    heightMm: H,
    rectMm: { x: bx, y: by - H, width: L, height: H },
    creaseLines,
    orientation: 'back',
    targetAngleDeg: angleFor('back', 90),
    startPhase: 0.06,
    endPhase: 0.40,
    thicknessUnits: t,
  });

  // Top Lid folds across the top rim, stopping right behind Front Inner Roll's inner plane
  const topLidH = Math.max(20, W - thicknessMm * 2.4);
  const topLid = createChildPanelNode({
    id: 'top',
    name: 'Top Lid',
    role: 'top',
    parent: backPanel,
    hingeEdge: 'top',
    widthMm: L,
    heightMm: topLidH,
    rectMm: { x: bx, y: pad + frontTuck, width: L, height: W },
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('top', 90),
    startPhase: 0.56,
    endPhase: 1.0,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, 0, -t * 0.5],
  });

  // Front Tuck Flap pre-bends 96 deg downward/inward before Top Lid finishes lowering into the locking cavity behind Front Inner Roll
  const topTuckW = Math.max(10, L - thicknessMm * 5.6);
  createChildPanelNode({
    id: 'top_tuck',
    name: 'Front Tuck Flap',
    role: 'flap',
    parent: topLid,
    hingeEdge: 'top',
    isInternal: true,
    widthMm: topTuckW,
    heightMm: frontTuck,
    rectMm: { x: bx + thicknessMm * 2.8, y: pad, width: topTuckW, height: frontTuck },
    creaseLines,
    orientation: 'front',
    targetAngleDeg: angleFor('top_tuck', 96),
    startPhase: 0.42,
    endPhase: 0.72,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.5, 0],
    shapePolygonMm: [
      { x: chamfer + 6, y: 0 },
      { x: topTuckW - chamfer - 6, y: 0 },
      { x: topTuckW - chamfer, y: chamfer },
      { x: topTuckW, y: frontTuck },
      { x: 0, y: frontTuck },
      { x: chamfer, y: chamfer },
    ],
  });

  // Top Lid Ears fold inward inside Left/Right Inner Rolls with strict board-thickness inset
  const earH = Math.max(20, topLidH * 0.68);
  createChildPanelNode({
    id: 'ear_left',
    name: 'Top Ear Left',
    role: 'flap',
    parent: topLid,
    hingeEdge: 'left',
    isInternal: true,
    widthMm: earW,
    heightMm: earH,
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('ear_left', 92),
    startPhase: 0.44,
    endPhase: 0.76,
    thicknessUnits: t,
    thicknessClearanceOffset: [t * 3.7, t * 0.5, 0],
    localOriginOffset: [0, -t * 0.5, 0],
    shapePolygonMm: [
      { x: 0, y: chamfer },
      { x: earW, y: 0 },
      { x: earW, y: earH },
      { x: 0, y: earH - chamfer },
    ],
  });

  createChildPanelNode({
    id: 'ear_right',
    name: 'Top Ear Right',
    role: 'flap',
    parent: topLid,
    hingeEdge: 'right',
    isInternal: true,
    widthMm: earW,
    heightMm: earH,
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('ear_right', 92),
    startPhase: 0.44,
    endPhase: 0.76,
    thicknessUnits: t,
    thicknessClearanceOffset: [-t * 3.7, t * 0.5, 0],
    localOriginOffset: [0, -t * 0.5, 0],
    shapePolygonMm: [
      { x: 0, y: 0 },
      { x: earW, y: chamfer },
      { x: earW, y: earH - chamfer },
      { x: 0, y: earH },
    ],
  });

  // Left Wall & Side Inner Roll + Front/Back Dust Flaps
  const sideWallLen = Math.max(15, W - thicknessMm * 1.1);
  const leftPanel = createChildPanelNode({
    id: 'left',
    name: 'Left Wall',
    role: 'left',
    parent: rootPanel,
    hingeEdge: 'left',
    widthMm: H,
    heightMm: sideWallLen,
    rectMm: { x: bx - H, y: by, width: H, height: W },
    creaseLines,
    orientation: 'left',
    targetAngleDeg: angleFor('left', 90),
    startPhase: 0.0,
    endPhase: 0.34,
    thicknessUnits: t,
  });

  const sideInnerLen = Math.max(15, W - thicknessMm * 2.4);
  createChildPanelNode({
    id: 'left_inner',
    name: 'Left Inner Roll',
    role: 'flap',
    parent: leftPanel,
    hingeEdge: 'left',
    isInternal: true,
    widthMm: sideInner,
    heightMm: sideInnerLen,
    rectMm: { x: bx - H - sideInner, y: by, width: sideInner, height: W },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('left_inner', 179),
    startPhase: 0.38,
    endPhase: 0.66,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 1.05, 0],
    localOriginOffset: [0, -t * 1.05, 0],
    shapePolygonMm: [
      { x: 0, y: 4 },
      { x: sideInner, y: 0 },
      { x: sideInner, y: sideInnerLen },
      { x: 0, y: sideInnerLen - 4 },
    ],
  });

  const dustWidthMm = Math.max(10, H - thicknessMm * 2.2);
  createChildPanelNode({
    id: 'dust_left_back',
    name: 'Left Back Dust Flap',
    role: 'flap',
    parent: leftPanel,
    hingeEdge: 'top',
    isInternal: true,
    widthMm: dustWidthMm,
    heightMm: dustH,
    rectMm: { x: bx - H, y: by - dustH, width: H, height: dustH },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('dust_left_back', 91),
    startPhase: 0.20,
    endPhase: 0.50,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, t * 1.1],
    shapePolygonMm: [
      { x: chamfer, y: 0 },
      { x: dustWidthMm, y: 0 },
      { x: dustWidthMm, y: dustH },
      { x: 0, y: dustH },
    ],
  });

  createChildPanelNode({
    id: 'dust_left_front',
    name: 'Left Front Dust Flap',
    role: 'flap',
    parent: leftPanel,
    hingeEdge: 'bottom',
    isInternal: true,
    widthMm: dustWidthMm,
    heightMm: dustH,
    rectMm: { x: bx - H, y: by + W, width: H, height: dustH },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('dust_left_front', 91),
    startPhase: 0.20,
    endPhase: 0.50,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, -t * 1.1],
    shapePolygonMm: [
      { x: 0, y: 0 },
      { x: dustWidthMm, y: 0 },
      { x: dustWidthMm, y: dustH },
      { x: chamfer, y: dustH },
    ],
  });

  // Right Wall & Side Inner Roll + Front/Back Dust Flaps
  const rightPanel = createChildPanelNode({
    id: 'right',
    name: 'Right Wall',
    role: 'right',
    parent: rootPanel,
    hingeEdge: 'right',
    widthMm: H,
    heightMm: sideWallLen,
    rectMm: { x: bx + L, y: by, width: H, height: W },
    creaseLines,
    orientation: 'right',
    targetAngleDeg: angleFor('right', 90),
    startPhase: 0.0,
    endPhase: 0.34,
    thicknessUnits: t,
  });

  createChildPanelNode({
    id: 'right_inner',
    name: 'Right Inner Roll',
    role: 'flap',
    parent: rightPanel,
    hingeEdge: 'right',
    isInternal: true,
    widthMm: sideInner,
    heightMm: sideInnerLen,
    rectMm: { x: bx + L + H, y: by, width: sideInner, height: W },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('right_inner', 179),
    startPhase: 0.38,
    endPhase: 0.66,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 1.05, 0],
    localOriginOffset: [0, -t * 1.05, 0],
    shapePolygonMm: [
      { x: 0, y: 0 },
      { x: sideInner, y: 4 },
      { x: sideInner, y: sideInnerLen - 4 },
      { x: 0, y: sideInnerLen },
    ],
  });

  createChildPanelNode({
    id: 'dust_right_back',
    name: 'Right Back Dust Flap',
    role: 'flap',
    parent: rightPanel,
    hingeEdge: 'top',
    isInternal: true,
    widthMm: dustWidthMm,
    heightMm: dustH,
    rectMm: { x: bx + L, y: by - dustH, width: H, height: dustH },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('dust_right_back', 91),
    startPhase: 0.20,
    endPhase: 0.50,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, t * 1.1],
    shapePolygonMm: [
      { x: 0, y: 0 },
      { x: dustWidthMm - chamfer, y: 0 },
      { x: dustWidthMm, y: dustH },
      { x: 0, y: dustH },
    ],
  });

  createChildPanelNode({
    id: 'dust_right_front',
    name: 'Right Front Dust Flap',
    role: 'flap',
    parent: rightPanel,
    hingeEdge: 'bottom',
    isInternal: true,
    widthMm: dustWidthMm,
    heightMm: dustH,
    rectMm: { x: bx + L, y: by + W, width: H, height: dustH },
    creaseLines,
    orientation: 'flap' as PanelOrientation,
    targetAngleDeg: angleFor('dust_right_front', 91),
    startPhase: 0.20,
    endPhase: 0.50,
    thicknessUnits: t,
    thicknessClearanceOffset: [0, t * 0.55, -t * 1.1],
    shapePolygonMm: [
      { x: 0, y: 0 },
      { x: dustWidthMm, y: 0 },
      { x: dustWidthMm - chamfer, y: dustH },
      { x: 0, y: dustH },
    ],
  });

  const Lu = mmToSceneUnits(L);
  const Wu = mmToSceneUnits(W);
  const Hu = mmToSceneUnits(H);
  const maxSpan = Math.max(Lu + Hu * 2, Wu + Hu * 2, Hu);

  return finalizeBlueprint(
    'mailer_box',
    rootPanel,
    [],
    thicknessMm,
    t,
    Math.max(1.2, maxSpan * 0.62),
    Hu * 0.45
  );
}

/**
 * 4. Sleeve Box (SLV-204)
 */
function buildSleeveBoxBlueprint(
  L: number,
  W: number,
  H: number,
  thicknessMm: number,
  t: number,
  creaseLines: DielineLine[],
  angleFor: (id: string, def: number) => number
): PackagingBlueprint {
  const sL = L + thicknessMm * 2.4;
  const sH = H + thicknessMm * 2.2;
  const glueW = Math.min(18, Math.max(12, H * 0.42));

  const rootPanel: PanelNodeSpec = {
    id: 'bottom',
    name: 'Sleeve Bottom',
    role: 'bottom',
    widthMm: sL,
    heightMm: W,
    widthUnits: mmToSceneUnits(sL),
    heightUnits: mmToSceneUnits(W),
    thicknessUnits: t,
    rectMm: { x: 16 + glueW + sL + sH, y: 16, width: sL, height: W },
    localOrigin: [0, 0, 0],
    pivotPosition: [0, t / 2, 0],
    orientation: 'bottom',
    isAnchor: true,
    isInternal: false,
    parentId: null,
    hingeEdge: null,
    foldDirection: 'valley',
    foldAxis: 'x',
    targetAngleRad: 0,
    targetAngleDeg: 0,
    startPhase: 0,
    endPhase: 0.1,
    depth: 0,
    children: [],
  };

  createChildPanelNode({
    id: 'left',
    name: 'Sleeve Left Wall',
    role: 'left',
    parent: rootPanel,
    hingeEdge: 'left',
    widthMm: sH,
    heightMm: W,
    creaseLines,
    orientation: 'left',
    targetAngleDeg: angleFor('left', 90),
    startPhase: 0.25,
    endPhase: 0.65,
    thicknessUnits: t,
  });

  const rightWall = createChildPanelNode({
    id: 'right',
    name: 'Sleeve Right Wall',
    role: 'right',
    parent: rootPanel,
    hingeEdge: 'right',
    widthMm: sH,
    heightMm: W,
    creaseLines,
    orientation: 'right',
    targetAngleDeg: angleFor('right', 90),
    startPhase: 0.25,
    endPhase: 0.65,
    thicknessUnits: t,
  });

  const topWrap = createChildPanelNode({
    id: 'top',
    name: 'Sleeve Top',
    role: 'top',
    parent: rightWall,
    hingeEdge: 'right',
    widthMm: sL,
    heightMm: W,
    creaseLines,
    orientation: 'top',
    targetAngleDeg: angleFor('top', 90),
    startPhase: 0.55,
    endPhase: 0.92,
    thicknessUnits: t,
  });

  createChildPanelNode({
    id: 'glue',
    name: 'Sleeve Glue Flap',
    role: 'glue_flap',
    parent: topWrap,
    hingeEdge: 'right',
    widthMm: glueW,
    heightMm: W * 0.92,
    creaseLines,
    orientation: 'flat',
    targetAngleDeg: angleFor('glue', 86),
    startPhase: 0.72,
    endPhase: 1,
    thicknessUnits: t,
  });

  const Lu = mmToSceneUnits(L);
  const Wu = mmToSceneUnits(W);
  const Hu = mmToSceneUnits(H);
  const maxSpan = Math.max(Lu + Hu * 2, Wu + Hu * 2, Hu);

  return finalizeBlueprint(
    'sleeve_box',
    rootPanel,
    [],
    thicknessMm,
    t,
    Math.max(1.2, maxSpan * 0.6),
    Hu * 0.45
  );
}

/**
 * 5. Imported / Custom Mapped Dieline Blueprint
 * Reconstructs any custom dieline from PanelMappingResult + DielineGeometry crease lines.
 */
function buildBlueprintFromMapping(
  dieline: DielineGeometry,
  mappingResult: PanelMappingResult,
  thicknessMm: number,
  t: number
): PackagingBlueprint {
  const nodesById = new Map<string, MappedPanelNode>(
    mappingResult.nodes.map((n) => [n.id, n])
  );
  const anchor = mappingResult.nodes.find((n) => n.isAnchor) || mappingResult.nodes[0];

  const orientationFor = (node: MappedPanelNode): PanelOrientation => {
    if (node.hingeEdge === 'bottom') return 'front';
    if (node.hingeEdge === 'top') return 'back';
    if (node.hingeEdge === 'left') return 'left';
    if (node.hingeEdge === 'right') return 'right';
    return 'bottom';
  };

  const specById = new Map<string, PanelNodeSpec>();

  const rootPanel: PanelNodeSpec = {
    id: anchor.id,
    name: anchor.name,
    role: anchor.role,
    widthMm: anchor.width,
    heightMm: anchor.height,
    widthUnits: mmToSceneUnits(anchor.width),
    heightUnits: mmToSceneUnits(anchor.height),
    thicknessUnits: t,
    rectMm: { x: anchor.x, y: anchor.y, width: anchor.width, height: anchor.height },
    localOrigin: [0, 0, 0],
    pivotPosition: [0, t / 2, 0],
    orientation: 'bottom',
    isAnchor: true,
    isInternal: Boolean(anchor.isInternal),
    parentId: null,
    hingeEdge: null,
    foldDirection: anchor.foldDirection ?? 'valley',
    foldAxis: 'x',
    targetAngleRad: 0,
    targetAngleDeg: 0,
    startPhase: 0,
    endPhase: 0.1,
    depth: 0,
    children: [],
  };
  specById.set(anchor.id, rootPanel);

  const childrenByParent = new Map<string, MappedPanelNode[]>();
  for (const node of mappingResult.nodes) {
    if (node.id === anchor.id) continue;
    if (node.parentId && node.hingeEdge && nodesById.has(node.parentId) && node.parentId !== node.id) {
      const arr = childrenByParent.get(node.parentId) || [];
      arr.push(node);
      childrenByParent.set(node.parentId, arr);
    }
  }

  const visited = new Set<string>([anchor.id]);
  const queue: string[] = [anchor.id];

  while (queue.length > 0) {
    const parentId = queue.shift()!;
    const parentSpec = specById.get(parentId)!;
    const parentMapped = nodesById.get(parentId)!;
    const children = childrenByParent.get(parentId) || [];

    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);

      const edge = child.hingeEdge ?? 'top';
      const isVerticalEdge = edge === 'top' || edge === 'bottom';
      const edgeOffsetMm = isVerticalEdge
        ? (child.x + child.width / 2) - (parentMapped.x + parentMapped.width / 2)
        : (child.y + child.height / 2) - (parentMapped.y + parentMapped.height / 2);

      const childShapePolygonMm =
        child.polygonMm && child.polygonMm.length >= 3
          ? child.polygonMm.map(([px, py]) => ({
              x: px - child.x,
              y: py - child.y,
            }))
          : undefined;

      const childSpec = createChildPanelNode({
        id: child.id,
        name: child.name,
        role: child.role,
        parent: parentSpec,
        hingeEdge: edge,
        foldDirection: child.foldDirection ?? 'valley',
        isInternal: Boolean(child.isInternal),
        widthMm: child.width,
        heightMm: child.height,
        rectMm: { x: child.x, y: child.y, width: child.width, height: child.height },
        creaseLines: dieline.creaseLines,
        orientation: orientationFor(child),
        targetAngleDeg: child.foldAngleDeg,
        startPhase: child.startPhase,
        endPhase: child.endPhase,
        thicknessUnits: t,
        edgeOffsetMm,
        shapePolygonMm: childShapePolygonMm,
      });

      specById.set(child.id, childSpec);
      queue.push(child.id);
    }
  }

  const sheetW = mmToSceneUnits(dieline.sheetWidthMm);
  const sheetH = mmToSceneUnits(dieline.sheetHeightMm);
  const maxSpan = Math.max(sheetW, sheetH, 1.4);

  return finalizeBlueprint(
    'imported',
    rootPanel,
    [],
    thicknessMm,
    t,
    Math.max(1.1, maxSpan * 0.55),
    Math.min(1.2, Math.max(0.28, mmToSceneUnits(dieline.effectiveHeightMm) * 0.48))
  );
}
