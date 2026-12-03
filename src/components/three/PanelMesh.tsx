import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { MATERIAL_SPECS } from '../../lib/dielineEngine';
import type { ArtworkState, MaterialId, PanelSurfaceSide, PaperFinish } from '../../types/packaging';
import {
  createPanelBufferGeometry,
  mmToSceneUnits,
  type AccessoryCordSpec,
  type PanelNodeSpec,
} from '../../engines/reconstruction/GeometryBuilder';
import {
  createPanelArtworkMaterial,
  doesPanelMatchSelection,
  resolveEffectivePanelArtwork,
  type PackagingMaterialSet,
  type PanelArtworkMaterialHandle,
} from '../../engines/reconstruction/PackagingMaterial';

interface PanelMeshProps {
  node: PanelNodeSpec;
  thicknessUnits: number;
  materialId: MaterialId;
  materialSet: PackagingMaterialSet;
  artwork?: ArtworkState | null;
  cords: AccessoryCordSpec[];
  maxAnisotropy: number;
  registerPivot: (panelId: string, obj: THREE.Object3D | null) => void;
  onTextureUpdated?: () => void;
  selectedPanelId?: string | null;
  selectedSurface?: PanelSurfaceSide;
  showInternalComponents?: boolean;
  onSelectPanel?: (panelId: string) => void;
}

/**
 * Renders a single packaging panel as an independent THREE.Mesh inside its
 * crease-referenced hinge pivot group, then recursively renders child panels.
 */
