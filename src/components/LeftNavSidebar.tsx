import {
  AlertTriangle,
  Anchor,
  Box,
  Download,
  Info,
  Layers,
  LayoutGrid,
  Maximize2,
  MousePointer,
  Palette,
  Plus,
  RotateCcw,
  Scissors,
  Trash2,
  Upload,
  Hand,
  ZoomIn,
  ZoomOut,
  X,
} from 'lucide-react';
import { useRef } from 'react';
import {
  createSampleDxfFile,
  createSampleIllustratorSvgFile,
} from '../engines/fileImportEngine';
import { createSamplePhotoDielineFile } from '../engines/imageToDielineEngine';
import { MATERIAL_SPECS, TEMPLATE_PRESETS } from '../lib/dielineEngine';
import type {
  DielineGeometry,
  FileImportFailure,
  HingeEdge,
  PackagingConfig,
  PanelMappingConfig,
  PanelMappingResult,
  PanelSemanticRole,
  RawImportedDocument,
  RecognizedDielineResult,
  SidebarTab,
  TemplateId,
  WorkspaceSection,
} from '../types/packaging';

export type NavDestination = 'dashboard' | WorkspaceSection;

interface LeftNavSidebarProps {
  activeNav: NavDestination;
  activeToolTab: SidebarTab;
  canvasTool: 'select' | 'pan';
  config: PackagingConfig;
  geometry: DielineGeometry;
  importedDoc: RawImportedDocument | null;
  importError: FileImportFailure | null;
  isImporting: boolean;
  recognizedResult: RecognizedDielineResult | null;
  mappingResult: PanelMappingResult;
  mappingConfig: PanelMappingConfig;
  selectedPanelId: string | null;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onNavigate: (dest: NavDestination) => void;
  onChangeToolTab: (tab: SidebarTab) => void;
  onChangeCanvasTool: (tool: 'select' | 'pan') => void;
  onCanvasZoomAction: (action: 'in' | 'out' | 'fit') => void;
  onSelectTemplate: (templateId: TemplateId) => void;
  onUploadFile: (file: File) => void;
  onOpenImportRules: () => void;
  onOpenPhotoCalibration?: () => void;
  onApplyImportedDieline: () => void;
  onResetImport: () => void;
  onSelectPanel: (panelId: string | null) => void;
  onUpdateMappingConfig: (updater: (prev: PanelMappingConfig) => PanelMappingConfig) => void;
  onResetMapping: () => void;
}

const MAIN_NAV_ITEMS: Array<{
  id: NavDestination;
  label: string;
  icon: typeof LayoutGrid;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutGrid },
  { id: 'dielines', label: 'Dieline Generator', icon: Scissors },
  { id: 'artwork', label: 'Artwork Studio', icon: Palette },
  { id: 'studio', label: '3D Mockup Studio', icon: Box },
  { id: 'export', label: 'Export', icon: Download },
];

const TOOL_TABS: Array<{ id: Extract<SidebarTab, 'dielines' | 'import' | 'mapping' | 'info'>; label: string; icon: typeof Box }> = [
  { id: 'dielines', label: 'Templates', icon: Box },
  { id: 'import', label: 'Import', icon: Upload },
  { id: 'mapping', label: 'Panels', icon: Layers },
  { id: 'info', label: 'Spec', icon: Info },
];

const PANEL_ROLE_LABELS: Record<PanelSemanticRole, string> = {
  bottom: 'Bottom (Alas)',
  front: 'Front (Depan)',
  back: 'Back (Belakang)',
  left: 'Left Side (Kiri)',
  right: 'Right Side (Kanan)',
  top: 'Top Lid (Tutup)',
  flap: 'Flap / Tuck',
  gusset: 'Gusset (Lipatan Samping)',
  glue_flap: 'Glue Flap (Perekat)',
};

const HINGE_EDGE_LABELS: Record<HingeEdge, string> = {
  top: 'Sisi Atas (Top)',
  bottom: 'Sisi Bawah (Bottom)',
  left: 'Sisi Kiri (Left)',
  right: 'Sisi Kanan (Right)',
};

