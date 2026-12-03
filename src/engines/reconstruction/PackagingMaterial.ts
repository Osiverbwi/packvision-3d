import * as THREE from 'three';
import type {
  ArtworkState,
  MaterialId,
  PanelArtworkConfig,
  PanelSurfaceSide,
  PaperFinish,
} from '../../types/packaging';
import {
  getPaperFinishParams,
  renderPanelArtworkToCanvas,
  renderPanelArtworkToCanvasSync,
} from '../artworkCompositor';
import { MATERIAL_SPECS } from '../../lib/dielineEngine';
import type { PanelOrientation } from './GeometryBuilder';

export type PackagingMaterialKey = 'kraft' | 'coated' | 'matte' | 'glossy' | 'e_flute';

export interface PackagingMaterialPreset {
  key: PackagingMaterialKey;
  label: string;
  baseColor: string;
  innerColor: string;
  edgeColor: string;
  roughness: number;
  metalness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  grainOpacity: number;
  isCorrugated: boolean;
  defaultThicknessMm: number;
}

export const PACKAGING_MATERIAL_PRESETS: Record<PackagingMaterialKey, PackagingMaterialPreset> = {
  kraft: {
    key: 'kraft',
    label: 'Kraft Paper',
    baseColor: '#C5A47E',
    innerColor: '#BA9870',
    edgeColor: '#9E7D57',
    roughness: 0.9,
    metalness: 0.01,
    clearcoat: 0,
    clearcoatRoughness: 0.8,
    grainOpacity: 0.07,
    isCorrugated: false,
    defaultThicknessMm: 0.35,
  },
  coated: {
    key: 'coated',
    label: 'Coated Paper',
    baseColor: '#F6F7F9',
    innerColor: '#EDEFF3',
    edgeColor: '#D6DBE3',
    roughness: 0.34,
    metalness: 0.04,
    clearcoat: 0.28,
    clearcoatRoughness: 0.25,
    grainOpacity: 0.02,
    isCorrugated: false,
    defaultThicknessMm: 0.4,
  },
  matte: {
    key: 'matte',
    label: 'Matte Paper',
    baseColor: '#F3F2EE',
    innerColor: '#E9E7E1',
    edgeColor: '#CFCBC2',
    roughness: 0.78,
    metalness: 0.02,
    clearcoat: 0.02,
    clearcoatRoughness: 0.7,
    grainOpacity: 0.035,
    isCorrugated: false,
    defaultThicknessMm: 0.4,
  },
  glossy: {
    key: 'glossy',
    label: 'Glossy Paper',
    baseColor: '#FFFFFF',
    innerColor: '#F1F5F9',
    edgeColor: '#CBD5E1',
    roughness: 0.16,
    metalness: 0.06,
    clearcoat: 0.85,
    clearcoatRoughness: 0.12,
    grainOpacity: 0.012,
    isCorrugated: false,
    defaultThicknessMm: 0.38,
  },
  e_flute: {
    key: 'e_flute',
    label: 'E-flute Corrugated Board',
    baseColor: '#C8A984',
    innerColor: '#B8946B',
    edgeColor: '#8F6C46',
    roughness: 0.86,
    metalness: 0.02,
    clearcoat: 0,
    clearcoatRoughness: 0.9,
    grainOpacity: 0.055,
    isCorrugated: true,
    defaultThicknessMm: 1.5,
  },
};

