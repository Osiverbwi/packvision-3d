import * as THREE from 'three';
import {
  getPaperFinishParams,
  renderPanelArtworkToCanvas,
} from '../engines/artworkCompositor';
import { MATERIAL_SPECS } from '../lib/dielineEngine';
import type {
  ArtworkState,
  DielineGeometry,
  MappedPanelNode,
  PackagingConfig,
  PanelArtworkConfig,
  PanelMappingResult,
  PaperFinish,
} from '../types/packaging';

const SCALE = 0.01; // 100 mm = 1.0 Three.js unit

export interface HingeBinding {
  pivot: THREE.Object3D;
  axis: 'x' | 'y' | 'z';
  targetAngle: number;
  startPhase: number;
  endPhase: number;
}

export interface BuiltPackagingModel {
  root: THREE.Group;
  hinges: HingeBinding[];
  boundingRadius: number;
  centerY: number;
  dispose: () => void;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function applyFoldProgress(hinges: HingeBinding[], foldProgress: number): void {
  for (let i = 0; i < hinges.length; i++) {
    const h = hinges[i];
    const phase = smoothstep(h.startPhase, h.endPhase, foldProgress);
    const angle = h.targetAngle * phase;
    if (h.axis === 'x') h.pivot.rotation.x = angle;
    else if (h.axis === 'y') h.pivot.rotation.y = angle;
    else h.pivot.rotation.z = angle;
  }
}

function createPaperTexture(
  baseHex: string,
  isCorrugated: boolean,
  maxAnisotropy: number,
  grainOpacity = 0.045
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, size, size);

