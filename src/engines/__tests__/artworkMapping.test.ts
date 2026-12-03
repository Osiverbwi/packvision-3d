import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildParametricDieline } from '../../lib/dielineEngine';
import {
  createDefaultArtworkState,
  createDefaultPackagingConfig,
  createDefaultPanelArtwork,
} from '../../lib/projectRepository';
import type { TemplateId } from '../../types/packaging';
import { computeArtworkPlacement } from '../artworkCompositor';
import {
  buildPackagingBlueprint,
  createPanelBufferGeometry,
  type PanelNodeSpec,
} from '../reconstruction/GeometryBuilder';
import { applyHingeSystemProgress, createHingeSystem } from '../reconstruction/HingeSystem';
import {
  doesPanelMatchSelection,
  resolveCanonicalSelectionPanelId,
  resolveEffectivePanelArtwork,
} from '../reconstruction/PackagingMaterial';

/**
 * Helper to assemble the Three.js Object3D pivot hierarchy at foldProgress = 1
 * and return each panel's world transform matrix.
 */
function computeAssembledWorldMatrices(
  templateId: TemplateId
): {
  blueprint: ReturnType<typeof buildPackagingBlueprint>;
  meshMatrices: Map<string, THREE.Matrix4>;
} {
  const cfg = createDefaultPackagingConfig(templateId);
  const dieline = buildParametricDieline(cfg);
  const blueprint = buildPackagingBlueprint(cfg, dieline);
  const hingeSystem = createHingeSystem(blueprint);

  const rootObj = new THREE.Group();
  const pivots = new Map<string, THREE.Object3D>();

  const buildTree = (node: PanelNodeSpec, parentObj: THREE.Object3D) => {
    const grp = new THREE.Group();
    grp.name = node.id;
    grp.position.set(...node.pivotPosition);
    parentObj.add(grp);
    pivots.set(node.id, grp);
    for (const child of node.children) {
      buildTree(child, grp);
    }
  };

  buildTree(blueprint.rootPanel, rootObj);
  applyHingeSystemProgress(hingeSystem, pivots, 1);
  rootObj.updateMatrixWorld(true);

  const meshMatrices = new Map<string, THREE.Matrix4>();
  for (const [id, grp] of pivots.entries()) {
    meshMatrices.set(id, grp.matrixWorld.clone());
  }

  return { blueprint, meshMatrices };
}

/**
 * Verifies that a panel's outer-face (group 0) BufferGeometry UVs are:
 *  1) strictly bounded in [0, 1] (no bleed / wrap)
 *  2) oriented upright (v=1 at visual TOP, v=0 at visual BOTTOM)
 *  3) oriented left-to-right (u=0 at visual LEFT, u=1 at visual RIGHT) from outside viewer
 */
function assertPanelUvOrientationCorrect(
  panel: PanelNodeSpec,
  thicknessUnits: number,
  worldMatrix: THREE.Matrix4
): void {
  const geo = createPanelBufferGeometry(panel, thicknessUnits);
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
  const indexAttr = geo.getIndex()!;
  const outerGroup = geo.groups[0];
  expect(outerGroup.materialIndex).toBe(0);

  const normalMat = new THREE.Matrix3().getNormalMatrix(worldMatrix);
  const uvGradientU = new THREE.Vector3();
  const uvGradientV = new THREE.Vector3();

  // Accumulate world positions weighted by centered (u - 0.5) and (v - 0.5)
  const seenVertices = new Set<number>();
  const worldNormalAvg = new THREE.Vector3();

  for (let i = outerGroup.start; i < outerGroup.start + outerGroup.count; i++) {
    const vi = indexAttr.getX(i);
    if (seenVertices.has(vi)) continue;
    seenVertices.add(vi);

    const u = uvAttr.getX(vi);
    const v = uvAttr.getY(vi);
    expect(u).toBeGreaterThanOrEqual(-1e-4);
    expect(u).toBeLessThanOrEqual(1 + 1e-4);
    expect(v).toBeGreaterThanOrEqual(-1e-4);
    expect(v).toBeLessThanOrEqual(1 + 1e-4);

    const pWorld = new THREE.Vector3(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi)).applyMatrix4(
      worldMatrix
    );
    const nWorld = new THREE.Vector3(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi))
      .applyMatrix3(normalMat)
      .normalize();

    worldNormalAvg.add(nWorld);
    uvGradientU.addScaledVector(pWorld, u - 0.5);
    uvGradientV.addScaledVector(pWorld, v - 0.5);
  }

  worldNormalAvg.normalize();
  uvGradientU.normalize();
  uvGradientV.normalize();

  let expectedUp: THREE.Vector3;
  let expectedRight: THREE.Vector3;

  if (worldNormalAvg.y >= 0.85) {
    expectedUp = new THREE.Vector3(0, 0, -1);
    expectedRight = new THREE.Vector3(1, 0, 0);
  } else if (worldNormalAvg.y <= -0.85) {
    expectedUp = new THREE.Vector3(0, 0, 1);
    expectedRight = new THREE.Vector3(1, 0, 0);
  } else {
    const worldUp = new THREE.Vector3(0, 1, 0);
    expectedUp = worldUp
      .clone()
      .sub(worldNormalAvg.clone().multiplyScalar(worldUp.dot(worldNormalAvg)))
      .normalize();
    expectedRight = new THREE.Vector3().crossVectors(expectedUp, worldNormalAvg).normalize();
  }

  expect(uvGradientV.dot(expectedUp)).toBeGreaterThan(0.9);
  expect(uvGradientU.dot(expectedRight)).toBeGreaterThan(0.9);

  geo.dispose();
}

