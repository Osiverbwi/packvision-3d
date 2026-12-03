import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buildParametricDieline } from '../../lib/dielineEngine';
import { createDefaultPackagingConfig } from '../../lib/projectRepository';
import { FoldingAnimationController, computeSequentialPhase } from '../reconstruction/FoldingAnimation';
import {
  MM_TO_SCENE_UNITS,
  buildPackagingBlueprint,
  createPanelBufferGeometry,
  mmToSceneUnits,
  sceneUnitsToMm,
} from '../reconstruction/GeometryBuilder';
import {
  applyHingeSystemProgress,
  createHingeSystem,
  evaluateHingeAngleRad,
  setHingeTargetAngle,
  validateFoldGraph,
} from '../reconstruction/HingeSystem';
import { buildPanelMapping } from '../panelMappingEngine';
import {
  PACKAGING_MATERIAL_PRESETS,
  resolvePackagingMaterialPreset,
} from '../reconstruction/PackagingMaterial';

function collectPanelWorldVertices(
  panel: ReturnType<typeof buildPackagingBlueprint>['rootPanel'],
  worldMatrix: THREE.Matrix4,
  thicknessUnits: number
): THREE.Vector3[] {
  const geo = createPanelBufferGeometry(panel, thicknessUnits);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    pts.push(new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(worldMatrix));
  }
  geo.dispose();
  return pts;
}

function buildPivotHierarchy(blueprint: ReturnType<typeof buildPackagingBlueprint>) {
  const rootObj = new THREE.Group();
  const pivots = new Map<string, THREE.Object3D>();
  const addNode = (
    node: ReturnType<typeof buildPackagingBlueprint>['rootPanel'],
    parent: THREE.Object3D
  ) => {
    const grp = new THREE.Group();
    grp.name = node.id;
    grp.position.set(...node.pivotPosition);
    parent.add(grp);
    pivots.set(node.id, grp);
    for (const child of node.children) {
      addNode(child, grp);
    }
  };
  addNode(blueprint.rootPanel, rootObj);
  return { rootObj, pivots };
}

