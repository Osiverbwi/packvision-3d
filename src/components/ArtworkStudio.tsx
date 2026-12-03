import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import {
  Box,
  Columns2,
  Crop,
  ImagePlus,
  Maximize,
  Minimize,
  Move,
  Palette,
  RotateCcw,
  RotateCw,
  Sparkles,
  Square,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  clampCropRect,
  computeArtworkPlacement,
  createSampleBrandArtworkDataUrl,
  loadImageCached,
} from '../engines/artworkCompositor';
import { buildPackagingBlueprint } from '../engines/reconstruction/GeometryBuilder';
import { resolveCanonicalSelectionPanelId } from '../engines/reconstruction/PackagingMaterial';
import { MATERIAL_SPECS, formatDim } from '../lib/dielineEngine';
import { createDefaultPanelArtwork } from '../lib/projectRepository';
import type {
  ArtworkState,
  DielineGeometry,
  LineStyleConfig,
  MappedPanelNode,
  PackagingConfig,
  PanelArtworkConfig,
  PanelMappingResult,
  PanelSurfaceSide,
  PaperFinish,
  StudioEnvironmentConfig,
} from '../types/packaging';
import { ThreeDScene, type ThreeDSceneHandle } from './three/ThreeDScene';

interface ArtworkStudioProps {
  config: PackagingConfig;
  lineStyles: LineStyleConfig;
  geometry: DielineGeometry;
  mappingResult: PanelMappingResult;
  artwork: ArtworkState;
  studio: StudioEnvironmentConfig;
  selectedPanelId: string | null;
  onSelectPanel: (panelId: string) => void;
  onUpdatePanelArtwork: (panelId: string, next: PanelArtworkConfig) => void;
  onUpdateInsidePanelArtwork?: (panelId: string, next: PanelArtworkConfig) => void;
  onUpdateArtworkMeta: (patch: Partial<Omit<ArtworkState, 'panels'>>) => void;
  onChangeFold: (foldProgress: number) => void;
  onOpen3DStudio: () => void;
}

const SWATCH_COLORS = [
  '#FFFFFF',
  '#F5EFE6',
  '#E2E8F0',
  '#0F172A',
  '#1D4ED8',
  '#059669',
  '#DC2626',
  '#D97706',
];

const PAPER_FINISHES: Array<{ id: PaperFinish; label: string }> = [
  { id: 'matte', label: 'Matte Coated' },
  { id: 'glossy', label: 'Glossy Laminated' },
  { id: 'uncoated', label: 'Uncoated Paper' },
  { id: 'kraft', label: 'Natural Kraft' },
  { id: 'corrugated', label: 'Corrugated E/B-Flute' },
];

function getPanelPriorityRank(panel: MappedPanelNode): number {
  const id = panel.id.toLowerCase();
  if (id === 'front' || panel.role === 'front') return 0;
  if (id === 'back' || panel.role === 'back') return 1;
  if (id === 'left' || id === 'left_gusset' || panel.role === 'left') return 2;
  if (id === 'right' || id === 'right_gusset' || panel.role === 'right') return 3;
  if (id === 'top' || id === 'top_lid' || id === 'cuff' || panel.role === 'top') return 4;
  if (id === 'bottom' || id === 'bottom_lid' || panel.role === 'bottom') return 5;
  if (id === 'top_tuck') return 6;
  if (id === 'front_roll') return 7;
  if (id === 'left_inner') return 8;
  if (id === 'right_inner') return 9;
  if (id === 'ear_left') return 10;
  if (id === 'ear_right') return 11;
  if (id === 'bottom_tuck') return 12;
  if (id.startsWith('dust_') || panel.role === 'flap') return 13;
  if (panel.role === 'gusset') return 14;
  if (id === 'glue' || panel.role === 'glue_flap') return 15;
  return 20;
}

type StageViewMode = 'split' | '2d' | '3d';