/**
 * Verifies upright, non-mirrored 3D UVs on either Outer (groupIndex=0) or Inner (groupIndex=1) face.
 */
function assertPanelSurfaceUvOrientationCorrect(
  panel: PanelNodeSpec,
  thicknessUnits: number,
  worldMatrix: THREE.Matrix4,
  groupIndex: 0 | 1
): void {
  const geo = createPanelBufferGeometry(panel, thicknessUnits);
  const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
  const normAttr = geo.getAttribute('normal') as THREE.BufferAttribute;
  const uvAttr = geo.getAttribute('uv') as THREE.BufferAttribute;
  const indexAttr = geo.getIndex()!;
  const faceGroup = geo.groups[groupIndex];
  expect(faceGroup.materialIndex).toBe(groupIndex);

  const normalMat = new THREE.Matrix3().getNormalMatrix(worldMatrix);
  const worldNormalAvg = new THREE.Vector3();
  const faceVerts: number[] = [];

  for (let i = faceGroup.start; i < faceGroup.start + faceGroup.count; i++) {
    const vi = indexAttr.getX(i);
    faceVerts.push(vi);
    const u = uvAttr.getX(vi);
    const v = uvAttr.getY(vi);
    expect(u).toBeGreaterThanOrEqual(-1e-4);
    expect(u).toBeLessThanOrEqual(1 + 1e-4);
    expect(v).toBeGreaterThanOrEqual(-1e-4);
    expect(v).toBeLessThanOrEqual(1 + 1e-4);

    const nWorld = new THREE.Vector3(normAttr.getX(vi), normAttr.getY(vi), normAttr.getZ(vi))
      .applyMatrix3(normalMat)
      .normalize();
    worldNormalAvg.add(nWorld);
  }

  worldNormalAvg.normalize();

  let expectedUp: THREE.Vector3;
  let expectedRight: THREE.Vector3;

  if (worldNormalAvg.y >= 0.85) {
    expectedUp = new THREE.Vector3(0, 0, -1);
    expectedRight = new THREE.Vector3(1, 0, 0);
  } else if (worldNormalAvg.y <= -0.85) {
    expectedUp = new THREE.Vector3(0, 0, 1);
    expectedRight = new THREE.Vector3(1, 0, 0);
  } else {
    const worldUp = new THREE.Vector3(0, 1, 0);
    expectedUp = worldUp
      .clone()
      .sub(worldNormalAvg.clone().multiplyScalar(worldUp.dot(worldNormalAvg)))
      .normalize();
    expectedRight = new THREE.Vector3().crossVectors(expectedUp, worldNormalAvg).normalize();
  }

  // Compute exact UV gradient wrt (expectedRight, expectedUp) on the largest triangle of this face
  let bestArea = 0;
  let gradUx = 0;
  let gradUy = 0;
  let gradVx = 0;
  let gradVy = 0;

  for (let t = 0; t + 2 < faceVerts.length; t += 3) {
    const i0 = faceVerts[t];
    const i1 = faceVerts[t + 1];
    const i2 = faceVerts[t + 2];
    const p0 = new THREE.Vector3(posAttr.getX(i0), posAttr.getY(i0), posAttr.getZ(i0)).applyMatrix4(worldMatrix);
    const p1 = new THREE.Vector3(posAttr.getX(i1), posAttr.getY(i1), posAttr.getZ(i1)).applyMatrix4(worldMatrix);
    const p2 = new THREE.Vector3(posAttr.getX(i2), posAttr.getY(i2), posAttr.getZ(i2)).applyMatrix4(worldMatrix);

    const d1 = p1.clone().sub(p0);
    const d2 = p2.clone().sub(p0);
    const r1 = d1.dot(expectedRight);
    const h1 = d1.dot(expectedUp);
    const r2 = d2.dot(expectedRight);
    const h2 = d2.dot(expectedUp);
    const det = r1 * h2 - r2 * h1;
    if (Math.abs(det) > bestArea) {
      bestArea = Math.abs(det);
      const du1 = uvAttr.getX(i1) - uvAttr.getX(i0);
      const du2 = uvAttr.getX(i2) - uvAttr.getX(i0);
      const dv1 = uvAttr.getY(i1) - uvAttr.getY(i0);
      const dv2 = uvAttr.getY(i2) - uvAttr.getY(i0);
      gradUx = (du1 * h2 - du2 * h1) / det;
      gradUy = (r1 * du2 - r2 * du1) / det;
      gradVx = (dv1 * h2 - dv2 * h1) / det;
      gradVy = (r1 * dv2 - r2 * dv1) / det;
    }
  }

  expect(bestArea).toBeGreaterThan(1e-8);
  const lenU = Math.hypot(gradUx, gradUy) || 1;
  const lenV = Math.hypot(gradVx, gradVy) || 1;
  expect(gradUx / lenU).toBeGreaterThan(0.95);
  expect(Math.abs(gradUy / lenU)).toBeLessThan(0.2);
  expect(gradVy / lenV).toBeGreaterThan(0.95);
  expect(Math.abs(gradVx / lenV)).toBeLessThan(0.2);

  geo.dispose();
}