describe('PackVision 3D Reconstruction Engine — Rectangular Folding Carton', () => {
  it('converts millimeter dimensions consistently into 3D scene units', () => {
    expect(MM_TO_SCENE_UNITS).toBe(0.01);
    expect(mmToSceneUnits(240)).toBeCloseTo(2.4, 5);
    expect(mmToSceneUnits(1.5)).toBeCloseTo(0.015, 5);
    expect(sceneUnitsToMm(1.65)).toBeCloseTo(165, 5);
  });

  it('builds hierarchical separate-panel BufferGeometries and crease-line hinge pivots for Rectangular Folding Carton', () => {
    const config = createDefaultPackagingConfig('tuck_end_box');
    config.dimensionsMm = { length: 120, width: 80, height: 180 };
    config.thicknessMm = 0.5;
    const dieline = buildParametricDieline(config);

    const blueprint = buildPackagingBlueprint(config, dieline);
    expect(blueprint.templateId).toBe('tuck_end_box');
    expect(blueprint.rootPanel.id).toBe('bottom_lid');
    expect(blueprint.flatPanelList.length).toBeGreaterThanOrEqual(12);

    // Every panel must have its own distinct BufferGeometry with 3 material groups
    const geometries = new Set<THREE.BufferGeometry>();
    for (const panel of blueprint.flatPanelList) {
      const geo = createPanelBufferGeometry(panel, blueprint.thicknessUnits);
      expect(geo.groups.length).toBe(3);
      geo.computeBoundingBox();
      const size = new THREE.Vector3();
      geo.boundingBox!.getSize(size);
      expect(size.y).toBeCloseTo(mmToSceneUnits(0.5), 4);
      geometries.add(geo);
      geo.dispose();
    }
    expect(geometries.size).toBe(blueprint.flatPanelList.length);

    // Hinge graph must be valid & connected with crease references
    const hingeSystem = createHingeSystem(blueprint);
    expect(validateFoldGraph(hingeSystem).valid).toBe(true);
    const backHinge = hingeSystem.hingeByPanelId.get('back');
    expect(backHinge).toBeDefined();
    expect(backHinge?.creaseRef).toBeDefined();
    expect(backHinge?.pivotPosition[2]).toBeCloseTo(-mmToSceneUnits(80) / 2, 4);
  });

  it('supports configurable fold angles and flat-to-assembled kinematic folding', () => {
    const config = createDefaultPackagingConfig('tuck_end_box');
    const dieline = buildParametricDieline(config);
    const blueprint = buildPackagingBlueprint(config, dieline);
    const hingeSystem = createHingeSystem(blueprint);

    const pivots = new Map<string, THREE.Object3D>();
    for (const panel of blueprint.flatPanelList) {
      pivots.set(panel.id, new THREE.Object3D());
    }

    // Flat unfolded state (foldProgress = 0)
    applyHingeSystemProgress(hingeSystem, pivots, 0);
    for (const h of hingeSystem.hinges) {
      expect(h.currentAngleRad).toBe(0);
    }

    // Fully assembled closed state (foldProgress = 1)
    applyHingeSystemProgress(hingeSystem, pivots, 1);
    const backPivot = pivots.get('back')!;
    const rightPivot = pivots.get('right')!;
    expect(backPivot.rotation.x).toBeCloseTo(Math.PI / 2, 4);
    expect(rightPivot.rotation.z).toBeCloseTo(-Math.PI / 2, 4);

    // Configurable fold angle update
    const updated = setHingeTargetAngle(hingeSystem, 'top_lid', 45);
    expect(updated).toBe(true);
    const topLidHinge = hingeSystem.hingeByPanelId.get('top_lid')!;
    expect(evaluateHingeAngleRad(topLidHinge, 1)).toBeCloseTo(Math.PI / 4, 4);
  });

  it('folds Tuck End Carton top_tuck and bottom_tuck strictly inward without external protrusion', () => {
    const config = createDefaultPackagingConfig('tuck_end_box');
    config.dimensionsMm = { length: 120, width: 80, height: 180 };
    config.thicknessMm = 0.5;
    const dieline = buildParametricDieline(config);
    const mapping = buildPanelMapping(dieline);
    const blueprint = buildPackagingBlueprint(config, dieline, mapping);
    const hingeSystem = createHingeSystem(blueprint);

    // Registry parity across 2D panels, mapping nodes, and 3D blueprint
    expect(mapping.nodes.length).toBe(dieline.panels.length);
    expect(mapping.unconnectedPanelIds).toEqual([]);
    expect(blueprint.flatPanelList.length).toBe(dieline.panels.length);

    const { rootObj, pivots } = buildPivotHierarchy(blueprint);
    applyHingeSystemProgress(hingeSystem, pivots, 1);
    rootObj.updateMatrixWorld(true);

    const L = mmToSceneUnits(120);
    const W = mmToSceneUnits(80);
    const H = mmToSceneUnits(180);
    const t = mmToSceneUnits(0.5);

    const topTuckPts = collectPanelWorldVertices(
      blueprint.panelsById['top_tuck'],
      pivots.get('top_tuck')!.matrixWorld,
      t
    );
    const minTopTuckZ = Math.min(...topTuckPts.map((p) => p.z));
    // Must tuck inward inside back wall (Z >= -W/2 + 0.4t)
    expect(minTopTuckZ).toBeGreaterThanOrEqual(-W / 2 + t * 0.4 - 0.002);

    const bottomTuckPts = collectPanelWorldVertices(
      blueprint.panelsById['bottom_tuck'],
      pivots.get('bottom_tuck')!.matrixWorld,
      t
    );
    const maxBottomTuckZ = Math.max(...bottomTuckPts.map((p) => p.z));
    // Must tuck inward inside front wall (Z <= +W/2 - 0.4t)
    expect(maxBottomTuckZ).toBeLessThanOrEqual(W / 2 - t * 0.4 + 0.002);

    // Every vertex must fit cleanly inside the outer carton envelope
    for (const panel of blueprint.flatPanelList) {
      const pts = collectPanelWorldVertices(panel, pivots.get(panel.id)!.matrixWorld, t);
      for (const p of pts) {
        expect(p.x).toBeGreaterThanOrEqual(-L / 2 - t - 0.002);
        expect(p.x).toBeLessThanOrEqual(L / 2 + t + 0.002);
        expect(p.y).toBeGreaterThanOrEqual(-t * 1.55 - 0.002);
        expect(p.y).toBeLessThanOrEqual(H + t * 1.55 + 0.002);
        expect(p.z).toBeGreaterThanOrEqual(-W / 2 - t - 0.002);
        expect(p.z).toBeLessThanOrEqual(W / 2 + t + 0.002);
      }
    }
  });

  it('animates smoothly between OPEN (0) and CLOSE (1) via FoldingAnimationController', () => {
    const anim = new FoldingAnimationController(1, 8);
    expect(anim.getCurrentProgress()).toBe(1);

    anim.open();
    expect(anim.getTargetProgress()).toBe(0);
    expect(anim.getMode()).toBe('opening');

    const firstStep = anim.step(0.016);
    expect(firstStep.settled).toBe(false);
    expect(firstStep.progress).toBeLessThan(1);
    expect(firstStep.progress).toBeGreaterThan(0);

    for (let i = 0; i < 180; i++) {
      anim.step(0.016);
    }
    expect(anim.getCurrentProgress()).toBe(0);
    expect(anim.getMode()).toBe('idle');

    anim.close();
    expect(anim.getTargetProgress()).toBe(1);
    expect(anim.getMode()).toBe('closing');

    const closeStep = anim.step(0.016);
    expect(closeStep.progress).toBeGreaterThan(0);
    expect(closeStep.progress).toBeLessThan(1);

    for (let i = 0; i < 180; i++) {
      anim.step(0.016);
    }
    expect(anim.getCurrentProgress()).toBe(1);
    expect(computeSequentialPhase(0.2, 0.8, 0.5)).toBeCloseTo(0.5, 2);
  });
});

