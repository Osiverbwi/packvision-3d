import {
  Camera,
  Download,
  Eye,
  EyeOff,
  Layers,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Sliders,
  Sun,
} from 'lucide-react';
import {
  forwardRef,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import type * as THREE from 'three';
import {
  buildPackagingBlueprint,
} from '../engines/reconstruction/GeometryBuilder';
import { MATERIAL_SPECS } from '../lib/dielineEngine';
import { createDefaultStudioEnvironment } from '../lib/projectRepository';
import type {
  ArtworkState,
  CameraPreset,
  DielineGeometry,
  MaterialId,
  PackagingConfig,
  PanelMappingResult,
  StudioBackgroundPreset,
  StudioEnvironmentConfig,
  StudioLightingPreset,
} from '../types/packaging';
import {
  ThreeDScene,
  type InspectionViewMode,
  type ThreeDSceneHandle,
} from './three/ThreeDScene';

export interface Viewport3DHandle {
  captureRender: (format: 'png' | 'jpg', scale?: number) => Promise<HTMLCanvasElement>;
  getModelRoot: () => THREE.Object3D | null;
}

interface Viewport3DProps {
  config: PackagingConfig;
  geometry: DielineGeometry;
  mappingResult?: PanelMappingResult | null;
  artwork?: ArtworkState | null;
  studio?: StudioEnvironmentConfig;
  expanded?: boolean;
  selectedPanelId?: string | null;
  allowPanelSelection?: boolean;
  onSelectPanel?: (panelId: string | null) => void;
  onToggleExpand?: () => void;
  onChangeFold?: (val: number) => void;
  onChangeMaterial?: (materialId: MaterialId) => void;
  onChangeThickness?: (thicknessMm: number) => void;
  onUpdatePanelAngle?: (panelId: string, angleDeg: number) => void;
  onUpdateStudio?: (patch: Partial<StudioEnvironmentConfig>) => void;
  onRequestRenderDownload?: (format: 'png' | 'jpg', scale: number) => void;
  onRequestGlbDownload?: () => void;
}

const LIGHTING_PRESETS: Record<StudioLightingPreset, { label: string }> = {
  studio_soft: { label: 'Studio Soft' },
  studio_crisp: { label: 'Crisp Daylight' },
  warm_editorial: { label: 'Warm Editorial' },
  overhead_packshot: { label: 'Overhead Packshot' },
};

const CORE_MATERIALS: MaterialId[] = [
  'kraft_250',
  'coated_paper',
  'matte_paper',
  'glossy_paper',
  'e_flute',
];

export const Viewport3D = forwardRef<Viewport3DHandle, Viewport3DProps>(function Viewport3D(
  {
    config,
    geometry,
    mappingResult = null,
    artwork = null,
    studio: studioProp,
    expanded = false,
    selectedPanelId: controlledSelectedPanelId,
    allowPanelSelection,
    onSelectPanel,
    onToggleExpand,
    onChangeFold,
    onChangeMaterial,
    onChangeThickness,
    onUpdatePanelAngle,
    onUpdateStudio,
    onRequestRenderDownload,
    onRequestGlbDownload,
  },
  ref
) {
  const studio = studioProp ?? createDefaultStudioEnvironment();
  const sceneRef = useRef<ThreeDSceneHandle | null>(null);
  const [internalSelectedPanelId, setInternalSelectedPanelId] = useState<string | null>(null);
  const [inspectionView, setInspectionView] = useState<InspectionViewMode>('closed');
  const [isAnimatingFold, setIsAnimatingFold] = useState(false);
  const [showInternalComponents, setShowInternalComponents] = useState(true);

  const isSelectionActive = allowPanelSelection ?? expanded;
  const activeSelectedPanelId =
    controlledSelectedPanelId !== undefined ? controlledSelectedPanelId : internalSelectedPanelId;

  const handleSelectPanel = (pid: string | null) => {
    if (controlledSelectedPanelId === undefined) {
      setInternalSelectedPanelId(pid);
    }
    onSelectPanel?.(pid);
  };

  const blueprint = useMemo(
    () => buildPackagingBlueprint(config, geometry, mappingResult),
    [config, geometry, mappingResult]
  );

  const selectedPanel = useMemo(() => {
    if (!activeSelectedPanelId) return null;
    return blueprint.panelsById[activeSelectedPanelId] ?? null;
  }, [blueprint, activeSelectedPanelId]);

  useImperativeHandle(
    ref,
    () => ({
      captureRender: async (format, scale = 1) => {
        if (!sceneRef.current) {
          throw new Error('Viewport 3D belum siap untuk dirender.');
        }
        return sceneRef.current.captureRender(format, scale);
      },
      getModelRoot: () => sceneRef.current?.getModelRoot() ?? null,
    }),
    []
  );

  const handleResetCamera = () => {
    sceneRef.current?.resetCamera();
  };

  const handleOpen = () => {
    setIsAnimatingFold(false);
    setInspectionView('open');
    sceneRef.current?.openPackaging();
    onChangeFold?.(0);
  };

  const handleClose = () => {
    setIsAnimatingFold(false);
    setInspectionView('closed');
    sceneRef.current?.closePackaging();
    onChangeFold?.(1);
  };

  const handleSelectInspectionView = (view: InspectionViewMode) => {
    setIsAnimatingFold(false);
    setInspectionView(view);
    if (view === 'open') {
      sceneRef.current?.openPackaging();
      onChangeFold?.(0);
    } else if (view === 'interior') {
      onChangeFold?.(0.62);
    } else {
      sceneRef.current?.closePackaging();
      onChangeFold?.(1);
    }
    sceneRef.current?.setInspectionView(view);
  };

  const activeMatSpec = MATERIAL_SPECS[config.materialId];

  return (
    <div className="relative w-full h-full flex overflow-hidden select-none">
      {/* Main 3D Stage powered by React Three Fiber */}
      <div className="relative flex-1 h-full bg-[#E9EDF3] overflow-hidden">
        <ThreeDScene
          ref={sceneRef}
          config={config}
          geometry={geometry}
          mappingResult={mappingResult}
          artwork={artwork}
          studio={studio}
          selectedPanelId={isSelectionActive ? activeSelectedPanelId : null}
          showInternalComponents={showInternalComponents}
          isAnimatingFold={isAnimatingFold}
          onSelectPanel={isSelectionActive ? (pid) => handleSelectPanel(pid) : undefined}
          onAnimationProgress={onChangeFold}
        />

        {/* Top-Left Inspection View & Internal Flap Visibility Controls (Expanded 3D Studio) */}
        {expanded && (
          <div className="absolute top-2.5 left-2.5 z-10 flex flex-wrap items-center gap-1.5 max-w-[calc(100%-96px)]">
            <div className="flex items-center p-0.5 rounded-lg bg-white/95 border border-slate-200 shadow-xs">
              {(
                [
                  { id: 'exterior', label: 'Exterior' },
                  { id: 'interior', label: 'Interior' },
                  { id: 'open', label: 'Open' },
                  { id: 'closed', label: 'Closed' },
                ] as Array<{ id: InspectionViewMode; label: string }>
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  data-inspection-view={v.id}
                  onClick={() => handleSelectInspectionView(v.id)}
                  className={`px-2 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    inspectionView === v.id
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {onChangeFold && (
              <button
                type="button"
                data-toggle-animation="true"
                onClick={() => setIsAnimatingFold((prev) => !prev)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold shadow-xs cursor-pointer transition-colors ${
                  isAnimatingFold
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white/95 border-slate-200 text-slate-700 hover:bg-white'
                }`}
              >
                {isAnimatingFold ? (
                  <Pause className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Play className="w-3 h-3" aria-hidden="true" />
                )}
                <span>{isAnimatingFold ? 'Pause' : 'Animate'}</span>
              </button>
            )}

            <button
              type="button"
              data-toggle-internal="true"
              onClick={() => setShowInternalComponents((prev) => !prev)}
              title="Tampilkan atau sembunyikan flap & roll internal"
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-medium shadow-xs cursor-pointer transition-colors ${
                showInternalComponents
                  ? 'bg-white/95 border-slate-200 text-slate-700 hover:bg-white'
                  : 'bg-slate-800 border-slate-800 text-white'
              }`}
            >
              {showInternalComponents ? (
                <Eye className="w-3 h-3 text-blue-600" aria-hidden="true" />
              ) : (
                <EyeOff className="w-3 h-3" aria-hidden="true" />
              )}
              <span>{showInternalComponents ? 'Internal On' : 'Internal Off'}</span>
            </button>
          </div>
        )}

        {/* Top-Right Compact Controls */}
        <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleResetCamera}
            title="Reset sudut kamera"
            aria-label="Reset sudut kamera"
            className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/95 border border-slate-200 text-slate-700 hover:bg-white hover:text-slate-900 shadow-xs cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          {onToggleExpand && (
            <button
              type="button"
              onClick={onToggleExpand}
              title={expanded ? 'Perkecil tampilan 3D' : 'Perbesar tampilan 3D'}
              aria-label={expanded ? 'Perkecil tampilan 3D' : 'Perbesar tampilan 3D'}
              className="w-7 h-7 flex items-center justify-center rounded-lg bg-white/95 border border-slate-200 text-slate-700 hover:bg-white hover:text-slate-900 shadow-xs cursor-pointer"
            >
              {expanded ? (
                <Minimize2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>
          )}
        </div>

        {/* Bottom Open-Close Dock when in Expanded Full 3D Mode */}
        {expanded && onChangeFold && (
          <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 bg-white border border-slate-200 rounded-xl px-4 py-2.5 shadow-sm">
            <button
              type="button"
              onClick={handleOpen}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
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
              onChange={(e) => {
                setIsAnimatingFold(false);
                onChangeFold(parseFloat(e.target.value));
              }}
              aria-label="Simulasi lipatan Open-Close"
              className="studio-slider w-44"
            />
            <button
              type="button"
              onClick={handleClose}
              className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                config.foldProgress >= 0.98
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              CLOSE
            </button>
            <span className="text-xs font-[family-name:var(--font-mono)] tabular-nums text-slate-900 w-10 text-right">
              {Math.round(config.foldProgress * 100)}%
            </span>
          </div>
        )}
      </div>

      {/* Expanded 3D Mockup Studio Environment, Material & Render Sidebar */}
      {expanded && onUpdateStudio && (
        <aside className="w-[304px] shrink-0 bg-white border-l border-slate-200 h-full p-4 overflow-y-auto flex flex-col gap-5">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-sm font-bold text-slate-900">
              3D Studio & Reconstruction
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {blueprint.flatPanelList.length} panel mesh · {blueprint.foldEdges.length} engsel lipatan aktif.
            </p>
          </div>

          {/* Material & Thickness Controls */}
          {onChangeMaterial && onChangeThickness && (
            <div className="space-y-2.5 pt-2 border-t border-slate-100">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Layers className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
                <span>Material & Thickness</span>
              </div>
              <select
                aria-label="Pilih material kemasan 3D"
                value={config.materialId}
                onChange={(e) => onChangeMaterial(e.target.value as MaterialId)}
                className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 cursor-pointer"
              >
                {CORE_MATERIALS.map((mid) => (
                  <option key={mid} value={mid}>
                    {MATERIAL_SPECS[mid].name}
                  </option>
                ))}
                {!CORE_MATERIALS.includes(config.materialId) && (
                  <option value={config.materialId}>{activeMatSpec.name}</option>
                )}
              </select>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-600">Ketebalan Bahan</span>
                  <span className="font-[family-name:var(--font-mono)] tabular-nums text-slate-900">
                    {config.thicknessMm.toFixed(2).replace(/\.00$/, '.0')} mm
                  </span>
                </div>
                <input
                  type="range"
                  min={activeMatSpec.minThicknessMm}
                  max={activeMatSpec.maxThicknessMm}
                  step={activeMatSpec.stepMm}
                  value={config.thicknessMm}
                  onChange={(e) => onChangeThickness(parseFloat(e.target.value))}
                  aria-label="Ketebalan material kemasan"
                  className="studio-slider w-full"
                />
              </div>
            </div>
          )}

          {/* Selected Panel Hinge Fold Angle */}
          {selectedPanel && !selectedPanel.isAnchor && onUpdatePanelAngle && (
            <div className="space-y-2 pt-2 border-t border-slate-100 bg-slate-50/70 rounded-lg p-2.5 border border-slate-200">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-slate-900 flex items-center gap-1.5 truncate">
                  <Sliders className="w-3.5 h-3.5 text-blue-600 shrink-0" aria-hidden="true" />
                  <span className="truncate">{selectedPanel.name}</span>
                </span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums text-blue-700 font-semibold">
                  {selectedPanel.targetAngleDeg}°
                </span>
              </div>
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={selectedPanel.targetAngleDeg}
                onChange={(e) =>
                  onUpdatePanelAngle(selectedPanel.id, parseInt(e.target.value, 10))
                }
                aria-label={`Sudut lipat ${selectedPanel.name}`}
                className="studio-slider w-full"
              />
            </div>
          )}

          {/* Camera Presets */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Camera className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span>Camera Preset</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'iso_hero', label: 'Hero 3/4' },
                  { id: 'front', label: 'Front View' },
                  { id: 'top', label: 'Top View' },
                  { id: 'side_45', label: 'Side Angle' },
                ] as Array<{ id: CameraPreset; label: string }>
              ).map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onUpdateStudio({ cameraPreset: cam.id })}
                  className={`py-1.5 px-2.5 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                    studio.cameraPreset === cam.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          </div>

          {/* Lighting Preset + Intensity */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              <Sun className="w-3.5 h-3.5 text-blue-600" aria-hidden="true" />
              <span>Studio Lighting</span>
            </div>
            <select
              value={studio.lightingPreset}
              onChange={(e) =>
                onUpdateStudio({ lightingPreset: e.target.value as StudioLightingPreset })
              }
              className="w-full h-9 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 cursor-pointer"
            >
              {(Object.keys(LIGHTING_PRESETS) as StudioLightingPreset[]).map((lid) => (
                <option key={lid} value={lid}>
                  {LIGHTING_PRESETS[lid].label}
                </option>
              ))}
            </select>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600">Intensitas Cahaya</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums text-slate-900">
                  {Math.round(studio.lightIntensity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1.8}
                step={0.05}
                value={studio.lightIntensity}
                onChange={(e) =>
                  onUpdateStudio({ lightIntensity: parseFloat(e.target.value) })
                }
                aria-label="Intensitas cahaya studio"
                className="studio-slider w-full"
              />
            </div>

            <div className="space-y-1">
              <div className="flex justify-between text-xs">
                <span className="text-slate-600">Bayangan Lantai</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums text-slate-900">
                  {Math.round(studio.shadowOpacity * 100)}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={studio.shadowOpacity}
                onChange={(e) =>
                  onUpdateStudio({ shadowOpacity: parseFloat(e.target.value) })
                }
                aria-label="Ketebalan bayangan"
                className="studio-slider w-full"
              />
            </div>
          </div>

          {/* Studio Background */}
          <div className="space-y-2 pt-2 border-t border-slate-100">
            <span className="text-xs font-semibold text-slate-900 block">
              Background Studio
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'light_gray', label: 'Studio Gray', swatch: '#E9EDF3' },
                  { id: 'pure_white', label: 'Pure White', swatch: '#FFFFFF' },
                  { id: 'warm_ivory', label: 'Warm Ivory', swatch: '#F4F0E8' },
                  { id: 'slate_dark', label: 'Dark Slate', swatch: '#1E293B' },
                ] as Array<{ id: StudioBackgroundPreset; label: string; swatch: string }>
              ).map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => onUpdateStudio({ backgroundPreset: bg.id })}
                  className={`flex items-center gap-2 py-1.5 px-2.5 rounded-lg border text-xs font-medium cursor-pointer transition-colors ${
                    studio.backgroundPreset === bg.id
                      ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-slate-300 shrink-0"
                    style={{ backgroundColor: bg.swatch }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{bg.label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Render & 3D Export Actions */}
          {(onRequestRenderDownload || onRequestGlbDownload) && (
            <div className="space-y-2 pt-3 border-t border-slate-100">
              <span className="text-xs font-semibold text-slate-900 block">
                Render & Ekspor 3D
              </span>
              <div className="grid grid-cols-2 gap-2">
                {onRequestRenderDownload && (
                  <>
                    <button
                      type="button"
                      onClick={() => onRequestRenderDownload('png', 1)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>PNG (1×)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestRenderDownload('png', 2)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-blue-600 bg-blue-50/70 hover:bg-blue-50 text-blue-700 text-xs font-semibold cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>PNG (2× HD)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRequestRenderDownload('jpg', 2)}
                      className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>JPG (2×)</span>
                    </button>
                  </>
                )}
                {onRequestGlbDownload && (
                  <button
                    type="button"
                    onClick={onRequestGlbDownload}
                    className="inline-flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-medium cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Model .GLB</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </aside>
      )}
    </div>
  );
});