export function LeftNavSidebar({
  activeNav,
  activeToolTab,
  canvasTool,
  config,
  geometry,
  importedDoc,
  importError,
  isImporting,
  recognizedResult,
  mappingResult,
  mappingConfig,
  selectedPanelId,
  mobileOpen = false,
  onCloseMobile,
  onNavigate,
  onChangeToolTab,
  onChangeCanvasTool,
  onCanvasZoomAction,
  onSelectTemplate,
  onUploadFile,
  onOpenImportRules,
  onOpenPhotoCalibration,
  onApplyImportedDieline,
  onResetImport,
  onSelectPanel,
  onUpdateMappingConfig,
  onResetMapping,
}: LeftNavSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const material = MATERIAL_SPECS[config.materialId];
  const preset = TEMPLATE_PRESETS[config.templateId];

  const effectiveToolTab: Extract<SidebarTab, 'dielines' | 'import' | 'mapping' | 'info'> =
    activeToolTab === 'basic' ? 'dielines' : activeToolTab;

  const selectedNode =
    mappingResult.nodes.find((n) => n.id === selectedPanelId) ??
    mappingResult.nodes[0] ??
    null;

  const hasMappingCustomizations =
    mappingConfig.anchorPanelId !== null ||
    Object.keys(mappingConfig.overrides).length > 0 ||
    Object.keys(mappingConfig.boundaryOverrides ?? {}).length > 0 ||
    (mappingConfig.addedPanels?.length ?? 0) > 0 ||
    (mappingConfig.removedPanelIds?.length ?? 0) > 0;

  const showDesignTools = activeNav === 'dielines' || activeNav === 'studio';

  const content = (
    <aside
      aria-label="Navigasi utama dan alat desain"
      className="w-[248px] shrink-0 bg-white border-r border-slate-200 h-full flex flex-col select-none overflow-hidden"
    >
      {/* Mobile Header */}
      <div className="lg:hidden h-12 px-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
        <span className="font-[family-name:var(--font-display)] text-sm font-bold text-slate-900">
          PackVision 3D
        </span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup navigasi"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Section 1: Main Left Navigation */}
      <nav className="p-3 border-b border-slate-200 flex flex-col gap-1 shrink-0" aria-label="Menu utama">
        <div className="px-2 pb-1 text-[11px] font-semibold text-slate-400 tracking-wide">
          Workspace
        </div>
        {MAIN_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onNavigate(item.id);
                onCloseMobile?.();
              }}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                isActive
                  ? 'bg-blue-50 text-blue-600 font-semibold'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${isActive ? 'text-blue-600' : 'text-slate-500'}`}
                aria-hidden="true"
              />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Section 2: Design Tools (shown in Dieline Generator / 3D Studio) */}
      {showDesignTools ? (
        <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
          {/* Canvas Pointer & Zoom Controls */}
          {activeNav === 'dielines' && (
            <div className="px-3 py-2.5 border-b border-slate-200 flex flex-col gap-2 shrink-0 bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-slate-500">Design Tools</span>
                <span className="text-[11px] text-slate-400">Kanvas 2D</span>
              </div>
              <div className="grid grid-cols-5 gap-1">
                <button
                  type="button"
                  onClick={() => onChangeCanvasTool('select')}
                  title="Select Tool"
                  aria-label="Alat Select"
                  className={`h-8 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                    canvasTool === 'select'
                      ? 'border-blue-600 bg-blue-50 text-blue-600'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <MousePointer className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onChangeCanvasTool('pan')}
                  title="Pan Canvas"
                  aria-label="Alat Pan"
                  className={`h-8 rounded-md flex items-center justify-center border transition-colors cursor-pointer ${
                    canvasTool === 'pan'
                      ? 'border-blue-600 bg-blue-50 text-blue-600'
                      : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  <Hand className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onCanvasZoomAction('in')}
                  title="Zoom In"
                  aria-label="Perbesar kanvas"
                  className="h-8 rounded-md flex items-center justify-center border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onCanvasZoomAction('out')}
                  title="Zoom Out"
                  aria-label="Perkecil kanvas"
                  className="h-8 rounded-md flex items-center justify-center border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <ZoomOut className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onCanvasZoomAction('fit')}
                  title="Fit to Canvas"
                  aria-label="Sesuaikan kanvas"
                  className="h-8 rounded-md flex items-center justify-center border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* Tool Drawer Tabs */}
          <div className="px-3 pt-2.5 pb-2 border-b border-slate-100 shrink-0">
            <div className="grid grid-cols-4 gap-1 p-1 bg-slate-100 rounded-lg">
              {TOOL_TABS.map((t) => {
                const Icon = t.icon;
                const active = effectiveToolTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onChangeToolTab(t.id)}
                    className={`py-1.5 rounded-md flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-white text-blue-600 shadow-2xs font-semibold'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scrollable Tool Panel Content */}
          <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
            {effectiveToolTab === 'dielines' && (
              <div className="flex flex-col gap-2">
                <div className="text-xs font-semibold text-slate-900">Template Struktur</div>
                {(Object.keys(TEMPLATE_PRESETS) as TemplateId[]).map((tid) => {
                  const item = TEMPLATE_PRESETS[tid];
                  const isSelected =
                    config.sourceMode === 'parametric' && config.templateId === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => onSelectTemplate(tid)}
                      className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        isSelected
                          ? 'border-blue-600 bg-blue-50/50'
                          : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">{item.name}</span>
                        <span className="font-[family-name:var(--font-mono)] text-[10px] text-slate-500 tabular-nums">
                          {item.code}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-snug">
                        {item.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            )}

            {effectiveToolTab === 'import' && (
              <div className="flex flex-col gap-3">
                <div>
                  <div className="text-xs font-semibold text-slate-900">Import Dieline & Foto</div>
                  <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                    SVG (utama), PDF, AI (PDF-compatible), DXF, PNG/JPG.
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".svg,.pdf,.ai,.dxf,.png,.jpg,.jpeg"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onUploadFile(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />

                <button
                  type="button"
                  disabled={isImporting}
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{isImporting ? 'Memproses...' : 'Pilih File Dieline'}</span>
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => onUploadFile(createSampleIllustratorSvgFile())}
                    className="py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                  >
                    Contoh SVG
                  </button>
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => onUploadFile(createSampleDxfFile())}
                    className="py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                  >
                    Contoh DXF
                  </button>
                </div>
                <button
                  type="button"
                  disabled={isImporting}
                  onClick={async () => {
                    const f = await createSamplePhotoDielineFile();
                    onUploadFile(f);
                  }}
                  className="w-full py-1.5 px-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                >
                  Contoh Foto (Kalibrasi Skala)
                </button>

                {importError && (
                  <div className="rounded-lg border border-red-200 bg-red-50/60 p-2.5 space-y-1 text-[11px]">
                    <div className="font-semibold text-red-900">{importError.title}</div>
                    <p className="text-red-800 leading-snug">{importError.message}</p>
                    <button
                      type="button"
                      onClick={onOpenImportRules}
                      className="font-semibold text-red-700 underline cursor-pointer"
                    >
                      Lihat detail & panduan
                    </button>
                  </div>
                )}

                {importedDoc && recognizedResult && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 text-[11px]">
                    <div className="font-semibold text-slate-900 truncate">
                      {importedDoc.fileName}
                    </div>
                    <div className="grid grid-cols-2 gap-1 text-slate-600">
                      <span>Cut: {recognizedResult.stats.cutCount}</span>
                      <span>Crease: {recognizedResult.stats.creaseCount}</span>
                      <span>Bleed: {recognizedResult.stats.bleedCount}</span>
                      <span>Panel: {recognizedResult.stats.panelBoundaryCount}</span>
                    </div>
                    {config.sourceMode !== 'imported' && (
                      <button
                        type="button"
                        onClick={onApplyImportedDieline}
                        className="w-full py-1.5 px-2 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-semibold cursor-pointer"
                      >
                        Aktifkan di Kanvas
                      </button>
                    )}
                    {importedDoc.originalPhotoDataUrl && onOpenPhotoCalibration && (
                      <button
                        type="button"
                        onClick={onOpenPhotoCalibration}
                        className="w-full py-1.5 px-2 rounded-md border border-blue-200 bg-blue-50 text-blue-700 font-semibold cursor-pointer"
                      >
                        Kalibrasi Perspektif & Skala
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenImportRules}
                      className="w-full py-1.5 px-2 rounded-md border border-slate-200 bg-white text-slate-700 font-medium cursor-pointer"
                    >
                      Aturan Layer & Garis
                    </button>
                    <button
                      type="button"
                      onClick={onResetImport}
                      className="w-full py-1 text-slate-500 hover:text-slate-800 cursor-pointer"
                    >
                      Reset ke Parametrik
                    </button>
                  </div>
                )}
              </div>
            )}

            {effectiveToolTab === 'mapping' && (
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-semibold text-slate-900">Pemetaan Panel</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        const newId = `panel-manual-${Date.now()}`;
                        const nextIdx = mappingResult.nodes.length + 1;
                        onUpdateMappingConfig((prev) => ({
                          ...prev,
                          addedPanels: [
                            ...(prev.addedPanels ?? []),
                            {
                              id: newId,
                              name: `Panel Manual ${nextIdx}`,
                              role: 'front',
                              x: 24,
                              y: 24,
                              width: 80,
                              height: 60,
                            },
                          ],
                        }));
                        onSelectPanel(newId);
                      }}
                      className="text-[11px] px-1.5 py-0.5 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" aria-hidden="true" />
                      <span>Tambah</span>
                    </button>
                    {hasMappingCustomizations && (
                      <button
                        type="button"
                        onClick={onResetMapping}
                        title="Reset pemetaan panel"
                        className="text-[11px] text-blue-600 hover:text-blue-700 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        <span>Reset</span>
                      </button>
                    )}
                  </div>
                </div>

                {mappingResult.unconnectedPanelIds.length > 0 && (
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-2 text-[11px] text-amber-900 flex items-start gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>{mappingResult.unconnectedPanelIds.length} panel belum terhubung.</span>
                  </div>
                )}

                <div className="flex flex-col gap-1 max-h-36 overflow-y-auto">
                  {mappingResult.nodes.map((node) => {
                    const isSelected = selectedNode?.id === node.id;
                    return (
                      <button
                        key={node.id}
                        type="button"
                        onClick={() => onSelectPanel(node.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-blue-600 bg-blue-50/70'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-semibold text-slate-900 truncate">{node.name}</span>
                          <span className="text-[10px] font-[family-name:var(--font-mono)] text-slate-500">
                            {node.isAnchor ? 'Anchor' : `${node.foldAngleDeg}°`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {selectedNode && (
                  <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 flex flex-col gap-2 text-[11px]">
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-semibold text-slate-900 truncate">{selectedNode.name}</span>
                      {mappingResult.nodes.length > 1 && (
                        <button
                          type="button"
                          title="Hapus panel ini"
                          aria-label={`Hapus ${selectedNode.name}`}
                          onClick={() => {
                            const targetId = selectedNode.id;
                            onUpdateMappingConfig((prev) => {
                              const isAdded = (prev.addedPanels ?? []).some((p) => p.id === targetId);
                              if (isAdded) {
                                return {
                                  ...prev,
                                  addedPanels: (prev.addedPanels ?? []).filter((p) => p.id !== targetId),
                                  anchorPanelId:
                                    prev.anchorPanelId === targetId ? null : prev.anchorPanelId,
                                };
                              }
                              return {
                                ...prev,
                                removedPanelIds: [...(prev.removedPanelIds ?? []), targetId],
                                anchorPanelId:
                                  prev.anchorPanelId === targetId ? null : prev.anchorPanelId,
                              };
                            });
                            onSelectPanel(null);
                          }}
                          className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    <select
                      aria-label="Peran panel"
                      value={selectedNode.role}
                      onChange={(e) => {
                        const role = e.target.value as PanelSemanticRole;
                        onUpdateMappingConfig((prev) => ({
                          ...prev,
                          overrides: {
                            ...prev.overrides,
                            [selectedNode.id]: { ...prev.overrides[selectedNode.id], role },
                          },
                        }));
                      }}
                      className="h-7 px-2 bg-white border border-slate-200 rounded-md"
                    >
                      {(Object.keys(PANEL_ROLE_LABELS) as PanelSemanticRole[]).map((role) => (
                        <option key={role} value={role}>
                          {PANEL_ROLE_LABELS[role]}
                        </option>
                      ))}
                    </select>

                    {/* Manual Panel Boundary Correction (X, Y, W, H in mm) */}
                    <div className="pt-1 border-t border-slate-200/80 space-y-1.5">
                      <div className="text-[10px] font-semibold text-slate-600">
                        Koreksi Batas Panel (mm)
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { key: 'x', label: 'X', val: selectedNode.x, min: 0 },
                            { key: 'y', label: 'Y', val: selectedNode.y, min: 0 },
                            { key: 'width', label: 'W', val: selectedNode.width, min: 5 },
                            { key: 'height', label: 'H', val: selectedNode.height, min: 5 },
                          ] as const
                        ).map((field) => (
                          <label
                            key={field.key}
                            className="flex items-center justify-between gap-1 bg-white border border-slate-200 rounded-md px-1.5 h-7"
                          >
                            <span className="text-[10px] text-slate-400 font-semibold">
                              {field.label}
                            </span>
                            <input
                              type="number"
                              min={field.min}
                              step={1}
                              aria-label={`Batas panel ${field.label}`}
                              value={Math.round(field.val * 10) / 10}
                              onChange={(e) => {
                                const parsed = parseFloat(e.target.value);
                                if (Number.isNaN(parsed)) return;
                                const clamped = Math.max(field.min, parsed);
                                onUpdateMappingConfig((prev) => ({
                                  ...prev,
                                  boundaryOverrides: {
                                    ...(prev.boundaryOverrides ?? {}),
                                    [selectedNode.id]: {
                                      ...(prev.boundaryOverrides?.[selectedNode.id] ?? {}),
                                      [field.key]: clamped,
                                    },
                                  },
                                }));
                              }}
                              className="w-14 text-right font-[family-name:var(--font-mono)] tabular-nums text-[11px] text-slate-900 focus:outline-none"
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={selectedNode.isAnchor}
                      onClick={() =>
                        onUpdateMappingConfig((prev) => ({
                          ...prev,
                          anchorPanelId: selectedNode.id,
                        }))
                      }
                      className="py-1.5 px-2 rounded-md border border-slate-200 bg-white text-slate-700 font-medium inline-flex items-center justify-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Anchor className="w-3 h-3 text-blue-600" />
                      <span>{selectedNode.isAnchor ? 'Panel Jangkar' : 'Jadikan Jangkar'}</span>
                    </button>

                    {!selectedNode.isAnchor && (
                      <>
                        <select
                          aria-label="Engsel lipatan"
                          value={selectedNode.hingeEdge || 'top'}
                          onChange={(e) => {
                            const hingeEdge = e.target.value as HingeEdge;
                            onUpdateMappingConfig((prev) => ({
                              ...prev,
                              overrides: {
                                ...prev.overrides,
                                [selectedNode.id]: {
                                  ...prev.overrides[selectedNode.id],
                                  hingeEdge,
                                },
                              },
                            }));
                          }}
                          className="h-7 px-2 bg-white border border-slate-200 rounded-md"
                        >
                          {(Object.keys(HINGE_EDGE_LABELS) as HingeEdge[]).map((edge) => (
                            <option key={edge} value={edge}>
                              {HINGE_EDGE_LABELS[edge]}
                            </option>
                          ))}
                        </select>
                        <div className="flex items-center justify-between text-slate-600">
                          <span>Sudut Lipat</span>
                          <span className="font-[family-name:var(--font-mono)] font-semibold">
                            {selectedNode.foldAngleDeg}°
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          value={selectedNode.foldAngleDeg}
                          onChange={(e) => {
                            const foldAngleDeg = parseInt(e.target.value, 10);
                            onUpdateMappingConfig((prev) => ({
                              ...prev,
                              overrides: {
                                ...prev.overrides,
                                [selectedNode.id]: {
                                  ...prev.overrides[selectedNode.id],
                                  foldAngleDeg,
                                },
                              },
                            }));
                          }}
                          className="studio-slider w-full"
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {effectiveToolTab === 'info' && (
              <dl className="divide-y divide-slate-100 text-xs">
                <div className="py-2 flex justify-between gap-2">
                  <dt className="text-slate-500">Struktur</dt>
                  <dd className="font-medium text-slate-900 text-right truncate max-w-[125px]">
                    {config.sourceMode === 'imported' && importedDoc
                      ? importedDoc.fileName
                      : preset.name}
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <dt className="text-slate-500">Lembar (W × H)</dt>
                  <dd className="font-[family-name:var(--font-mono)] text-slate-900 tabular-nums">
                    {geometry.sheetWidthMm.toFixed(0)} × {geometry.sheetHeightMm.toFixed(0)} mm
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <dt className="text-slate-500">Luas Lembar</dt>
                  <dd className="font-[family-name:var(--font-mono)] text-slate-900 tabular-nums">
                    {geometry.sheetAreaCm2} cm²
                  </dd>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <dt className="text-slate-500">Material</dt>
                  <dd className="font-medium text-slate-900 text-right">{material.name}</dd>
                </div>
                <div className="py-2 flex justify-between gap-2">
                  <dt className="text-slate-500">Panel</dt>
                  <dd className="font-[family-name:var(--font-mono)] text-slate-900 tabular-nums">
                    {geometry.panels.length} panel
                  </dd>
                </div>
              </dl>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 p-3 flex flex-col justify-between text-xs text-slate-500">
          <div className="space-y-1.5">
            <div className="font-semibold text-slate-700">Proyek Aktif</div>
            <div className="text-slate-900 font-medium truncate">
              {config.sourceMode === 'imported' && importedDoc
                ? importedDoc.fileName
                : preset.name}
            </div>
            <div className="font-[family-name:var(--font-mono)] tabular-nums text-[11px]">
              {Math.round(config.dimensionsMm.length)} × {Math.round(config.dimensionsMm.width)} ×{' '}
              {Math.round(config.dimensionsMm.height)} mm
            </div>
          </div>
          <div className="text-[11px] text-slate-400">
            PackVision 3D · Industrial CAD & Mockup
          </div>
        </div>
      )}
    </aside>
  );

  return (
    <>
      <div className="hidden lg:flex h-full shrink-0">{content}</div>
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-xl">{content}</div>
        </div>
      )}
    </>
  );
}