describe('PackVision 3D Reconstruction Engine — Mailer Box 0427 (FEFCO 0427) Geometry, Clearances & Zero-Collision Folding', () => {
  it('enforces 1:1 panel registry parity across 2D dieline, mapping graph, and 3D blueprint while preserving CAD paths', () => {
    const config = createDefaultPackagingConfig('mailer_box');
    config.dimensionsMm = { length: 240, width: 170, height: 62 };
    config.thicknessMm = 1.5;

    const dieline = buildParametricDieline(config);
    expect(dieline.panels.length).toBe(16);
    expect(dieline.cutPaths.length).toBeGreaterThanOrEqual(1);
    expect(dieline.cutPaths[0].d.length).toBeGreaterThan(80);
    expect(dieline.creaseLines.length).toBeGreaterThanOrEqual(11);
    expect(dieline.sheetWidthMm).toBeGreaterThan(240);
    expect(dieline.sheetHeightMm).toBeGreaterThan(170);

    const mapping = buildPanelMapping(dieline);
    expect(mapping.nodes.length).toBe(16);
    expect(mapping.unconnectedPanelIds).toEqual([]);

    const blueprint = buildPackagingBlueprint(config, dieline, mapping);
    expect(blueprint.flatPanelList.length).toBe(16);
    expect(blueprint.rootPanel.id).toBe('bottom');

    const dielineIds = new Set(dieline.panels.map((p) => p.id));
    const mappingIds = new Set(mapping.nodes.map((n) => n.id));
    const blueprintIds = new Set(blueprint.flatPanelList.map((p) => p.id));
    expect(mappingIds).toEqual(dielineIds);
    expect(blueprintIds).toEqual(dielineIds);

    // Internal vs external classification check
    for (const id of [
      'front_roll',
      'top_tuck',
      'ear_left',
      'ear_right',
      'dust_left_front',
      'dust_left_back',
      'dust_right_front',
      'dust_right_back',
      'left_inner',
      'right_inner',
    ]) {
      expect(blueprint.panelsById[id]?.isInternal).toBe(true);
    }
    for (const id of ['bottom', 'front', 'back', 'left', 'right', 'top']) {
      expect(blueprint.panelsById[id]?.isInternal).toBe(false);
    }
  });

  it('folds Mailer Box 0427 (240x170x62mm, 1.5mm) completely inward with zero exterior protrusion at closed state and across intermediate closure phases', () => {
    const config = createDefaultPackagingConfig('mailer_box');
    config.dimensionsMm = { length: 240, width: 170, height: 62 };
    config.thicknessMm = 1.5;
    const dieline = buildParametricDieline(config);
    const mapping = buildPanelMapping(dieline);
    const blueprint = buildPackagingBlueprint(config, dieline, mapping);
    const hingeSystem = createHingeSystem(blueprint);
    expect(validateFoldGraph(hingeSystem).valid).toBe(true);

    const L = mmToSceneUnits(240);
    const W = mmToSceneUnits(170);
    const H = mmToSceneUnits(62);
    const t = mmToSceneUnits(1.5);

    const { rootObj, pivots } = buildPivotHierarchy(blueprint);
    applyHingeSystemProgress(hingeSystem, pivots, 1);
    rootObj.updateMatrixWorld(true);

    // 1. All vertices across all 16 panels must fit strictly inside the closed outer box envelope
    for (const panel of blueprint.flatPanelList) {
      const pts = collectPanelWorldVertices(panel, pivots.get(panel.id)!.matrixWorld, t);
      for (const p of pts) {
        expect(p.x).toBeGreaterThanOrEqual(-L / 2 - t * 0.55 - 0.002);
        expect(p.x).toBeLessThanOrEqual(L / 2 + t * 0.55 + 0.002);
        expect(p.y).toBeGreaterThanOrEqual(-0.002);
        expect(p.y).toBeLessThanOrEqual(H + t * 1.55 + 0.002);
        expect(p.z).toBeGreaterThanOrEqual(-W / 2 - t * 0.55 - 0.002);
        expect(p.z).toBeLessThanOrEqual(W / 2 + t * 0.55 + 0.002);
      }
    }

    // 2. Front Tuck Flap (top_tuck) MUST sit completely inside front wall + front_roll (Z <= +W/2 - 1.5t)
    const topTuckPts = collectPanelWorldVertices(
      blueprint.panelsById['top_tuck'],
      pivots.get('top_tuck')!.matrixWorld,
      t
    );
    const maxTuckZ = Math.max(...topTuckPts.map((p) => p.z));
    expect(maxTuckZ).toBeLessThanOrEqual(W / 2 - t * 1.5 + 0.002);
    expect(Math.min(...topTuckPts.map((p) => p.y))).toBeGreaterThanOrEqual(0.05);

    // 3. Front Inner Roll (front_roll) folds 179 deg flush inside front wall (no exterior protrusion; clears front's inner face)
    const frontRollPts = collectPanelWorldVertices(
      blueprint.panelsById['front_roll'],
      pivots.get('front_roll')!.matrixWorld,
      t
    );
    expect(Math.min(...frontRollPts.map((p) => p.z))).toBeGreaterThanOrEqual(W / 2 - t * 2.4 - 0.002);
    expect(Math.max(...frontRollPts.map((p) => p.z))).toBeLessThanOrEqual(W / 2 - t * 0.45 + 0.002);

    // 4. Side lid ears (ear_left & ear_right) tuck completely inside side inner rolls
    const earLeftPts = collectPanelWorldVertices(
      blueprint.panelsById['ear_left'],
      pivots.get('ear_left')!.matrixWorld,
      t
    );
    const earRightPts = collectPanelWorldVertices(
      blueprint.panelsById['ear_right'],
      pivots.get('ear_right')!.matrixWorld,
      t
    );
    expect(Math.min(...earLeftPts.map((p) => p.x))).toBeGreaterThanOrEqual(-L / 2 + t * 2.5 - 0.002);
    expect(Math.max(...earRightPts.map((p) => p.x))).toBeLessThanOrEqual(L / 2 - t * 2.5 + 0.002);

    // 5. Intermediate closure phases: top_tuck and ears never slice through front/side walls
    for (const progress of [0.45, 0.65, 0.78, 0.88, 0.95]) {
      applyHingeSystemProgress(hingeSystem, pivots, progress);
      rootObj.updateMatrixWorld(true);

      const tuckMid = collectPanelWorldVertices(
        blueprint.panelsById['top_tuck'],
        pivots.get('top_tuck')!.matrixWorld,
        t
      );
      for (const p of tuckMid) {
        if (p.y <= H + t * 0.4) {
          expect(p.z).toBeLessThanOrEqual(W / 2 - t * 1.45 + 0.003);
        }
      }

      const elMid = collectPanelWorldVertices(
        blueprint.panelsById['ear_left'],
        pivots.get('ear_left')!.matrixWorld,
        t
      );
      for (const p of elMid) {
        if (p.y <= H + t * 0.4) {
          expect(p.x).toBeGreaterThanOrEqual(-L / 2 + t * 2.45 - 0.003);
        }
      }
    }
  });
});