describe('Artwork Mapping Studio — Panel Assignment, Proportions, Isolation & 3D UV Orientation', () => {
  it('assigns distinct artwork to front, back, left, right, top, and bottom panels with strict isolation', () => {
    const artwork = createDefaultArtworkState('mailer_box');
    const targetIds = ['front', 'back', 'left', 'right', 'top', 'bottom'] as const;

    for (const pid of targetIds) {
      const panelArt = createDefaultPanelArtwork('#FFFFFF');
      panelArt.mode = 'image';
      panelArt.imageDataUrl = `data:image/png;base64,MOCK_${pid.toUpperCase()}`;
      panelArt.imageFileName = `${pid}.png`;
      artwork.panels[pid] = panelArt;
    }

    for (const pid of targetIds) {
      const resolved = resolveEffectivePanelArtwork(artwork, pid);
      expect(resolved.art?.imageDataUrl).toBe(`data:image/png;base64,MOCK_${pid.toUpperCase()}`);
      expect(resolved.uvSlice).toBeUndefined();
    }

    // Removing artwork on 'front' does not leak into or alter any adjacent panel
    artwork.panels.front = createDefaultPanelArtwork('#FFFFFF');
    expect(resolveEffectivePanelArtwork(artwork, 'front').art?.mode).toBe('color');
    expect(resolveEffectivePanelArtwork(artwork, 'back').art?.imageDataUrl).toBe(
      'data:image/png;base64,MOCK_BACK'
    );
    expect(resolveEffectivePanelArtwork(artwork, 'top').art?.imageDataUrl).toBe(
      'data:image/png;base64,MOCK_TOP'
    );
  });

  it('supports independent Outside and Inside artwork mapping on lid, tuck flap, inner roll, and walls without leaking', () => {
    const artwork = createDefaultArtworkState('mailer_box');
    artwork.panels.top = {
      ...createDefaultPanelArtwork('#FFFFFF'),
      mode: 'image',
      imageDataUrl: 'data:image/png;base64,TOP_OUTSIDE',
    };
    artwork.insidePanels = {
      top: {
        ...createDefaultPanelArtwork('#F5EFE6'),
        mode: 'image',
        imageDataUrl: 'data:image/png;base64,TOP_INSIDE',
      },
      top_tuck: {
        ...createDefaultPanelArtwork('#F5EFE6'),
        mode: 'image',
        imageDataUrl: 'data:image/png;base64,TUCK_INSIDE',
      },
      front_roll: {
        ...createDefaultPanelArtwork('#F5EFE6'),
        mode: 'image',
        imageDataUrl: 'data:image/png;base64,ROLL_INSIDE',
      },
    };

    expect(resolveEffectivePanelArtwork(artwork, 'top', 'outside').art?.imageDataUrl).toBe(
      'data:image/png;base64,TOP_OUTSIDE'
    );
    expect(resolveEffectivePanelArtwork(artwork, 'top', 'inside').art?.imageDataUrl).toBe(
      'data:image/png;base64,TOP_INSIDE'
    );
    expect(resolveEffectivePanelArtwork(artwork, 'top_tuck', 'inside').art?.imageDataUrl).toBe(
      'data:image/png;base64,TUCK_INSIDE'
    );
    expect(resolveEffectivePanelArtwork(artwork, 'top_tuck', 'outside').art).toBeUndefined();
    expect(resolveEffectivePanelArtwork(artwork, 'front_roll', 'inside').art?.imageDataUrl).toBe(
      'data:image/png;base64,ROLL_INSIDE'
    );
    expect(resolveEffectivePanelArtwork(artwork, 'front', 'inside').art).toBeUndefined();
  });

  it('maps Gift Bag logical panels cleanly and splits gusset UVs without cross-panel bleeding', () => {
    const artwork = createDefaultArtworkState('gift_bag');
    artwork.panels.front = {
      ...createDefaultPanelArtwork('#FFFFFF'),
      mode: 'image',
      imageDataUrl: 'data:image/png;base64,BAG_FRONT',
    };
    artwork.panels.left_gusset = {
      ...createDefaultPanelArtwork('#FFFFFF'),
      mode: 'image',
      imageDataUrl: 'data:image/png;base64,BAG_LEFT',
    };
    artwork.panels.right_gusset = {
      ...createDefaultPanelArtwork('#FFFFFF'),
      mode: 'image',
      imageDataUrl: 'data:image/png;base64,BAG_RIGHT',
    };

    const leftBack = resolveEffectivePanelArtwork(artwork, 'left_gusset_back');
    const leftFront = resolveEffectivePanelArtwork(artwork, 'left_gusset_front');
    expect(leftBack.art?.imageDataUrl).toBe('data:image/png;base64,BAG_LEFT');
    expect(leftBack.uvSlice).toEqual([0, 0.5]);
    expect(leftFront.uvSlice).toEqual([0.5, 1]);

    const rightFront = resolveEffectivePanelArtwork(artwork, 'right_gusset_front');
    const rightBack = resolveEffectivePanelArtwork(artwork, 'right_gusset_back');
    expect(rightFront.art?.imageDataUrl).toBe('data:image/png;base64,BAG_RIGHT');
    expect(rightFront.uvSlice).toEqual([0, 0.5]);
    expect(rightBack.uvSlice).toEqual([0.5, 1]);

    // Front does not leak into back or bottom
    expect(resolveEffectivePanelArtwork(artwork, 'back').art).toBeUndefined();
    expect(resolveEffectivePanelArtwork(artwork, 'bottom').art).toBeUndefined();

    // Canonical selection mapping for 3D clicks & highlight matching
    const editableIds = new Set([
      'front',
      'back',
      'left_gusset',
      'right_gusset',
      'cuff',
      'bottom',
    ]);
    expect(resolveCanonicalSelectionPanelId('left_gusset_front', editableIds)).toBe('left_gusset');
    expect(resolveCanonicalSelectionPanelId('front_cuff', editableIds)).toBe('cuff');
    expect(doesPanelMatchSelection('left_gusset_back', 'left_gusset')).toBe(true);
    expect(doesPanelMatchSelection('right_gusset_front', 'left_gusset')).toBe(false);
  });

  it('preserves image aspect ratio in contain and cover modes across different image dimensions', () => {
    // Wide landscape image (1600x800, aspect 2:1) on a 300x300 square panel
    const wideContain = computeArtworkPlacement(300, 300, 1600, 800, {
      ...createDefaultPanelArtwork('#FFFFFF'),
      mode: 'image',
      fitMode: 'contain',
      scale: 1,
    });
    expect(wideContain.destW / wideContain.destH).toBeCloseTo(2, 4);
    expect(wideContain.destW).toBeCloseTo(300, 2);
    expect(wideContain.destH).toBeCloseTo(150, 2);

    const wideCover = computeArtworkPlacement(300, 300, 1600, 800, {
      ...createDefaultPanelArtwork('#FFFFFF'),
      mode: 'image',
      fitMode: 'cover',
      scale: 1,
    });
    expect(wideCover.destW / wideCover.destH).toBeCloseTo(2, 4);
    expect(wideCover.destW).toBeCloseTo(600, 2);
    expect(wideCover.destH).toBeCloseTo(300, 2);

    // Tall portrait image (600x1200, aspect 0.5) on a 400x200 panel with scale, rotation, and offset
    const tallScaled = computeArtworkPlacement(400, 200, 600, 1200, {
      ...createDefaultPanelArtwork('#FFFFFF'),
      mode: 'image',
      fitMode: 'contain',
      scale: 1.5,
      rotationDeg: -45,
      offsetX: 0.25,
      offsetY: -0.5,
    });
    expect(tallScaled.destW / tallScaled.destH).toBeCloseTo(0.5, 4);
    expect(tallScaled.destH).toBeCloseTo(300, 2);
    expect(tallScaled.destW).toBeCloseTo(150, 2);
    expect(tallScaled.destCenterX).toBeCloseTo(250, 2);
    expect(tallScaled.destCenterY).toBeCloseTo(50, 2);
    expect(tallScaled.rotationRad).toBeCloseTo(-Math.PI / 4, 4);
  });

  it('produces upright, non-mirrored 3D UVs on all 6 faces of Rectangular Folding Carton', () => {
    const { blueprint, meshMatrices } = computeAssembledWorldMatrices('tuck_end_box');
    const faceIds = ['front', 'back', 'left', 'right', 'top_lid', 'bottom_lid'];

    for (const id of faceIds) {
      const panel = blueprint.panelsById[id];
      const matrix = meshMatrices.get(id);
      expect(panel).toBeDefined();
      expect(matrix).toBeDefined();
      assertPanelUvOrientationCorrect(panel, blueprint.thicknessUnits, matrix!);
      assertPanelSurfaceUvOrientationCorrect(panel, blueprint.thicknessUnits, matrix!, 1);
    }
  });

  it('produces upright, non-mirrored 3D UVs on both outside and inside surfaces across Mailer Box flaps/closures and Paper Gift Bag', () => {
    const mailer = computeAssembledWorldMatrices('mailer_box');
    for (const id of [
      'front',
      'back',
      'left',
      'right',
      'top',
      'bottom',
      'top_tuck',
      'front_roll',
      'ear_left',
      'ear_right',
      'dust_left_front',
      'left_inner',
      'right_inner',
    ]) {
      const panel = mailer.blueprint.panelsById[id];
      const mat = mailer.meshMatrices.get(id)!;
      assertPanelSurfaceUvOrientationCorrect(panel, mailer.blueprint.thicknessUnits, mat, 0);
      assertPanelSurfaceUvOrientationCorrect(panel, mailer.blueprint.thicknessUnits, mat, 1);
    }

    const bag = computeAssembledWorldMatrices('gift_bag');
    for (const id of [
      'front',
      'back',
      'left_gusset_front',
      'left_gusset_back',
      'right_gusset_front',
      'right_gusset_back',
      'bottom',
    ]) {
      assertPanelUvOrientationCorrect(
        bag.blueprint.panelsById[id],
        bag.blueprint.thicknessUnits,
        bag.meshMatrices.get(id)!
      );
    }
  });
});