export function PanelMesh({
  node,
  thicknessUnits,
  materialId,
  materialSet,
  artwork,
  cords,
  maxAnisotropy,
  registerPivot,
  onTextureUpdated,
  selectedPanelId,
  selectedSurface = 'outside',
  showInternalComponents = true,
  onSelectPanel,
}: PanelMeshProps) {
  const pivotRef = useRef<THREE.Group>(null);

  useEffect(() => {
    registerPivot(node.id, pivotRef.current);
    return () => registerPivot(node.id, null);
  }, [node.id, registerPivot]);

  // Individual panel BufferGeometry (never a shared single-box model)
  const panelGeometry = useMemo(() => {
    return createPanelBufferGeometry(node, thicknessUnits);
  }, [node, thicknessUnits]);

  const edgesGeometry = useMemo(() => {
    return new THREE.EdgesGeometry(panelGeometry, 25);
  }, [panelGeometry]);

  useEffect(() => {
    return () => {
      edgesGeometry.dispose();
      panelGeometry.dispose();
    };
  }, [panelGeometry, edgesGeometry]);

  const matSpec = MATERIAL_SPECS[materialId];
  const paperFinish: PaperFinish =
    artwork?.paperFinish ??
    (matSpec.isCorrugated ? 'corrugated' : materialId === 'kraft_250' ? 'kraft' : 'matte');

  const resolvedOuter = resolveEffectivePanelArtwork(artwork, node.id, 'outside');
  const outerArt = resolvedOuter.art;
  const hasCustomOuterImage = outerArt?.mode === 'image' && Boolean(outerArt.imageDataUrl);
  const hasCustomOuterColor =
    Boolean(outerArt?.color) &&
    outerArt!.color.toUpperCase() !== matSpec.baseColor.toUpperCase();
  const needsCustomOuter = Boolean(outerArt && (hasCustomOuterImage || hasCustomOuterColor));

  const insideDefaultHex = artwork?.insideColor || matSpec.innerColor;
  const resolvedInner = resolveEffectivePanelArtwork(artwork, node.id, 'inside');
  const innerArt = resolvedInner.art;
  const hasCustomInnerImage = innerArt?.mode === 'image' && Boolean(innerArt.imageDataUrl);
  const hasCustomInnerColor =
    Boolean(innerArt?.color) &&
    innerArt!.color.toUpperCase() !== insideDefaultHex.toUpperCase();
  const needsCustomInner = Boolean(innerArt && (hasCustomInnerImage || hasCustomInnerColor));

  const isSelected = doesPanelMatchSelection(node.id, selectedPanelId);
  const highlightOuter = isSelected && selectedSurface === 'outside';
  const highlightInner = isSelected && selectedSurface === 'inside';

  const outerDisplayWidthUnits = node.uvBasis
    ? mmToSceneUnits(node.uvBasis.displayWidthMm)
    : node.widthUnits;
  const outerDisplayHeightUnits = node.uvBasis
    ? mmToSceneUnits(node.uvBasis.displayHeightMm)
    : node.heightUnits;

  const innerDisplayWidthUnits = node.innerUvBasis
    ? mmToSceneUnits(node.innerUvBasis.displayWidthMm)
    : node.widthUnits;
  const innerDisplayHeightUnits = node.innerUvBasis
    ? mmToSceneUnits(node.innerUvBasis.displayHeightMm)
    : node.heightUnits;

  const customOuterHandleRef = useRef<PanelArtworkMaterialHandle | null>(null);
  const customInnerHandleRef = useRef<PanelArtworkMaterialHandle | null>(null);

  // Allocate persistent outer texture/material only when geometry or custom-material toggle changes
  const customOuter = useMemo(() => {
    if (!needsCustomOuter || !outerArt) return null;
    return createPanelArtworkMaterial({
      panelId: node.id,
      surface: 'outside',
      widthUnits: outerDisplayWidthUnits,
      heightUnits: outerDisplayHeightUnits,
      orientation: node.orientation,
      art: outerArt,
      materialId,
      paperFinish,
      maxAnisotropy,
      uvSlice: resolvedOuter.uvSlice,
      isSelected: highlightOuter,
      onTextureUpdated,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id, outerDisplayWidthUnits, outerDisplayHeightUnits, needsCustomOuter, maxAnisotropy]);

  useEffect(() => {
    customOuterHandleRef.current = customOuter;
    return () => {
      customOuter?.dispose();
      if (customOuterHandleRef.current === customOuter) {
        customOuterHandleRef.current = null;
      }
    };
  }, [customOuter]);

  useEffect(() => {
    if (!customOuter || !outerArt) return;
    customOuter.update({
      art: outerArt,
      materialId,
      paperFinish,
      uvSlice: resolvedOuter.uvSlice,
      isSelected: highlightOuter,
      onTextureUpdated,
    });
  }, [
    customOuter,
    outerArt,
    materialId,
    paperFinish,
    resolvedOuter.uvSlice,
    highlightOuter,
    onTextureUpdated,
  ]);

  // Allocate persistent inner texture/material only when inside artwork is customized
  const customInner = useMemo(() => {
    if (!needsCustomInner || !innerArt) return null;
    return createPanelArtworkMaterial({
      panelId: node.id,
      surface: 'inside',
      widthUnits: innerDisplayWidthUnits,
      heightUnits: innerDisplayHeightUnits,
      orientation: node.orientation,
      art: innerArt,
      materialId,
      paperFinish,
      insideColor: artwork?.insideColor,
      maxAnisotropy,
      uvSlice: resolvedInner.uvSlice,
      isSelected: highlightInner,
      onTextureUpdated,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.id, innerDisplayWidthUnits, innerDisplayHeightUnits, needsCustomInner, maxAnisotropy]);

  useEffect(() => {
    customInnerHandleRef.current = customInner;
    return () => {
      customInner?.dispose();
      if (customInnerHandleRef.current === customInner) {
        customInnerHandleRef.current = null;
      }
    };
  }, [customInner]);

  useEffect(() => {
    if (!customInner || !innerArt) return;
    customInner.update({
      art: innerArt,
      materialId,
      paperFinish,
      insideColor: artwork?.insideColor,
      uvSlice: resolvedInner.uvSlice,
      isSelected: highlightInner,
      onTextureUpdated,
    });
  }, [
    customInner,
    innerArt,
    materialId,
    paperFinish,
    artwork?.insideColor,
    resolvedInner.uvSlice,
    highlightInner,
    onTextureUpdated,
  ]);

  // Highlight material clone for default (unprinted) faces when selected
  const selectedDefaultOuter = useMemo(() => {
    if (!highlightOuter || customOuter) return null;
    const cloned = materialSet.outerMaterial.clone();
    cloned.emissive.set('#2563EB');
    cloned.emissiveIntensity = 0.16;
    return cloned;
  }, [highlightOuter, customOuter, materialSet]);

  const selectedDefaultInner = useMemo(() => {
    if (!highlightInner || customInner) return null;
    const cloned = materialSet.innerMaterial.clone();
    cloned.emissive.set('#2563EB');
    cloned.emissiveIntensity = 0.16;
    return cloned;
  }, [highlightInner, customInner, materialSet]);

  useEffect(() => {
    onTextureUpdated?.();
    return () => {
      selectedDefaultOuter?.dispose();
    };
  }, [selectedDefaultOuter, onTextureUpdated]);

  useEffect(() => {
    onTextureUpdated?.();
    return () => {
      selectedDefaultInner?.dispose();
    };
  }, [selectedDefaultInner, onTextureUpdated]);

  const materials = useMemo<THREE.Material[]>(() => {
    const outerMat = customOuter?.material ?? selectedDefaultOuter ?? materialSet.outerMaterial;
    const innerMat = customInner?.material ?? selectedDefaultInner ?? materialSet.innerMaterial;
    if (
      outerMat === materialSet.outerMaterial &&
      innerMat === materialSet.innerMaterial
    ) {
      return materialSet.defaultMaterials;
    }
    return [outerMat, innerMat, materialSet.edgeMaterial];
  }, [customOuter, selectedDefaultOuter, customInner, selectedDefaultInner, materialSet]);

  const attachedCords = useMemo(
    () => cords.filter((c) => c.parentPanelId === node.id),
    [cords, node.id]
  );

  const cordData = useMemo(() => {
    if (attachedCords.length === 0) return [];
    return attachedCords.map((cord) => {
      const curve = new THREE.CatmullRomCurve3(
        cord.points.map(([x, y, z]) => new THREE.Vector3(x, y, z))
      );
      const geo = new THREE.TubeGeometry(curve, 28, cord.radius, 10, false);
      return { id: cord.id, geo };
    });
  }, [attachedCords]);

  const cordMaterial = useMemo(() => {
    if (attachedCords.length === 0) return null;
    return new THREE.MeshStandardMaterial({
      color: new THREE.Color(artwork?.cordColor || '#1D4ED8'),
      roughness: 0.58,
      metalness: 0.04,
    });
  }, [attachedCords.length, artwork?.cordColor]);

  useEffect(() => {
    return () => {
      cordData.forEach((c) => c.geo.dispose());
    };
  }, [cordData]);

  useEffect(() => {
    return () => {
      cordMaterial?.dispose();
    };
  }, [cordMaterial]);

  const highlightEdgeMaterial = useMemo(() => {
    if (!isSelected) return null;
    return new THREE.LineBasicMaterial({
      color: 0x2563eb,
      transparent: true,
      opacity: 0.95,
    });
  }, [isSelected]);

  useEffect(() => {
    return () => {
      highlightEdgeMaterial?.dispose();
    };
  }, [highlightEdgeMaterial]);

  const isMeshVisible = showInternalComponents || !node.isInternal;

  return (
    <group
      ref={pivotRef}
      name={`hinge-${node.id}`}
      position={node.pivotPosition}
    >
      <mesh
        name={`panel-${node.id}`}
        geometry={panelGeometry}
        material={materials}
        visible={isMeshVisible}
        castShadow={isMeshVisible}
        receiveShadow={isMeshVisible}
        onClick={
          onSelectPanel && isMeshVisible
            ? (e) => {
                e.stopPropagation();
                onSelectPanel(node.id);
              }
            : undefined
        }
      >
        <lineSegments
          geometry={edgesGeometry}
          material={highlightEdgeMaterial ?? materialSet.creaseLineMaterial}
          visible={isMeshVisible}
        />
      </mesh>

      {cordMaterial &&
        cordData.map((c) => (
          <mesh
            key={c.id}
            name={c.id}
            geometry={c.geo}
            material={cordMaterial}
            castShadow
            receiveShadow
          />
        ))}

      {node.children.map((child) => (
        <PanelMesh
          key={child.id}
          node={child}
          thicknessUnits={thicknessUnits}
          materialId={materialId}
          materialSet={materialSet}
          artwork={artwork}
          cords={cords}
          maxAnisotropy={maxAnisotropy}
          registerPivot={registerPivot}
          onTextureUpdated={onTextureUpdated}
          selectedPanelId={selectedPanelId}
          selectedSurface={selectedSurface}
          showInternalComponents={showInternalComponents}
          onSelectPanel={onSelectPanel}
        />
      ))}
    </group>
  );
}