export function resolvePackagingMaterialPreset(
  materialId: MaterialId,
  paperFinish?: PaperFinish
): PackagingMaterialPreset {
  if (paperFinish === 'glossy' || materialId === 'glossy_paper') {
    return PACKAGING_MATERIAL_PRESETS.glossy;
  }
  if (paperFinish === 'kraft' || materialId === 'kraft_250') {
    return PACKAGING_MATERIAL_PRESETS.kraft;
  }
  if (paperFinish === 'corrugated' || materialId === 'e_flute' || materialId === 'b_flute') {
    return PACKAGING_MATERIAL_PRESETS.e_flute;
  }
  if (materialId === 'coated_paper' || materialId === 'art_carton_350') {
    return PACKAGING_MATERIAL_PRESETS.coated;
  }
  if (paperFinish === 'matte' || materialId === 'matte_paper') {
    return PACKAGING_MATERIAL_PRESETS.matte;
  }
  const spec = MATERIAL_SPECS[materialId];
  return {
    key: spec.isCorrugated ? 'e_flute' : 'matte',
    label: spec.name,
    baseColor: spec.baseColor,
    innerColor: spec.innerColor,
    edgeColor: spec.edgeColor,
    roughness: spec.roughness,
    metalness: spec.metalness,
    clearcoat: 0.05,
    clearcoatRoughness: 0.5,
    grainOpacity: 0.04,
    isCorrugated: spec.isCorrugated,
    defaultThicknessMm: spec.defaultThicknessMm,
  };
}