describe('PackVision 3D Reconstruction Engine — Paper Gift Bag & Material System', () => {
  it('reconstructs Paper Gift Bag with split gussets, punched turnover cuffs, and handle cords', () => {
    const config = createDefaultPackagingConfig('gift_bag');
    config.dimensionsMm = { length: 150, width: 85, height: 240 };
    config.thicknessMm = 0.35;
    const dieline = buildParametricDieline(config);

    const blueprint = buildPackagingBlueprint(config, dieline);
    expect(blueprint.templateId).toBe('gift_bag');
    expect(blueprint.rootPanel.id).toBe('bottom');
    expect(blueprint.panelsById['front']).toBeDefined();
    expect(blueprint.panelsById['back']).toBeDefined();
    expect(blueprint.panelsById['front_cuff']).toBeDefined();
    expect(blueprint.panelsById['left_gusset_front']).toBeDefined();
    expect(blueprint.panelsById['left_gusset_back']).toBeDefined();
    expect(blueprint.panelsById['right_gusset_front']).toBeDefined();
    expect(blueprint.panelsById['right_gusset_back']).toBeDefined();
    expect(blueprint.cords.length).toBe(2);

    // Verify front & cuff punch holes and geometry construction
    expect(blueprint.panelsById['front'].holesMm?.length).toBe(2);
    const frontGeo = createPanelBufferGeometry(
      blueprint.panelsById['front'],
      blueprint.thicknessUnits
    );
    expect(frontGeo.groups.length).toBe(3);
    frontGeo.dispose();

    const hingeSystem = createHingeSystem(blueprint);
    expect(validateFoldGraph(hingeSystem).valid).toBe(true);

    const pivots = new Map<string, THREE.Object3D>();
    for (const p of blueprint.flatPanelList) pivots.set(p.id, new THREE.Object3D());

    applyHingeSystemProgress(hingeSystem, pivots, 1);
    expect(pivots.get('front')!.rotation.x).toBeCloseTo(-Math.PI / 2, 4);
    expect(pivots.get('back')!.rotation.x).toBeCloseTo(Math.PI / 2, 4);
    expect(pivots.get('front_cuff')!.rotation.x).toBeCloseTo(-THREE.MathUtils.degToRad(174), 3);
  });

  it('provides distinct PBR properties for Kraft, Coated, Matte, Glossy, and E-flute Corrugated materials', () => {
    expect(Object.keys(PACKAGING_MATERIAL_PRESETS)).toEqual([
      'kraft',
      'coated',
      'matte',
      'glossy',
      'e_flute',
    ]);

    const kraft = resolvePackagingMaterialPreset('kraft_250');
    const coated = resolvePackagingMaterialPreset('coated_paper');
    const matte = resolvePackagingMaterialPreset('matte_paper');
    const glossy = resolvePackagingMaterialPreset('glossy_paper');
    const eFlute = resolvePackagingMaterialPreset('e_flute');

    expect(kraft.isCorrugated).toBe(false);
    expect(kraft.roughness).toBeGreaterThan(0.8);
    expect(coated.clearcoat).toBeGreaterThan(0.2);
    expect(matte.roughness).toBeGreaterThan(coated.roughness);
    expect(glossy.roughness).toBeLessThan(0.25);
    expect(glossy.clearcoat).toBeGreaterThan(0.7);
    expect(eFlute.isCorrugated).toBe(true);
    expect(eFlute.defaultThicknessMm).toBe(1.5);
  });
});