export function ArtworkStudio({
  config,
  lineStyles,
  geometry,
  mappingResult,
  artwork,
  studio,
  selectedPanelId,
  onSelectPanel,
  onUpdatePanelArtwork,
  onUpdateInsidePanelArtwork,
  onUpdateArtworkMeta,
  onChangeFold,
  onOpen3DStudio,
}: ArtworkStudioProps) {
  const matSpec = MATERIAL_SPECS[config.materialId];

  const panels: MappedPanelNode[] = useMemo(() => {
    const base =
      mappingResult.nodes.length > 0
        ? mappingResult.nodes
        : geometry.panels.map((p, i) => ({
            ...p,
            isAnchor: i === 0,
            parentId: null,
            hingeEdge: null,
            foldAngleDeg: 0,
            startPhase: 0,
            endPhase: 1,
            depth: 0,
          }));
    return [...base].sort((a, b) => getPanelPriorityRank(a) - getPanelPriorityRank(b));
  }, [mappingResult.nodes, geometry.panels]);

  const panelIdSet = useMemo(() => new Set(panels.map((p) => p.id)), [panels]);

  const blueprint = useMemo(
    () => buildPackagingBlueprint(config, geometry, mappingResult),
    [config, geometry, mappingResult]
  );

  const activePanel = useMemo(() => {
    if (selectedPanelId) {
      const canonical = resolveCanonicalSelectionPanelId(selectedPanelId, panelIdSet);
      const found = panels.find((p) => p.id === canonical);
      if (found) return found;
    }
    return panels.find((p) => p.id === 'front' || p.role === 'front') ?? panels[0];
  }, [selectedPanelId, panelIdSet, panels]);

  const activeId = activePanel?.id ?? 'front';

  useEffect(() => {
    if (activePanel && selectedPanelId !== activePanel.id) {
      onSelectPanel(activePanel.id);
    }
  }, [activePanel, selectedPanelId, onSelectPanel]);

  const [surfaceTab, setSurfaceTab] = useState<PanelSurfaceSide>('outside');
  const insideDefaultHex = artwork.insideColor || matSpec.innerColor;
  const surfacePanelsMap = useMemo(
    () => (surfaceTab === 'inside' ? (artwork.insidePanels ?? {}) : artwork.panels),
    [surfaceTab, artwork.insidePanels, artwork.panels]
  );
  const defaultSurfaceColor = surfaceTab === 'inside' ? insideDefaultHex : matSpec.baseColor;

  const activeArt: PanelArtworkConfig = useMemo(() => {
    return surfacePanelsMap[activeId] ?? createDefaultPanelArtwork(defaultSurfaceColor);
  }, [surfacePanelsMap, activeId, defaultSurfaceColor]);

  const [viewMode, setViewMode] = useState<StageViewMode>('split');
  const [dragTargetPanelId, setDragTargetPanelId] = useState<string | null>(null);
  const [showCropControls, setShowCropControls] = useState(false);
  const [isDraggingArtwork, setIsDraggingArtwork] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const previewBoxRef = useRef<HTMLDivElement>(null);
  const preview3DRef = useRef<ThreeDSceneHandle | null>(null);
  const dragOriginRef = useRef<{
    clientX: number;
    clientY: number;
    offsetX: number;
    offsetY: number;
    boxW: number;
    boxH: number;
  } | null>(null);

  const assignArtworkPatch = (panelId: string, patch: Partial<PanelArtworkConfig>) => {
    const existing =
      (surfaceTab === 'inside'
        ? artwork.insidePanels?.[panelId]
        : artwork.panels[panelId]) ?? createDefaultPanelArtwork(defaultSurfaceColor);
    const updated = { ...existing, ...patch };
    if (surfaceTab === 'inside' && onUpdateInsidePanelArtwork) {
      onUpdateInsidePanelArtwork(panelId, updated);
    } else {
      onUpdatePanelArtwork(panelId, updated);
    }
  };

  const patchArt = (patch: Partial<PanelArtworkConfig>) => {
    assignArtworkPatch(activeId, patch);
  };

  const handleImageFileForPanel = (file: File, targetPanelId: string) => {
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = String(reader.result || '');
      try {
        const img = await loadImageCached(dataUrl);
        assignArtworkPatch(targetPanelId, {
          mode: 'image',
          imageDataUrl: dataUrl,
          imageFileName: file.name,
          imageNaturalWidth: img.naturalWidth || img.width,
          imageNaturalHeight: img.naturalHeight || img.height,
          offsetX: 0,
          offsetY: 0,
          scale: 1,
          rotationDeg: 0,
          fitMode: 'contain',
          cropRect: { x: 0, y: 0, width: 1, height: 1 },
        });
        onSelectPanel(targetPanelId);
      } catch {
        // Ignore broken decode
      }
    };
    reader.readAsDataURL(file);
  };

  const handleUseSampleArtwork = () => {
    const sample = createSampleBrandArtworkDataUrl(activePanel?.name || 'PACKVISION', '#1D4ED8');
    void loadImageCached(sample.dataUrl).catch(() => {});
    patchArt({
      mode: 'image',
      imageDataUrl: sample.dataUrl,
      imageFileName: `${activeId}-sample-design.png`,
      imageNaturalWidth: sample.width,
      imageNaturalHeight: sample.height,
      offsetX: 0,
      offsetY: 0,
      scale: 1,
      rotationDeg: 0,
      fitMode: 'cover',
      cropRect: { x: 0, y: 0, width: 1, height: 1 },
    });
  };

  // Match stage aspect ratio to the panel's assembled 3D UV aspect ratio for active surface
  const bpPanel = blueprint.panelsById[activeId];
  const activeUvBasis =
    surfaceTab === 'inside' ? (bpPanel?.innerUvBasis ?? bpPanel?.uvBasis) : bpPanel?.uvBasis;
  const panelW = Math.max(
    10,
    activeUvBasis?.displayWidthMm ?? activePanel?.width ?? geometry.effectiveLengthMm
  );
  const panelH = Math.max(
    10,
    activeUvBasis?.displayHeightMm ?? activePanel?.height ?? geometry.effectiveHeightMm
  );

  const maxStageW = viewMode === 'split' ? 300 : 440;
  const maxStageH = viewMode === 'split' ? 320 : 390;
  const pxScale = Math.min(maxStageW / panelW, maxStageH / panelH);
  const stageW = Math.max(48, Math.round(panelW * pxScale));
  const stageH = Math.max(48, Math.round(panelH * pxScale));
  const bleedPx = Math.max(5, Math.round(geometry.bleedOffsetMm * pxScale));

  const placement = useMemo(() => {
    if (activeArt.mode !== 'image' || !activeArt.imageDataUrl) return null;
    return computeArtworkPlacement(
      stageW,
      stageH,
      activeArt.imageNaturalWidth || stageW,
      activeArt.imageNaturalHeight || stageH,
      activeArt
    );
  }, [activeArt, stageW, stageH]);

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activeArt.mode !== 'image' || !activeArt.imageDataUrl) return;
    const rect = previewBoxRef.current?.getBoundingClientRect();
    if (!rect) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDraggingArtwork(true);
    dragOriginRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      offsetX: activeArt.offsetX,
      offsetY: activeArt.offsetY,
      boxW: rect.width,
      boxH: rect.height,
    };
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDraggingArtwork || !dragOriginRef.current) return;
    const dx = e.clientX - dragOriginRef.current.clientX;
    const dy = e.clientY - dragOriginRef.current.clientY;
    const nextX = Math.max(
      -1,
      Math.min(1, dragOriginRef.current.offsetX + (dx / dragOriginRef.current.boxW) * 2)
    );
    const nextY = Math.max(
      -1,
      Math.min(1, dragOriginRef.current.offsetY + (dy / dragOriginRef.current.boxH) * 2)
    );
    patchArt({
      offsetX: Number(nextX.toFixed(3)),
      offsetY: Number(nextY.toFixed(3)),
      fitMode: 'custom',
    });
  };

  const handleStagePointerUp = () => {
    setIsDraggingArtwork(false);
    dragOriginRef.current = null;
  };

  const handle3DSelectPanel = (clickedNodeId: string) => {
    const canonical = resolveCanonicalSelectionPanelId(clickedNodeId, panelIdSet);
    onSelectPanel(canonical);
  };

  return (
    <div className="flex-1 flex min-w-0 h-full bg-[#F8FAFC] overflow-hidden select-none">
      {/* Center Synchronized 2D Artwork Canvas + Live 3D Viewer */}
      <div className="flex-1 flex flex-col min-w-0 h-full relative">
        {/* Top Stage Header Bar */}
        <div className="h-12 shrink-0 bg-white border-b border-slate-200 px-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 shrink-0">
              {surfaceTab === 'inside' ? 'Inside' : 'Outside'}
            </span>
            <span className="text-sm font-semibold text-slate-900 truncate">
              {activePanel?.name || 'Panel'}
            </span>
            <span className="text-xs font-[family-name:var(--font-mono)] tabular-nums text-slate-500 shrink-0">
              {formatDim(panelW, config.unit)} × {formatDim(panelH, config.unit)}
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <div className="hidden xl:flex items-center gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-0.5 block"
                  style={{ backgroundColor: lineStyles.bleed.color }}
                  aria-hidden="true"
                />
                <span>Bleed</span>
              </span>
              <span className="text-slate-300">·</span>
              <span className="inline-flex items-center gap-1.5">
                <span
                  className="w-3 h-0.5 block"
                  style={{ backgroundColor: lineStyles.cut.color }}
                  aria-hidden="true"
                />
                <span>Trim</span>
              </span>
            </div>

            {/* Split / 2D / 3D Mode Switcher */}
            <div className="flex items-center p-0.5 rounded-lg bg-slate-100 border border-slate-200/80">
              <button
                type="button"
                onClick={() => setViewMode('split')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === 'split'
                    ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Columns2 className="w-3 h-3" aria-hidden="true" />
                <span>2D + 3D</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('2d')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === '2d'
                    ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Square className="w-3 h-3" aria-hidden="true" />
                <span>2D</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode('3d')}
                className={`px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer transition-colors ${
                  viewMode === '3d'
                    ? 'bg-white text-slate-900 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Box className="w-3 h-3" aria-hidden="true" />
                <span>3D</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Stage Grid (2D Placement + Live Synchronized 3D Viewer) */}
        <div
          className={`flex-1 min-h-0 grid overflow-hidden ${
            viewMode === 'split' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {/* 2D Artwork Placement Dropzone & Interactive Stage */}
          {viewMode !== '3d' && (
            <div
              data-testid="artwork-stage-dropzone"
              onDragOver={(e) => {
                e.preventDefault();
                setDragTargetPanelId(activeId);
              }}
              onDragLeave={() => setDragTargetPanelId(null)}
              onDrop={(e) => {
                e.preventDefault();
                setDragTargetPanelId(null);
                const file = e.dataTransfer.files?.[0];
                if (file) handleImageFileForPanel(file, activeId);
              }}
              className="relative flex flex-col items-center justify-center p-6 overflow-auto border-b md:border-b-0 md:border-r border-slate-200"
              style={{
                backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
                backgroundSize: '20px 20px',
              }}
            >
              {/* Bleed Container */}
              <div
                className={`relative bg-white shadow-sm transition-shadow ${
                  dragTargetPanelId === activeId ? 'ring-2 ring-blue-600' : ''
                }`}
                style={{
                  width: stageW + bleedPx * 2,
                  height: stageH + bleedPx * 2,
                  padding: bleedPx,
                  border: `1.5px solid ${lineStyles.bleed.color}`,
                }}
              >
                {/* Panel Trim / Cut Box */}
                <div
                  ref={previewBoxRef}
                  onPointerDown={handleStagePointerDown}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={handleStagePointerUp}
                  onPointerCancel={handleStagePointerUp}
                  className={`relative w-full h-full overflow-hidden ${
                    activeArt.mode === 'image' && activeArt.imageDataUrl
                      ? isDraggingArtwork
                        ? 'cursor-grabbing'
                        : 'cursor-grab'
                      : 'cursor-default'
                  }`}
                  style={{
                    backgroundColor: activeArt.color || defaultSurfaceColor,
                    border: `1.5px solid ${lineStyles.cut.color}`,
                  }}
                >
                  {activeArt.mode === 'image' && activeArt.imageDataUrl && placement ? (
                    <div
                      className="absolute pointer-events-none"
                      style={{
                        left: placement.destCenterX,
                        top: placement.destCenterY,
                        width: placement.destW,
                        height: placement.destH,
                        transform: `translate(-50%, -50%) rotate(${activeArt.rotationDeg}deg)`,
                        overflow: 'hidden',
                      }}
                    >
                      <img
                        src={activeArt.imageDataUrl}
                        alt={`Artwork ${activePanel?.name || 'panel'}`}
                        draggable={false}
                        className="max-w-none select-none"
                        style={{
                          width: `${100 / Math.max(0.05, activeArt.cropRect.width)}%`,
                          height: `${100 / Math.max(0.05, activeArt.cropRect.height)}%`,
                          transform: `translate(-${activeArt.cropRect.x * 100}%, -${
                            activeArt.cropRect.y * 100
                          }%)`,
                        }}
                      />
                    </div>
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center pointer-events-none">
                      <ImagePlus className="w-6 h-6 text-slate-400/80 mb-1.5" aria-hidden="true" />
                      <p className="text-[11px] font-medium text-slate-600 leading-snug max-w-[200px]">
                        {activeArt.mode === 'color'
                          ? `Warna Solid (${activeArt.color})`
                          : 'Tarik & lepas PNG/JPG ke bidang ini atau pilih dari panel kanan'}
                      </p>
                    </div>
                  )}
                </div>

                <span className="absolute -top-5 left-0 text-[11px] font-[family-name:var(--font-mono)] text-slate-500 tabular-nums whitespace-nowrap">
                  {activePanel?.name} ({surfaceTab === 'inside' ? 'Inside' : 'Outside'}) ·{' '}
                  {Math.round(panelW)}×{Math.round(panelH)} mm
                </span>
              </div>

              {activeArt.mode === 'image' && activeArt.imageDataUrl && (
                <p className="mt-3 text-[11px] text-slate-500">
                  Seret gambar di kanvas 2D untuk menggeser posisi pada panel ini.
                </p>
              )}
            </div>
          )}

          {/* Synchronized Interactive 3D Viewer */}
          {viewMode !== '2d' && (
            <div className="relative w-full h-full min-h-[260px] bg-[#E9EDF3] overflow-hidden">
              <ThreeDScene
                ref={preview3DRef}
                config={config}
                geometry={geometry}
                mappingResult={mappingResult}
                artwork={artwork}
                studio={studio}
                selectedPanelId={activeId}
                selectedSurface={surfaceTab}
                onSelectPanel={handle3DSelectPanel}
              />

              {/* Subtle Top-Left 3D Selection Label */}
              <div className="absolute top-2.5 left-2.5 z-10 bg-white/95 border border-slate-200 rounded-lg px-2.5 py-1 shadow-2xs pointer-events-none">
                <span className="text-[11px] font-medium text-slate-700">
                  3D Live · Terpilih:{' '}
                  <strong className="font-semibold text-blue-700">
                    {activePanel?.name} ({surfaceTab === 'inside' ? 'Inside' : 'Outside'})
                  </strong>
                </span>
              </div>

              {/* Top-Right Camera Reset */}
              <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => preview3DRef.current?.resetCamera()}
                  title="Reset kamera 3D"
                  aria-label="Reset kamera 3D"
                  className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/95 border border-slate-200 text-slate-700 hover:bg-white hover:text-slate-900 shadow-2xs cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>

              {/* Bottom Compact Open / Close Fold Slider */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 bg-white/95 border border-slate-200 rounded-lg px-3 py-1.5 shadow-xs">
                <button
                  type="button"
                  onClick={() => {
                    preview3DRef.current?.openPackaging();
                    onChangeFold(0);
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                    config.foldProgress <= 0.02
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  OPEN
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.01}
                  value={config.foldProgress}
                  onChange={(e) => onChangeFold(parseFloat(e.target.value))}
                  aria-label="Simulasi lipatan Open-Close di Artwork Studio"
                  className="studio-slider w-24"
                />
                <button
                  type="button"
                  onClick={() => {
                    preview3DRef.current?.closePackaging();
                    onChangeFold(1);
                  }}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                    config.foldProgress >= 0.98
                      ? 'bg-blue-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  CLOSE
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Panel Strip Switcher (Click to select, Drag & Drop to assign directly) */}
        <div className="shrink-0 bg-white border-t border-slate-200 px-4 py-2 flex items-center justify-between gap-3 overflow-x-auto">
          <div className="flex items-center gap-1.5">
            {panels.map((p, idx) => {
              const pArt = surfacePanelsMap[p.id];
              const hasImage = pArt?.mode === 'image' && Boolean(pArt.imageDataUrl);
              const isSelected = p.id === activeId;
              const isDropTarget = dragTargetPanelId === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  data-panel-tab={p.id}
                  onClick={() => onSelectPanel(p.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragTargetPanelId(p.id);
                  }}
                  onDragLeave={() => setDragTargetPanelId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragTargetPanelId(null);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleImageFileForPanel(file, p.id);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer flex items-center gap-2 border ${
                    isDropTarget
                      ? 'border-blue-600 ring-2 ring-blue-500/30 bg-blue-50 text-blue-800'
                      : isSelected
                        ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                        : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {hasImage ? (
                    <img
                      src={pArt.imageDataUrl}
                      alt=""
                      className="w-4 h-4 rounded-xs object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <span
                      className="w-3.5 h-3.5 rounded-xs border border-slate-300 shrink-0"
                      style={{ backgroundColor: pArt?.color || defaultSurfaceColor }}
                      aria-hidden="true"
                    />
                  )}
                  <span className="font-[family-name:var(--font-mono)] text-[11px] text-slate-400">
                    {idx + 1}
                  </span>
                  <span>{p.name}</span>
                </button>
              );
            })}
          </div>

          <Button size="sm" variant="outline" onClick={onOpen3DStudio} className="shrink-0">
            <Box className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
            <span>3D Studio</span>
          </Button>
        </div>
      </div>

      {/* Right Edit Inspector */}
      <aside className="w-[336px] shrink-0 bg-white border-l border-slate-200 h-full overflow-y-auto p-4 flex flex-col gap-4">
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
              Artwork Mapping Studio
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Klik panel di daftar atau model 3D, lalu unggah atau tarik gambar ke bidang.
            </p>
          </div>
        </div>

        {/* Panel Selector List (Supports Click & Drag-and-Drop Image Assignment) */}
        <div className="flex flex-col gap-1.5 max-h-48 overflow-y-auto pr-1">
          {panels.map((p, idx) => {
            const outArt = artwork.panels[p.id];
            const inArt = artwork.insidePanels?.[p.id];
            const pArt = surfacePanelsMap[p.id];
            const hasImage = pArt?.mode === 'image' && Boolean(pArt.imageDataUrl);
            const hasOutImg = outArt?.mode === 'image' && Boolean(outArt.imageDataUrl);
            const hasInImg = inArt?.mode === 'image' && Boolean(inArt.imageDataUrl);
            const isSelected = p.id === activeId;
            const isDropTarget = dragTargetPanelId === p.id;
            return (
              <button
                key={p.id}
                type="button"
                data-panel-card={p.id}
                onClick={() => onSelectPanel(p.id)}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragTargetPanelId(p.id);
                }}
                onDragLeave={() => setDragTargetPanelId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragTargetPanelId(null);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleImageFileForPanel(file, p.id);
                }}
                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  isDropTarget
                    ? 'border-blue-600 bg-blue-50 ring-2 ring-blue-500/30'
                    : isSelected
                      ? 'border-blue-600 bg-blue-50/70'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {hasImage ? (
                    <img
                      src={pArt.imageDataUrl}
                      alt=""
                      className="w-6 h-6 rounded border border-slate-200 object-cover shrink-0"
                    />
                  ) : (
                    <span className="w-6 h-6 rounded bg-slate-100 text-[11px] font-[family-name:var(--font-mono)] font-semibold text-slate-700 flex items-center justify-center shrink-0">
                      {idx + 1}
                    </span>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 truncate">{p.name}</div>
                    <div className="text-[10px] font-[family-name:var(--font-mono)] text-slate-400">
                      ID: {p.id}
                      {p.isInternal ? ' · Internal' : ''}
                    </div>
                  </div>
                </div>
                <span className="text-[11px] text-slate-500 shrink-0">
                  {hasOutImg && hasInImg
                    ? 'Out + In'
                    : hasImage
                      ? 'Image'
                      : hasOutImg || hasInImg
                        ? hasOutImg
                          ? 'Out Img'
                          : 'In Img'
                        : 'Colour'}
                </span>
              </button>
            );
          })}
        </div>

        {/* Outside / Inside Surface Selector + Mode Toggle */}
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100" role="tablist" aria-label="Pilih sisi panel">
            <button
              type="button"
              role="tab"
              aria-selected={surfaceTab === 'outside'}
              data-surface-tab="outside"
              onClick={() => setSurfaceTab('outside')}
              className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                surfaceTab === 'outside'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Outside Surface
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={surfaceTab === 'inside'}
              data-surface-tab="inside"
              onClick={() => setSurfaceTab('inside')}
              className={`py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                surfaceTab === 'inside'
                  ? 'bg-white text-blue-700 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Inside Surface
            </button>
          </div>

          <div className="grid grid-cols-2 p-1 rounded-lg bg-slate-100">
            <button
              type="button"
              onClick={() => patchArt({ mode: 'image' })}
              className={`py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeArt.mode === 'image'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Image</span>
            </button>
            <button
              type="button"
              onClick={() => patchArt({ mode: 'color' })}
              className={`py-1.5 rounded-md text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                activeArt.mode === 'color'
                  ? 'bg-white text-slate-900 shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Palette className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Colour</span>
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
            aria-label={`Unggah artwork untuk ${activePanel?.name || activeId}`}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleImageFileForPanel(f, activeId);
              e.target.value = '';
            }}
          />

          {activeArt.mode === 'image' ? (
            <div className="flex flex-col gap-3.5">
              {/* Upload / Replace / Sample / Remove */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="flex-1"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{activeArt.imageDataUrl ? 'Ganti Gambar' : 'Unggah Gambar'}</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={handleUseSampleArtwork}
                    title="Pasang contoh desain grafis"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                    <span>Contoh</span>
                  </Button>
                  {activeArt.imageDataUrl && (
                    <Button
                      type="button"
                      size="icon-sm"
                      variant="outline"
                      aria-label="Hapus gambar panel"
                      title="Hapus artwork panel ini"
                      onClick={() =>
                        patchArt({
                          mode: 'color',
                          color: defaultSurfaceColor,
                          imageDataUrl: undefined,
                          imageFileName: undefined,
                          imageNaturalWidth: undefined,
                          imageNaturalHeight: undefined,
                        })
                      }
                    >
                      <Trash2 className="w-3.5 h-3.5 text-red-600" />
                    </Button>
                  )}
                </div>
                {activeArt.imageFileName && (
                  <p className="text-[11px] text-slate-500 truncate font-[family-name:var(--font-mono)]">
                    {activeArt.imageFileName}
                    {activeArt.imageNaturalWidth && activeArt.imageNaturalHeight
                      ? ` · ${activeArt.imageNaturalWidth}×${activeArt.imageNaturalHeight}`
                      : ''}
                  </p>
                )}
              </div>

              {/* Contain / Cover / Center / Reset */}
              <div className="grid grid-cols-4 gap-1.5">
                <Button
                  type="button"
                  size="xs"
                  variant={activeArt.fitMode === 'contain' ? 'default' : 'outline'}
                  title="Mode Contain (utuh dengan proporsi terjaga)"
                  onClick={() =>
                    patchArt({ fitMode: 'contain', offsetX: 0, offsetY: 0, scale: 1 })
                  }
                >
                  <Minimize className="w-3 h-3" aria-hidden="true" />
                  <span>Contain</span>
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant={activeArt.fitMode === 'cover' ? 'default' : 'outline'}
                  title="Mode Cover (penuhi panel dengan proporsi terjaga)"
                  onClick={() =>
                    patchArt({ fitMode: 'cover', offsetX: 0, offsetY: 0, scale: 1 })
                  }
                >
                  <Maximize className="w-3 h-3" aria-hidden="true" />
                  <span>Cover</span>
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => patchArt({ offsetX: 0, offsetY: 0 })}
                >
                  <Move className="w-3 h-3" aria-hidden="true" />
                  <span>Center</span>
                </Button>
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() =>
                    patchArt({
                      offsetX: 0,
                      offsetY: 0,
                      scale: 1,
                      rotationDeg: 0,
                      fitMode: 'contain',
                      cropRect: { x: 0, y: 0, width: 1, height: 1 },
                    })
                  }
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>Reset</span>
                </Button>
              </div>

              {/* Position X & Y */}
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-500">Posisi X (%)</Label>
                  <Input
                    type="number"
                    min={-100}
                    max={100}
                    step={2}
                    value={Math.round(activeArt.offsetX * 100)}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) {
                        patchArt({
                          offsetX: Math.max(-1, Math.min(1, val / 100)),
                          fitMode: 'custom',
                        });
                      }
                    }}
                    className="h-8 font-[family-name:var(--font-mono)] tabular-nums text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] text-slate-500">Posisi Y (%)</Label>
                  <Input
                    type="number"
                    min={-100}
                    max={100}
                    step={2}
                    value={Math.round(activeArt.offsetY * 100)}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) {
                        patchArt({
                          offsetY: Math.max(-1, Math.min(1, val / 100)),
                          fitMode: 'custom',
                        });
                      }
                    }}
                    className="h-8 font-[family-name:var(--font-mono)] tabular-nums text-xs"
                  />
                </div>
              </div>

              {/* Scale Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">Skala Artwork</span>
                  <span className="font-[family-name:var(--font-mono)] tabular-nums text-slate-900 font-semibold">
                    {Math.round(activeArt.scale * 100)}%
                  </span>
                </div>
                <Slider
                  min={20}
                  max={250}
                  step={2}
                  value={[Math.round(activeArt.scale * 100)]}
                  onValueChange={(vals) => {
                    const next = Array.isArray(vals) ? vals[0] : vals;
                    patchArt({ scale: Number((next / 100).toFixed(2)), fitMode: 'custom' });
                  }}
                />
              </div>

              {/* Rotation Slider */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-600 font-medium">Rotasi</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        patchArt({ rotationDeg: ((activeArt.rotationDeg + 90 + 180) % 360) - 180 })
                      }
                      className="text-[11px] text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCw className="w-3 h-3" aria-hidden="true" />
                      <span>+90°</span>
                    </button>
                    <span className="font-[family-name:var(--font-mono)] tabular-nums text-slate-900 font-semibold">
                      {activeArt.rotationDeg}°
                    </span>
                  </div>
                </div>
                <Slider
                  min={-180}
                  max={180}
                  step={1}
                  value={[activeArt.rotationDeg]}
                  onValueChange={(vals) => {
                    const next = Array.isArray(vals) ? vals[0] : vals;
                    patchArt({ rotationDeg: next });
                  }}
                />
              </div>

              {/* Crop Controls */}
              <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowCropControls((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-800 cursor-pointer"
                  >
                    <Crop className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                    <span>Crop Gambar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      patchArt({ cropRect: { x: 0, y: 0, width: 1, height: 1 } })
                    }
                    className="text-[11px] text-blue-600 hover:text-blue-700 cursor-pointer"
                  >
                    Reset Crop
                  </button>
                </div>

                {showCropControls && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    {(
                      [
                        { key: 'x', label: 'Crop X %' },
                        { key: 'y', label: 'Crop Y %' },
                        { key: 'width', label: 'Lebar %' },
                        { key: 'height', label: 'Tinggi %' },
                      ] as const
                    ).map(({ key, label }) => (
                      <label key={key} className="space-y-0.5">
                        <span className="text-[10px] text-slate-500">{label}</span>
                        <Input
                          type="number"
                          min={key === 'width' || key === 'height' ? 10 : 0}
                          max={100}
                          step={5}
                          value={Math.round(activeArt.cropRect[key] * 100)}
                          onChange={(e) => {
                            const val = parseFloat(e.target.value);
                            if (Number.isNaN(val)) return;
                            patchArt({
                              cropRect: clampCropRect({
                                ...activeArt.cropRect,
                                [key]: val / 100,
                              }),
                            });
                          }}
                          className="h-7 text-xs font-[family-name:var(--font-mono)] tabular-nums bg-white"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-700">Warna Permukaan Panel</span>
                <div className="flex items-center gap-2">
                  <input
                    type="color"
                    value={activeArt.color}
                    onChange={(e) => patchArt({ color: e.target.value })}
                    aria-label="Pilih warna panel"
                    className="w-7 h-7 rounded border border-slate-300 cursor-pointer p-0 bg-transparent"
                  />
                  <span className="text-xs font-[family-name:var(--font-mono)] text-slate-600 uppercase">
                    {activeArt.color}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-8 gap-1.5">
                {SWATCH_COLORS.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    onClick={() => patchArt({ color: hex })}
                    aria-label={`Warna ${hex}`}
                    className={`w-full aspect-square rounded-md border cursor-pointer transition-transform hover:scale-105 ${
                      activeArt.color.toUpperCase() === hex
                        ? 'ring-2 ring-blue-600 border-white'
                        : 'border-slate-300'
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Global Inside, Cord & Paper Finish Controls */}
        <div className="flex flex-col gap-3 pt-3 border-t border-slate-100">
          <h3 className="text-xs font-semibold text-slate-900">Material & Finishing Kertas</h3>

          <div className="grid grid-cols-2 gap-2.5">
            <label className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50/60 cursor-pointer">
              <span className="text-xs font-medium text-slate-700">Inside</span>
              <input
                type="color"
                value={artwork.insideColor}
                onChange={(e) => onUpdateArtworkMeta({ insideColor: e.target.value })}
                aria-label="Warna bagian dalam kemasan"
                className="w-6 h-6 rounded border border-slate-300 cursor-pointer p-0 bg-transparent"
              />
            </label>

            <label className="flex items-center justify-between px-2.5 py-2 rounded-lg border border-slate-200 bg-slate-50/60 cursor-pointer">
              <span className="text-xs font-medium text-slate-700">Cord</span>
              <input
                type="color"
                value={artwork.cordColor}
                onChange={(e) => onUpdateArtworkMeta({ cordColor: e.target.value })}
                aria-label="Warna tali paper bag"
                className="w-6 h-6 rounded border border-slate-300 cursor-pointer p-0 bg-transparent"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1">
            <span className="text-xs text-slate-600">Finishing Kertas</span>
            <select
              value={artwork.paperFinish}
              onChange={(e) =>
                onUpdateArtworkMeta({ paperFinish: e.target.value as PaperFinish })
              }
              className="h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              {PAPER_FINISHES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </aside>
    </div>
  );
}