function createProceduralPaperTexture(
  baseHex: string,
  isCorrugated: boolean,
  maxAnisotropy: number,
  grainOpacity: number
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
      const x = (((i * 7919) % 10007) / 10007) * size;
      const y = (((i * 104729) % 10009) / 10009) * size;
      const len = 1 + (i % 4);
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(255,255,255,${grainOpacity})`
          : `rgba(30,20,10,${grainOpacity})`;
      ctx.fillRect(x, y, len, 1);
    }

    if (isCorrugated) {
      ctx.fillStyle = 'rgba(60,40,20,0.04)';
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
  tex.anisotropy = Math.max(1, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}

function createProceduralFluteEdgeTexture(
  edgeHex: string,
  isCorrugated: boolean,
  thicknessMm: number
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = edgeHex;
    ctx.fillRect(0, 0, 128, 32);

    if (isCorrugated) {
      ctx.strokeStyle = 'rgba(40,24,12,0.5)';
      ctx.lineWidth = Math.min(3, Math.max(1.5, thicknessMm * 1.2));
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

export interface PackagingMaterialSet {
  preset: PackagingMaterialPreset;
  outerMaterial: THREE.MeshPhysicalMaterial;
  innerMaterial: THREE.MeshPhysicalMaterial;
  edgeMaterial: THREE.MeshStandardMaterial;
  defaultMaterials: [THREE.Material, THREE.Material, THREE.Material];
  creaseLineMaterial: THREE.LineBasicMaterial;
  dispose: () => void;
}

/**
 * Builds the PBR material suite for a packaging substrate (Outer, Inner, and Cut/Flute Edge).
 */
export function createPackagingMaterialSet(options: {
  materialId: MaterialId;
  paperFinish?: PaperFinish;
  insideColor?: string;
  thicknessMm: number;
  maxAnisotropy: number;
}): PackagingMaterialSet {
  const { materialId, paperFinish, insideColor, thicknessMm, maxAnisotropy } = options;
  const spec = MATERIAL_SPECS[materialId];
  const preset = resolvePackagingMaterialPreset(materialId, paperFinish);

  const outerBaseHex = spec.baseColor || preset.baseColor;
  const innerBaseHex = insideColor || spec.innerColor || preset.innerColor;
  const edgeBaseHex = spec.edgeColor || preset.edgeColor;

  const outerTex = createProceduralPaperTexture(
    outerBaseHex,
    preset.isCorrugated,
    maxAnisotropy,
    preset.grainOpacity
  );
  const innerTex = createProceduralPaperTexture(
    innerBaseHex,
    preset.isCorrugated,
    maxAnisotropy,
    preset.grainOpacity
  );
  const edgeTex = createProceduralFluteEdgeTexture(edgeBaseHex, preset.isCorrugated, thicknessMm);

  const outerMaterial = new THREE.MeshPhysicalMaterial({
    map: outerTex,
    roughness: preset.roughness,
    metalness: preset.metalness,
    clearcoat: preset.clearcoat,
    clearcoatRoughness: preset.clearcoatRoughness,
  });

  const innerMaterial = new THREE.MeshPhysicalMaterial({
    map: innerTex,
    roughness: Math.min(0.95, preset.roughness + 0.1),
    metalness: preset.metalness,
    clearcoat: preset.clearcoat * 0.25,
    clearcoatRoughness: Math.min(0.95, preset.clearcoatRoughness + 0.2),
  });

  const edgeMaterial = new THREE.MeshStandardMaterial({
    map: edgeTex,
    roughness: 0.92,
    metalness: 0.01,
  });

  const creaseLineMaterial = new THREE.LineBasicMaterial({
    color: 0x0f172a,
    transparent: true,
    opacity: 0.14,
  });

  const disposables: Array<{ dispose: () => void }> = [
    outerTex,
    innerTex,
    edgeTex,
    outerMaterial,
    innerMaterial,
    edgeMaterial,
    creaseLineMaterial,
  ];

  return {
    preset,
    outerMaterial,
    innerMaterial,
    edgeMaterial,
    defaultMaterials: [outerMaterial, innerMaterial, edgeMaterial],
    creaseLineMaterial,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

export interface ResolvedPanelArtwork {
  art: PanelArtworkConfig | undefined;
  sourcePanelId: string;
  uvSlice?: [number, number];
}

/**
 * Resolves the artwork assigned strictly to a panel ID, or inherits from
 * its split-panel logical parent (e.g., gift bag gussets and turnover cuffs).
 */
export function resolveEffectivePanelArtwork(
  artwork: ArtworkState | null | undefined,
  panelId: string,
  surface: PanelSurfaceSide = 'outside'
): ResolvedPanelArtwork {
  if (!artwork) return { art: undefined, sourcePanelId: panelId };

  const sourceMap = surface === 'inside' ? artwork.insidePanels : artwork.panels;
  if (!sourceMap) return { art: undefined, sourcePanelId: panelId };

  const direct = sourceMap[panelId];
  if (direct) {
    return { art: direct, sourcePanelId: panelId };
  }

  if (panelId === 'left_gusset_back') {
    const parentArt = sourceMap.left_gusset ?? sourceMap.left;
    return {
      art: parentArt,
      sourcePanelId: sourceMap.left_gusset ? 'left_gusset' : 'left',
      uvSlice: parentArt ? [0, 0.5] : undefined,
    };
  }
  if (panelId === 'left_gusset_front') {
    const parentArt = sourceMap.left_gusset ?? sourceMap.left;
    return {
      art: parentArt,
      sourcePanelId: sourceMap.left_gusset ? 'left_gusset' : 'left',
      uvSlice: parentArt ? [0.5, 1] : undefined,
    };
  }
  if (panelId === 'right_gusset_front') {
    const parentArt = sourceMap.right_gusset ?? sourceMap.right;
    return {
      art: parentArt,
      sourcePanelId: sourceMap.right_gusset ? 'right_gusset' : 'right',
      uvSlice: parentArt ? [0, 0.5] : undefined,
    };
  }
  if (panelId === 'right_gusset_back') {
    const parentArt = sourceMap.right_gusset ?? sourceMap.right;
    return {
      art: parentArt,
      sourcePanelId: sourceMap.right_gusset ? 'right_gusset' : 'right',
      uvSlice: parentArt ? [0.5, 1] : undefined,
    };
  }
  if (
    panelId === 'front_cuff' ||
    panelId === 'back_cuff' ||
    panelId.startsWith('left_cuff_') ||
    panelId.startsWith('right_cuff_')
  ) {
    const parentArt = sourceMap.cuff ?? sourceMap.top;
    return { art: parentArt, sourcePanelId: sourceMap.cuff ? 'cuff' : 'top' };
  }
  if (panelId === 'top_lid' && sourceMap.top) {
    return { art: sourceMap.top, sourcePanelId: 'top' };
  }
  if (panelId === 'bottom_lid' && sourceMap.bottom) {
    return { art: sourceMap.bottom, sourcePanelId: 'bottom' };
  }

  return { art: undefined, sourcePanelId: panelId };
}

/**
 * Maps any 3D sub-panel mesh ID back to the editable panel ID shown in Artwork Studio.
 */
export function resolveCanonicalSelectionPanelId(
  nodeId: string,
  availableIds: Set<string>
): string {
  if (availableIds.has(nodeId)) return nodeId;
  if (nodeId === 'left_gusset_front' || nodeId === 'left_gusset_back') {
    if (availableIds.has('left_gusset')) return 'left_gusset';
    if (availableIds.has('left')) return 'left';
  }
  if (nodeId === 'right_gusset_front' || nodeId === 'right_gusset_back') {
    if (availableIds.has('right_gusset')) return 'right_gusset';
    if (availableIds.has('right')) return 'right';
  }
  if (
    nodeId === 'front_cuff' ||
    nodeId === 'back_cuff' ||
    nodeId.startsWith('left_cuff_') ||
    nodeId.startsWith('right_cuff_')
  ) {
    if (availableIds.has('cuff')) return 'cuff';
    if (availableIds.has('top')) return 'top';
  }
  if (nodeId === 'top_lid' && availableIds.has('top')) return 'top';
  if (nodeId === 'bottom_lid' && availableIds.has('bottom')) return 'bottom';
  return nodeId;
}

export function doesPanelMatchSelection(
  nodeId: string,
  selectedPanelId: string | null | undefined
): boolean {
  if (!selectedPanelId) return false;
  if (nodeId === selectedPanelId) return true;
  if (
    selectedPanelId === 'left_gusset' &&
    (nodeId === 'left_gusset_front' || nodeId === 'left_gusset_back')
  ) {
    return true;
  }
  if (
    selectedPanelId === 'right_gusset' &&
    (nodeId === 'right_gusset_front' || nodeId === 'right_gusset_back')
  ) {
    return true;
  }
  if (
    selectedPanelId === 'cuff' &&
    (nodeId === 'front_cuff' ||
      nodeId === 'back_cuff' ||
      nodeId.startsWith('left_cuff_') ||
      nodeId.startsWith('right_cuff_'))
  ) {
    return true;
  }
  return false;
}

export interface PanelArtworkMaterialHandle {
  material: THREE.MeshPhysicalMaterial;
  texture: THREE.CanvasTexture;
  update: (params: {
    art: PanelArtworkConfig;
    materialId: MaterialId;
    paperFinish: PaperFinish;
    insideColor?: string;
    uvSlice?: [number, number];
    isSelected?: boolean;
    onTextureUpdated?: () => void;
  }) => void;
  dispose: () => void;
}

/**
 * Creates a persistent per-panel PBR material + CanvasTexture (outer or inner face) that updates
 * synchronously in real time without GPU texture reallocation on every slider change.
 */
export function createPanelArtworkMaterial(options: {
  panelId: string;
  surface?: PanelSurfaceSide;
  widthUnits: number;
  heightUnits: number;
  orientation?: PanelOrientation;
  art: PanelArtworkConfig;
  materialId: MaterialId;
  paperFinish: PaperFinish;
  insideColor?: string;
  maxAnisotropy: number;
  uvSlice?: [number, number];
  isSelected?: boolean;
  onTextureUpdated?: () => void;
}): PanelArtworkMaterialHandle {
  const {
    panelId,
    surface = 'outside',
    widthUnits,
    heightUnits,
    art,
    materialId,
    paperFinish,
    insideColor,
    maxAnisotropy,
    uvSlice,
    isSelected = false,
    onTextureUpdated,
  } = options;

  const aspect = Math.max(0.2, Math.min(5, widthUnits / Math.max(0.01, heightUnits)));
  const baseRes = 640;
  const canvas = document.createElement('canvas');
  canvas.width = aspect >= 1 ? baseRes : Math.max(128, Math.round(baseRes * aspect));
  canvas.height = aspect >= 1 ? Math.max(128, Math.round(baseRes / aspect)) : baseRes;
  canvas.dataset.panelId = `${panelId}-${surface}`;

  const matSpec = MATERIAL_SPECS[materialId];
  const preset = resolvePackagingMaterialPreset(materialId, paperFinish);
  const finishParams = getPaperFinishParams(paperFinish, matSpec);
  const defaultFaceHex = surface === 'inside' ? insideColor || matSpec.innerColor : matSpec.baseColor;

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = art.color || defaultFaceHex;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // GeometryBuilder produces upright, non-mirrored [0..1] UVs per panel surface,
  // so standard flipY=true + ClampToEdgeWrapping guarantees clean isolation.
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.max(1, maxAnisotropy);

  const material = new THREE.MeshPhysicalMaterial({
    map: tex,
    roughness: surface === 'inside' ? Math.min(0.95, finishParams.roughness + 0.08) : finishParams.roughness,
    metalness: finishParams.metalness,
    clearcoat: surface === 'inside' ? preset.clearcoat * 0.25 : preset.clearcoat,
    clearcoatRoughness: surface === 'inside' ? Math.min(0.95, preset.clearcoatRoughness + 0.2) : preset.clearcoatRoughness,
    emissive: new THREE.Color(isSelected ? '#2563EB' : '#000000'),
    emissiveIntensity: isSelected ? 0.12 : 0,
  });

  let updateVersion = 0;

  const runUpdate: PanelArtworkMaterialHandle['update'] = (next) => {
    const version = ++updateVersion;
    const nextSpec = MATERIAL_SPECS[next.materialId];
    const nextPreset = resolvePackagingMaterialPreset(next.materialId, next.paperFinish);
    const nextFinish = getPaperFinishParams(next.paperFinish, nextSpec);
    const nextDefaultHex =
      surface === 'inside'
        ? next.insideColor || nextSpec.innerColor
        : nextSpec.baseColor;

    material.roughness =
      surface === 'inside' ? Math.min(0.95, nextFinish.roughness + 0.08) : nextFinish.roughness;
    material.metalness = nextFinish.metalness;
    material.clearcoat = surface === 'inside' ? nextPreset.clearcoat * 0.25 : nextPreset.clearcoat;
    material.clearcoatRoughness =
      surface === 'inside'
        ? Math.min(0.95, nextPreset.clearcoatRoughness + 0.2)
        : nextPreset.clearcoatRoughness;
    material.emissive.set(next.isSelected ? '#2563EB' : '#000000');
    material.emissiveIntensity = next.isSelected ? 0.12 : 0;

    const didSync = renderPanelArtworkToCanvasSync(
      canvas,
      next.art,
      nextDefaultHex,
      next.paperFinish,
      nextSpec,
      next.uvSlice
    );

    if (didSync) {
      tex.needsUpdate = true;
      next.onTextureUpdated?.();
    } else {
      void renderPanelArtworkToCanvas(
        canvas,
        next.art,
        nextDefaultHex,
        next.paperFinish,
        nextSpec,
        next.uvSlice
      ).then(() => {
        if (version !== updateVersion) return;
        tex.needsUpdate = true;
        next.onTextureUpdated?.();
      });
    }
  };

  runUpdate({
    art,
    materialId,
    paperFinish,
    insideColor,
    uvSlice,
    isSelected,
    onTextureUpdated,
  });

  return {
    material,
    texture: tex,
    update: runUpdate,
    dispose: () => {
      updateVersion++;
      tex.dispose();
      material.dispose();
    },
  };
}