    for (let i = 0; i < 1400; i++) {
      const x = ((i * 7919) % 10007) / 10007 * size;
      const y = ((i * 104729) % 10009) / 10009 * size;
      const len = 1 + (i % 4);
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(255,255,255,${grainOpacity})`
          : `rgba(30,20,10,${grainOpacity})`;
      ctx.fillRect(x, y, len, 1);
    }

    if (isCorrugated) {
      ctx.fillStyle = 'rgba(60,40,20,0.035)';
      for (let y = 0; y < size; y += 8) {
        ctx.fillRect(0, y, size, 2);
      }
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = maxAnisotropy;
  tex.needsUpdate = true;
  return tex;
}

function createFluteEdgeTexture(edgeHex: string, isCorrugated: boolean): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = edgeHex;
    ctx.fillRect(0, 0, 128, 32);

    if (isCorrugated) {
      ctx.strokeStyle = 'rgba(40,24,12,0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let x = 0; x <= 128; x += 4) {
        const y = 16 + Math.sin((x / 128) * Math.PI * 16) * 11;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(6, 1);
  tex.needsUpdate = true;
  return tex;
}

type PanelOrientation = 'front' | 'back' | 'left' | 'right' | 'top' | 'bottom' | 'flat';

function createPanelArtworkTexture(
  panelId: string,
  panelW: number,
  panelH: number,
  orientation: PanelOrientation,
  art: PanelArtworkConfig,
  baseHex: string,
  paperFinish: PaperFinish,
  matSpec: (typeof MATERIAL_SPECS)[keyof typeof MATERIAL_SPECS],
  maxAnisotropy: number,
  onAsyncReady?: () => void
): THREE.CanvasTexture {
  const aspect = Math.max(0.2, Math.min(5, panelW / Math.max(0.01, panelH)));
  const baseRes = 640;
  const canvas = document.createElement('canvas');
  canvas.width = aspect >= 1 ? baseRes : Math.max(128, Math.round(baseRes * aspect));
  canvas.height = aspect >= 1 ? Math.max(128, Math.round(baseRes / aspect)) : baseRes;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = art.color || baseHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAnisotropy;
  tex.center.set(0.5, 0.5);

  // Align outer (-Y) face UVs so upright artwork stays upright when folded 90deg
  if (orientation === 'front') {
    tex.flipY = false;
  } else if (orientation === 'left') {
    tex.rotation = -Math.PI / 2;
  } else if (orientation === 'right') {
    tex.rotation = Math.PI / 2;
  }

  // Trigger async render (immediate for solid color, async decode for uploaded image)
  void renderPanelArtworkToCanvas(canvas, art, baseHex, paperFinish, matSpec).then(() => {
    tex.needsUpdate = true;
    onAsyncReady?.();
  });

  // Also tag for debugging
  canvas.dataset.panelId = panelId;
  return tex;
}

export function buildPackaging3DModel(
  config: PackagingConfig,
  geometry: DielineGeometry,
  maxAnisotropy: number,
  mappingResult?: PanelMappingResult | null,
  artwork?: ArtworkState | null,
  onTextureUpdated?: () => void
): BuiltPackagingModel {
  if (config.sourceMode === 'imported' && mappingResult && mappingResult.nodes.length > 0) {
    return buildPackaging3DModelFromMapping(
      config,
      geometry,
      mappingResult,
      maxAnisotropy,
      artwork,
      onTextureUpdated
    );
  }

  const matSpec = MATERIAL_SPECS[config.materialId];
  const paperFinish: PaperFinish =
    artwork?.paperFinish ??
    (matSpec.isCorrugated ? 'corrugated' : config.templateId === 'gift_bag' ? 'kraft' : 'matte');
  const finishParams = getPaperFinishParams(paperFinish, matSpec);

  const outerTex = createPaperTexture(
    matSpec.baseColor,
    finishParams.corrugated,
    maxAnisotropy,
    finishParams.grainOpacity
  );
  const innerTex = createPaperTexture(
    artwork?.insideColor || matSpec.innerColor,
    finishParams.corrugated,
    maxAnisotropy,
    finishParams.grainOpacity
  );
  const edgeTex = createFluteEdgeTexture(matSpec.edgeColor, matSpec.isCorrugated);

  const outerMat = new THREE.MeshStandardMaterial({
    map: outerTex,
    roughness: finishParams.roughness,
    metalness: finishParams.metalness,
  });

  const innerMat = new THREE.MeshStandardMaterial({
    map: innerTex,
    roughness: Math.min(0.95, finishParams.roughness + 0.08),
    metalness: finishParams.metalness,
  });

  const edgeMat = new THREE.MeshStandardMaterial({
    map: edgeTex,
    roughness: 0.92,
    metalness: 0.01,
  });

  const creaseEdgeMat = new THREE.LineBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.14,
  });

  const defaultPanelMaterials = [edgeMat, edgeMat, innerMat, outerMat, edgeMat, edgeMat];
  const disposables: Array<{ dispose: () => void }> = [
    outerTex,
    innerTex,
    edgeTex,
    outerMat,
    innerMat,
    edgeMat,
    creaseEdgeMat,
  ];

  const L = geometry.effectiveLengthMm * SCALE;
  const W = geometry.effectiveWidthMm * SCALE;
  const H = geometry.effectiveHeightMm * SCALE;
  const t = Math.max(0.004, config.thicknessMm * SCALE);

  const root = new THREE.Group();
  const hinges: HingeBinding[] = [];

  const getPanelMaterials = (
    w: number,
    d: number,
    panelKey?: string,
    orientation: PanelOrientation = 'flat'
  ) => {
    const art = panelKey ? artwork?.panels[panelKey] : undefined;
    if (!art || (art.mode === 'color' && !art.color)) {
      return defaultPanelMaterials;
    }
    // Check if custom color differs or image is attached
    const hasCustomImage = art.mode === 'image' && Boolean(art.imageDataUrl);
    const hasCustomColor =
      art.color && art.color.toUpperCase() !== matSpec.baseColor.toUpperCase();
    if (!hasCustomImage && !hasCustomColor) {
      return defaultPanelMaterials;
    }
    const tex = createPanelArtworkTexture(
      panelKey || 'panel',
      w,
      d,
      orientation,
      art,
      matSpec.baseColor,
      paperFinish,
      matSpec,
      maxAnisotropy,
      onTextureUpdated
    );
    const customOuterMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: finishParams.roughness,
      metalness: finishParams.metalness,
    });
    disposables.push(tex, customOuterMat);
    return [edgeMat, edgeMat, innerMat, customOuterMat, edgeMat, edgeMat];
  };

  const makePanel = (
    w: number,
    d: number,
    offsetX = 0,
    offsetZ = 0,
    panelKey?: string,
    orientation: PanelOrientation = 'flat'
  ): THREE.Mesh => {
    const geo = new THREE.BoxGeometry(Math.max(0.01, w), t, Math.max(0.01, d));
    disposables.push(geo);
    const mats = getPanelMaterials(w, d, panelKey, orientation);
    const mesh = new THREE.Mesh(geo, mats);
    mesh.position.set(offsetX, 0, offsetZ);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edges = new THREE.EdgesGeometry(geo, 25);
    disposables.push(edges);
    const line = new THREE.LineSegments(edges, creaseEdgeMat);
    mesh.add(line);
    return mesh;
  };

  if (config.templateId === 'mailer_box') {
    const dustH = Math.min(H * 0.82, W * 0.34);
    const earW = Math.min(H * 0.68, 0.34);
    const frontTuck = Math.min(H * 0.85, 0.42);
    const rollH = H * 0.88;

    const baseGroup = new THREE.Group();
    baseGroup.position.set(0, t / 2, 0);
    baseGroup.add(makePanel(L, W, 0, 0, 'bottom', 'bottom'));
    root.add(baseGroup);

    const frontPivot = new THREE.Object3D();
    frontPivot.position.set(0, 0, W / 2);
    frontPivot.add(makePanel(L, H, 0, H / 2, 'front', 'front'));
    baseGroup.add(frontPivot);
    hinges.push({ pivot: frontPivot, axis: 'x', targetAngle: -Math.PI / 2, startPhase: 0, endPhase: 0.45 });

    const frontRollPivot = new THREE.Object3D();
    frontRollPivot.position.set(0, 0, H);
    frontRollPivot.add(makePanel(L - t * 2, rollH, 0, rollH / 2, 'front_roll', 'front'));
    frontPivot.add(frontRollPivot);
    hinges.push({
      pivot: frontRollPivot,
      axis: 'x',
      targetAngle: -Math.PI * 0.94,
      startPhase: 0.3,
      endPhase: 0.68,
    });

    const backPivot = new THREE.Object3D();
    backPivot.position.set(0, 0, -W / 2);
    backPivot.add(makePanel(L, H, 0, -H / 2, 'back', 'back'));
    baseGroup.add(backPivot);
    hinges.push({ pivot: backPivot, axis: 'x', targetAngle: Math.PI / 2, startPhase: 0, endPhase: 0.45 });

    const topLidPivot = new THREE.Object3D();
    topLidPivot.position.set(0, 0, -H);
    topLidPivot.add(makePanel(L, W, 0, -W / 2, 'top', 'top'));
    backPivot.add(topLidPivot);
    hinges.push({ pivot: topLidPivot, axis: 'x', targetAngle: Math.PI / 2, startPhase: 0.55, endPhase: 0.9 });

    const tuckPivot = new THREE.Object3D();
    tuckPivot.position.set(0, 0, -W);
    tuckPivot.add(makePanel(L - t * 3, frontTuck, 0, -frontTuck / 2, 'top_tuck', 'front'));
    topLidPivot.add(tuckPivot);
    hinges.push({ pivot: tuckPivot, axis: 'x', targetAngle: Math.PI * 0.48, startPhase: 0.78, endPhase: 1 });

    const earLeft = new THREE.Object3D();
    earLeft.position.set(-L / 2, 0, -W / 2);
    earLeft.add(makePanel(earW, W * 0.65, -earW / 2, 0));
    topLidPivot.add(earLeft);
    hinges.push({ pivot: earLeft, axis: 'z', targetAngle: -Math.PI * 0.48, startPhase: 0.72, endPhase: 0.96 });

    const earRight = new THREE.Object3D();
    earRight.position.set(L / 2, 0, -W / 2);
    earRight.add(makePanel(earW, W * 0.65, earW / 2, 0));
    topLidPivot.add(earRight);
    hinges.push({ pivot: earRight, axis: 'z', targetAngle: Math.PI * 0.48, startPhase: 0.72, endPhase: 0.96 });

    const leftPivot = new THREE.Object3D();
    leftPivot.position.set(-L / 2, 0, 0);
    leftPivot.add(makePanel(H, W, -H / 2, 0, 'left', 'left'));
    baseGroup.add(leftPivot);
    hinges.push({ pivot: leftPivot, axis: 'z', targetAngle: -Math.PI / 2, startPhase: 0.05, endPhase: 0.48 });

    const leftInner = new THREE.Object3D();
    leftInner.position.set(-H, 0, 0);
    leftInner.add(makePanel(rollH, W - t * 2, -rollH / 2, 0));
    leftPivot.add(leftInner);
    hinges.push({ pivot: leftInner, axis: 'z', targetAngle: -Math.PI * 0.93, startPhase: 0.35, endPhase: 0.72 });

    const dustLeftBack = new THREE.Object3D();
    dustLeftBack.position.set(-H / 2, 0, -W / 2);
    dustLeftBack.add(makePanel(H * 0.85, dustH, 0, -dustH / 2));
    leftPivot.add(dustLeftBack);
    hinges.push({ pivot: dustLeftBack, axis: 'x', targetAngle: Math.PI * 0.48, startPhase: 0.25, endPhase: 0.6 });

    const dustLeftFront = new THREE.Object3D();
    dustLeftFront.position.set(-H / 2, 0, W / 2);
    dustLeftFront.add(makePanel(H * 0.85, dustH, 0, dustH / 2));
    leftPivot.add(dustLeftFront);
    hinges.push({ pivot: dustLeftFront, axis: 'x', targetAngle: -Math.PI * 0.48, startPhase: 0.25, endPhase: 0.6 });

    const rightPivot = new THREE.Object3D();
    rightPivot.position.set(L / 2, 0, 0);
    rightPivot.add(makePanel(H, W, H / 2, 0, 'right', 'right'));
    baseGroup.add(rightPivot);
    hinges.push({ pivot: rightPivot, axis: 'z', targetAngle: Math.PI / 2, startPhase: 0.05, endPhase: 0.48 });

    const rightInner = new THREE.Object3D();
    rightInner.position.set(H, 0, 0);
    rightInner.add(makePanel(rollH, W - t * 2, rollH / 2, 0));
    rightPivot.add(rightInner);
    hinges.push({ pivot: rightInner, axis: 'z', targetAngle: Math.PI * 0.93, startPhase: 0.35, endPhase: 0.72 });

    const dustRightBack = new THREE.Object3D();
    dustRightBack.position.set(H / 2, 0, -W / 2);
    dustRightBack.add(makePanel(H * 0.85, dustH, 0, -dustH / 2));
    rightPivot.add(dustRightBack);
    hinges.push({ pivot: dustRightBack, axis: 'x', targetAngle: Math.PI * 0.48, startPhase: 0.25, endPhase: 0.6 });

    const dustRightFront = new THREE.Object3D();
    dustRightFront.position.set(H / 2, 0, W / 2);
    dustRightFront.add(makePanel(H * 0.85, dustH, 0, dustH / 2));
    rightPivot.add(dustRightFront);
    hinges.push({ pivot: dustRightFront, axis: 'x', targetAngle: -Math.PI * 0.48, startPhase: 0.25, endPhase: 0.6 });
  } else if (config.templateId === 'tuck_end_box') {
    const tuckH = Math.min(0.26, Math.max(0.15, W * 0.32));
    const dustH = Math.min(W * 0.62, L * 0.44);

    const baseGroup = new THREE.Group();
    baseGroup.position.set(0, t / 2, 0);
    baseGroup.add(makePanel(L, W, 0, 0, 'bottom_lid', 'bottom'));
    root.add(baseGroup);

    const botTuck = new THREE.Object3D();
    botTuck.position.set(0, 0, W / 2);
    botTuck.add(makePanel(L - t * 2, tuckH, 0, tuckH / 2));
    baseGroup.add(botTuck);
    hinges.push({ pivot: botTuck, axis: 'x', targetAngle: -Math.PI * 0.48, startPhase: 0.1, endPhase: 0.45 });

    const backPivot = new THREE.Object3D();
    backPivot.position.set(0, 0, -W / 2);
    backPivot.add(makePanel(L, H, 0, -H / 2, 'back', 'back'));
    baseGroup.add(backPivot);
    hinges.push({ pivot: backPivot, axis: 'x', targetAngle: Math.PI / 2, startPhase: 0, endPhase: 0.45 });

    const topLidPivot = new THREE.Object3D();
    topLidPivot.position.set(0, 0, -H);
    topLidPivot.add(makePanel(L, W, 0, -W / 2, 'top_lid', 'top'));
    backPivot.add(topLidPivot);
    hinges.push({ pivot: topLidPivot, axis: 'x', targetAngle: Math.PI / 2, startPhase: 0.62, endPhase: 0.92 });

    const topTuckPivot = new THREE.Object3D();
    topTuckPivot.position.set(0, 0, -W);
    topTuckPivot.add(makePanel(L - t * 2, tuckH, 0, -tuckH / 2));
    topLidPivot.add(topTuckPivot);
    hinges.push({ pivot: topTuckPivot, axis: 'x', targetAngle: Math.PI * 0.48, startPhase: 0.8, endPhase: 1 });

    const leftPivot = new THREE.Object3D();
    leftPivot.position.set(-L / 2, 0, 0);
    leftPivot.add(makePanel(W, H, -W / 2, -H / 2, 'left', 'back'));
    backPivot.add(leftPivot);
    hinges.push({ pivot: leftPivot, axis: 'z', targetAngle: -Math.PI / 2, startPhase: 0.15, endPhase: 0.55 });

    const leftTopDust = new THREE.Object3D();
    leftTopDust.position.set(-W / 2, 0, -H);
    leftTopDust.add(makePanel(W * 0.88, dustH, 0, -dustH / 2));
    leftPivot.add(leftTopDust);
    hinges.push({ pivot: leftTopDust, axis: 'x', targetAngle: Math.PI * 0.48, startPhase: 0.45, endPhase: 0.72 });

    const rightPivot = new THREE.Object3D();
    rightPivot.position.set(L / 2, 0, 0);
    rightPivot.add(makePanel(W, H, W / 2, -H / 2, 'right', 'back'));
    backPivot.add(rightPivot);
    hinges.push({ pivot: rightPivot, axis: 'z', targetAngle: Math.PI / 2, startPhase: 0.15, endPhase: 0.55 });

    const rightTopDust = new THREE.Object3D();
    rightTopDust.position.set(W / 2, 0, -H);
    rightTopDust.add(makePanel(W * 0.88, dustH, 0, -dustH / 2));
    rightPivot.add(rightTopDust);
    hinges.push({ pivot: rightTopDust, axis: 'x', targetAngle: Math.PI * 0.48, startPhase: 0.45, endPhase: 0.72 });

    const frontPivot = new THREE.Object3D();
    frontPivot.position.set(W, 0, 0);
    frontPivot.add(makePanel(L, H, L / 2, -H / 2, 'front', 'back'));
    rightPivot.add(frontPivot);
    hinges.push({ pivot: frontPivot, axis: 'z', targetAngle: Math.PI / 2, startPhase: 0.25, endPhase: 0.65 });
  } else if (config.templateId === 'gift_bag') {
    const cuffH = Math.min(0.32, Math.max(0.2, H * 0.12));

    const baseGroup = new THREE.Group();
    baseGroup.position.set(0, t / 2, 0);
    baseGroup.add(makePanel(L, W, 0, 0, 'bottom', 'bottom'));
    root.add(baseGroup);

    const cordMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(artwork?.cordColor || '#1D4ED8'),
      roughness: 0.55,
      metalness: 0.05,
    });
    disposables.push(cordMat);

    const addHandleCord = (parent: THREE.Object3D, zOffset: number) => {
      const span = Math.min(L * 0.42, 0.75);
      const arch = Math.min(0.42, H * 0.22);
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-span / 2, 0, zOffset),
        new THREE.Vector3(-span * 0.38, 0, zOffset - arch * 0.75),
        new THREE.Vector3(0, 0, zOffset - arch),
        new THREE.Vector3(span * 0.38, 0, zOffset - arch * 0.75),
        new THREE.Vector3(span / 2, 0, zOffset),
      ]);
      const cordGeo = new THREE.TubeGeometry(curve, 24, 0.014, 8, false);
      disposables.push(cordGeo);
      const cordMesh = new THREE.Mesh(cordGeo, cordMat);
      cordMesh.castShadow = true;
      parent.add(cordMesh);
    };

    const frontPivot = new THREE.Object3D();
    frontPivot.position.set(0, 0, W / 2);
    frontPivot.add(makePanel(L, H, 0, H / 2, 'front', 'front'));
    baseGroup.add(frontPivot);
    hinges.push({ pivot: frontPivot, axis: 'x', targetAngle: -Math.PI / 2, startPhase: 0, endPhase: 0.65 });

    const frontCuff = new THREE.Object3D();
    frontCuff.position.set(0, 0, H);
    frontCuff.add(makePanel(L - t * 2, cuffH, 0, cuffH / 2, 'cuff'));
    frontPivot.add(frontCuff);
    hinges.push({ pivot: frontCuff, axis: 'x', targetAngle: -Math.PI * 0.94, startPhase: 0.45, endPhase: 0.9 });
    addHandleCord(frontPivot, H - 0.08);

    const backPivot = new THREE.Object3D();
    backPivot.position.set(0, 0, -W / 2);
    backPivot.add(makePanel(L, H, 0, -H / 2, 'back', 'back'));
    baseGroup.add(backPivot);
    hinges.push({ pivot: backPivot, axis: 'x', targetAngle: Math.PI / 2, startPhase: 0, endPhase: 0.65 });

    const backCuff = new THREE.Object3D();
    backCuff.position.set(0, 0, -H);
    backCuff.add(makePanel(L - t * 2, cuffH, 0, -cuffH / 2, 'cuff'));
    backPivot.add(backCuff);
    hinges.push({ pivot: backCuff, axis: 'x', targetAngle: Math.PI * 0.94, startPhase: 0.45, endPhase: 0.9 });

    const backCordCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-Math.min(L * 0.42, 0.75) / 2, 0, -H + 0.08),
      new THREE.Vector3(-Math.min(L * 0.42, 0.75) * 0.38, 0, -H - Math.min(0.42, H * 0.22) * 0.75),
      new THREE.Vector3(0, 0, -H - Math.min(0.42, H * 0.22)),
      new THREE.Vector3(Math.min(L * 0.42, 0.75) * 0.38, 0, -H - Math.min(0.42, H * 0.22) * 0.75),
      new THREE.Vector3(Math.min(L * 0.42, 0.75) / 2, 0, -H + 0.08),
    ]);
    const backCordGeo = new THREE.TubeGeometry(backCordCurve, 24, 0.014, 8, false);
    disposables.push(backCordGeo);
    const backCord = new THREE.Mesh(backCordGeo, cordMat);
    backCord.castShadow = true;
    backPivot.add(backCord);

    const leftPivot = new THREE.Object3D();
    leftPivot.position.set(-L / 2, 0, 0);
    leftPivot.add(makePanel(H, W / 2, -H / 2, -W / 4, 'left_gusset', 'left'));
    leftPivot.add(makePanel(H, W / 2, -H / 2, W / 4, 'left_gusset', 'left'));
    baseGroup.add(leftPivot);
    hinges.push({ pivot: leftPivot, axis: 'z', targetAngle: -Math.PI / 2, startPhase: 0.1, endPhase: 0.75 });

    const rightPivot = new THREE.Object3D();
    rightPivot.position.set(L / 2, 0, 0);
    rightPivot.add(makePanel(H, W / 2, H / 2, -W / 4, 'right_gusset', 'right'));
    rightPivot.add(makePanel(H, W / 2, H / 2, W / 4, 'right_gusset', 'right'));
    baseGroup.add(rightPivot);
    hinges.push({ pivot: rightPivot, axis: 'z', targetAngle: Math.PI / 2, startPhase: 0.1, endPhase: 0.75 });
  } else {
    // Sleeve Box (Outer sliding sleeve wrap + Nested inner tray)
    const sL = L + t * 2.4;
    const sH = H + t * 2.2;
    const glueW = Math.min(0.18, Math.max(0.12, H * 0.42));

    const sleeveBase = new THREE.Group();
    sleeveBase.position.set(0, t / 2, 0);
    sleeveBase.add(makePanel(sL, W, 0, 0, 'bottom', 'bottom'));
    root.add(sleeveBase);

    const leftWall = new THREE.Object3D();
    leftWall.position.set(-sL / 2, 0, 0);
    leftWall.add(makePanel(sH, W, -sH / 2, 0, 'left', 'left'));
    sleeveBase.add(leftWall);
    hinges.push({ pivot: leftWall, axis: 'z', targetAngle: -Math.PI / 2, startPhase: 0.25, endPhase: 0.65 });

    const rightWall = new THREE.Object3D();
    rightWall.position.set(sL / 2, 0, 0);
    rightWall.add(makePanel(sH, W, sH / 2, 0, 'right', 'right'));
    sleeveBase.add(rightWall);
    hinges.push({ pivot: rightWall, axis: 'z', targetAngle: Math.PI / 2, startPhase: 0.25, endPhase: 0.65 });

    const topWrap = new THREE.Object3D();
    topWrap.position.set(sH, 0, 0);
    topWrap.add(makePanel(sL, W, sL / 2, 0, 'top', 'top'));
    rightWall.add(topWrap);
    hinges.push({ pivot: topWrap, axis: 'z', targetAngle: Math.PI / 2, startPhase: 0.55, endPhase: 0.92 });

    const sleeveGlue = new THREE.Object3D();
    sleeveGlue.position.set(sL, 0, 0);
    sleeveGlue.add(makePanel(glueW, W * 0.92, glueW / 2, 0, 'glue'));
    topWrap.add(sleeveGlue);
    hinges.push({ pivot: sleeveGlue, axis: 'z', targetAngle: Math.PI * 0.48, startPhase: 0.72, endPhase: 1 });

    const tL = Math.max(0.24, L - t * 2);
    const tW = Math.max(0.2, W - t * 2);
    const tH = Math.max(0.16, H - t * 2);

    const trayBase = new THREE.Group();
    trayBase.position.set(0, t * 1.65, 0);
    trayBase.add(makePanel(tL, tW, 0, 0, 'tray_base', 'bottom'));
    root.add(trayBase);

    const trayFront = new THREE.Object3D();
    trayFront.position.set(0, 0, tW / 2);
    trayFront.add(makePanel(tL, tH, 0, tH / 2, undefined, 'front'));
    trayBase.add(trayFront);
    hinges.push({ pivot: trayFront, axis: 'x', targetAngle: -Math.PI / 2, startPhase: 0, endPhase: 0.42 });

    const trayBack = new THREE.Object3D();
    trayBack.position.set(0, 0, -tW / 2);
    trayBack.add(makePanel(tL, tH, 0, -tH / 2, undefined, 'back'));
    trayBase.add(trayBack);
    hinges.push({ pivot: trayBack, axis: 'x', targetAngle: Math.PI / 2, startPhase: 0, endPhase: 0.42 });

    const trayLeft = new THREE.Object3D();
    trayLeft.position.set(-tL / 2, 0, 0);
    trayLeft.add(makePanel(tH, tW, -tH / 2, 0, undefined, 'left'));
    trayBase.add(trayLeft);
    hinges.push({ pivot: trayLeft, axis: 'z', targetAngle: -Math.PI / 2, startPhase: 0.05, endPhase: 0.45 });

    const trayRight = new THREE.Object3D();
    trayRight.position.set(tL / 2, 0, 0);
    trayRight.add(makePanel(tH, tW, tH / 2, 0, undefined, 'right'));
    trayBase.add(trayRight);
    hinges.push({ pivot: trayRight, axis: 'z', targetAngle: Math.PI / 2, startPhase: 0.05, endPhase: 0.45 });
  }

  applyFoldProgress(hinges, config.foldProgress);

  const maxSpan = Math.max(L + H * 2, W + H * 2, H);
  const centerY = H * 0.45;

  return {
    root,
    hinges,
    boundingRadius: Math.max(1.2, maxSpan * 0.62),
    centerY,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}

function buildPackaging3DModelFromMapping(
  config: PackagingConfig,
  geometry: DielineGeometry,
  mappingResult: PanelMappingResult,
  maxAnisotropy: number,
  artwork?: ArtworkState | null,
  onTextureUpdated?: () => void
): BuiltPackagingModel {
  const matSpec = MATERIAL_SPECS[config.materialId];
  const paperFinish: PaperFinish =
    artwork?.paperFinish ?? (matSpec.isCorrugated ? 'corrugated' : 'matte');
  const finishParams = getPaperFinishParams(paperFinish, matSpec);

  const outerTex = createPaperTexture(
    matSpec.baseColor,
    finishParams.corrugated,
    maxAnisotropy,
    finishParams.grainOpacity
  );
  const innerTex = createPaperTexture(
    artwork?.insideColor || matSpec.innerColor,
    finishParams.corrugated,
    maxAnisotropy,
    finishParams.grainOpacity
  );
  const edgeTex = createFluteEdgeTexture(matSpec.edgeColor, matSpec.isCorrugated);

  const outerMat = new THREE.MeshStandardMaterial({
    map: outerTex,
    roughness: finishParams.roughness,
    metalness: finishParams.metalness,
  });

  const innerMat = new THREE.MeshStandardMaterial({
    map: innerTex,
    roughness: Math.min(0.95, finishParams.roughness + 0.08),
    metalness: finishParams.metalness,
  });

  const edgeMat = new THREE.MeshStandardMaterial({
    map: edgeTex,
    roughness: 0.92,
    metalness: 0.01,
  });

  const creaseEdgeMat = new THREE.LineBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.16,
  });

  const defaultPanelMaterials = [edgeMat, edgeMat, innerMat, outerMat, edgeMat, edgeMat];
  const disposables: Array<{ dispose: () => void }> = [
    outerTex,
    innerTex,
    edgeTex,
    outerMat,
    innerMat,
    edgeMat,
    creaseEdgeMat,
  ];

  const t = Math.max(0.004, config.thicknessMm * SCALE);
  const root = new THREE.Group();
  const hinges: HingeBinding[] = [];

  const makePanelMesh = (w: number, d: number, node: MappedPanelNode): THREE.Mesh => {
    const geo = new THREE.BoxGeometry(Math.max(0.02, w), t, Math.max(0.02, d));
    disposables.push(geo);

    let mats = defaultPanelMaterials;
    const art = artwork?.panels[node.id];
    const hasCustomImage = art?.mode === 'image' && Boolean(art.imageDataUrl);
    const hasCustomColor =
      art?.color && art.color.toUpperCase() !== matSpec.baseColor.toUpperCase();
    if (art && (hasCustomImage || hasCustomColor)) {
      const orientation: PanelOrientation =
        node.hingeEdge === 'bottom'
          ? 'front'
          : node.hingeEdge === 'top'
            ? 'back'
            : node.hingeEdge === 'left'
              ? 'left'
              : node.hingeEdge === 'right'
                ? 'right'
                : 'bottom';
      const tex = createPanelArtworkTexture(
        node.id,
        w,
        d,
        orientation,
        art,
        matSpec.baseColor,
        paperFinish,
        matSpec,
        maxAnisotropy,
        onTextureUpdated
      );
      const customOuterMat = new THREE.MeshStandardMaterial({
        map: tex,
        roughness: finishParams.roughness,
        metalness: finishParams.metalness,
      });
      disposables.push(tex, customOuterMat);
      mats = [edgeMat, edgeMat, innerMat, customOuterMat, edgeMat, edgeMat];
    }

    const mesh = new THREE.Mesh(geo, mats);
    mesh.castShadow = true;
    mesh.receiveShadow = true;

    const edges = new THREE.EdgesGeometry(geo, 25);
    disposables.push(edges);
    const line = new THREE.LineSegments(edges, creaseEdgeMat);
    mesh.add(line);
    return mesh;
  };

  const nodesById = new Map<string, MappedPanelNode>(
    mappingResult.nodes.map((n) => [n.id, n])
  );
  const framesById = new Map<string, THREE.Object3D>();

  const anchor =
    mappingResult.nodes.find((n) => n.isAnchor) || mappingResult.nodes[0];

  const anchorFrame = new THREE.Group();
  anchorFrame.position.set(0, t / 2, 0);
  anchorFrame.add(makePanelMesh(anchor.width * SCALE, anchor.height * SCALE, anchor));
  root.add(anchorFrame);
  framesById.set(anchor.id, anchorFrame);

  const childrenByParent = new Map<string, MappedPanelNode[]>();

  for (const node of mappingResult.nodes) {
    if (node.id === anchor.id) continue;
    if (node.parentId && node.hingeEdge && nodesById.has(node.parentId) && node.parentId !== node.id) {
      const list = childrenByParent.get(node.parentId) || [];
      list.push(node);
      childrenByParent.set(node.parentId, list);
    }
  }

  const visitedIds = new Set<string>([anchor.id]);
  const buildQueue: string[] = [anchor.id];

  while (buildQueue.length > 0) {
    const parentId = buildQueue.shift()!;
    const parent = nodesById.get(parentId)!;
    const parentFrame = framesById.get(parentId) || anchorFrame;
    const children = childrenByParent.get(parentId) || [];

    for (const child of children) {
      if (visitedIds.has(child.id)) continue;
      visitedIds.add(child.id);

      const cw = child.width * SCALE;
      const ch = child.height * SCALE;
      const pw = parent.width * SCALE;
      const ph = parent.height * SCALE;
      const offsetX = ((child.x + child.width / 2) - (parent.x + parent.width / 2)) * SCALE;
      const offsetZ = ((child.y + child.height / 2) - (parent.y + parent.height / 2)) * SCALE;

      const pivot = new THREE.Object3D();
      const panelFrame = new THREE.Group();
      panelFrame.add(makePanelMesh(cw, ch, child));
      pivot.add(panelFrame);
      parentFrame.add(pivot);
      framesById.set(child.id, panelFrame);

      const rad = THREE.MathUtils.degToRad(child.foldAngleDeg);
      let axis: 'x' | 'z' = 'x';
      let targetAngle = rad;

      if (child.hingeEdge === 'bottom') {
        pivot.position.set(offsetX, 0, ph / 2);
        panelFrame.position.set(0, 0, ch / 2);
        axis = 'x';
        targetAngle = -rad;
      } else if (child.hingeEdge === 'top') {
        pivot.position.set(offsetX, 0, -ph / 2);
        panelFrame.position.set(0, 0, -ch / 2);
        axis = 'x';
        targetAngle = rad;
      } else if (child.hingeEdge === 'left') {
        pivot.position.set(-pw / 2, 0, offsetZ);
        panelFrame.position.set(-cw / 2, 0, 0);
        axis = 'z';
        targetAngle = -rad;
      } else {
        pivot.position.set(pw / 2, 0, offsetZ);
        panelFrame.position.set(cw / 2, 0, 0);
        axis = 'z';
        targetAngle = rad;
      }

      hinges.push({
        pivot,
        axis,
        targetAngle,
        startPhase: child.startPhase,
        endPhase: child.endPhase,
      });

      buildQueue.push(child.id);
    }
  }

  for (const node of mappingResult.nodes) {
    if (visitedIds.has(node.id)) continue;
    const cw = node.width * SCALE;
    const ch = node.height * SCALE;
    const relX = ((node.x + node.width / 2) - (anchor.x + anchor.width / 2)) * SCALE;
    const relZ = ((node.y + node.height / 2) - (anchor.y + anchor.height / 2)) * SCALE;
    const orphanFrame = new THREE.Group();
    orphanFrame.position.set(relX, t / 2, relZ);
    orphanFrame.add(makePanelMesh(cw, ch, node));
    root.add(orphanFrame);
    framesById.set(node.id, orphanFrame);
  }

  applyFoldProgress(hinges, config.foldProgress);

  const sheetW = geometry.sheetWidthMm * SCALE;
  const sheetH = geometry.sheetHeightMm * SCALE;
  const maxSpan = Math.max(sheetW, sheetH, 1.4);

  return {
    root,
    hinges,
    boundingRadius: Math.max(1.1, maxSpan * 0.55),
    centerY: Math.min(1.2, Math.max(0.28, (geometry.effectiveHeightMm * SCALE) * 0.48)),
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
