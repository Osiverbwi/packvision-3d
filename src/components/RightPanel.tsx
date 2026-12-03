import {
  Box,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Minus,
  Plus,
  X,
} from 'lucide-react';
import type { RefObject } from 'react';
import {
  MATERIAL_SPECS,
  TEMPLATE_PRESETS,
  mmToUnit,
  unitToMm,
} from '../lib/dielineEngine';
import {
  DEFAULT_LINE_STYLES,
  type ArtworkState,
  type DielineGeometry,
  type LineLayerKey,
  type LineStyleConfig,
  type LineStyleSetting,
  type MaterialId,
  type PackagingConfig,
  type PanelMappingResult,
  type SizeMode,
  type StructureVerificationStatus,
  type StudioEnvironmentConfig,
  type UnitSystem,
} from '../types/packaging';
import { Viewport3D, type Viewport3DHandle } from './Viewport3D';

interface RightPanelProps {
  config: PackagingConfig;
  lineStyles?: LineStyleConfig;
  geometry: DielineGeometry;
  mappingResult?: PanelMappingResult | null;
  artwork?: ArtworkState | null;
  studio?: StudioEnvironmentConfig;
  viewportRef?: RefObject<Viewport3DHandle | null>;
  importedFileName?: string | null;
  verificationStatus?: StructureVerificationStatus;
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
  onChangeUnit: (unit: UnitSystem) => void;
  onChangeDimension: (axis: 'length' | 'width' | 'height', mmValue: number) => void;
  onChangeMaterial: (materialId: MaterialId) => void;
  onChangeThickness: (thicknessMm: number) => void;
  onChangeSizeMode: (mode: SizeMode) => void;
  onUpdateLineStyle: (layer: LineLayerKey, patch: Partial<LineStyleSetting>) => void;
  onResetLineStyles: () => void;
  onChangeFold: (value: number) => void;
  onExpand3D: () => void;
  onExportSvg: () => void;
  onExportPdf: () => void;
  onExportDxf: () => void;
  onExportRender: (format: 'png' | 'jpg', scale?: number) => void;
  onExportGlb: () => void;
}

export function RightPanel({
  config,
  lineStyles = DEFAULT_LINE_STYLES,
  geometry,
  mappingResult = null,
  artwork = null,
  studio,
  viewportRef,
  importedFileName,
  verificationStatus = 'parametric_auto',
  mobileOpen = false,
  onCloseMobile,
  onChangeUnit,
  onChangeDimension,
  onChangeMaterial,
  onChangeThickness,
  onChangeSizeMode,
  onUpdateLineStyle,
  onResetLineStyles,
  onChangeFold,
  onExpand3D,
  onExportSvg,
  onExportPdf,
  onExportDxf,
  onExportRender,
  onExportGlb,
}: RightPanelProps) {
  const material = MATERIAL_SPECS[config.materialId];
  const preset = TEMPLATE_PRESETS[config.templateId];

  const handleDimInput = (axis: 'length' | 'width' | 'height', raw: string) => {
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed)) return;
    const mm = unitToMm(parsed, config.unit);
    const clamped = Math.max(20, Math.min(1200, mm));
    onChangeDimension(axis, clamped);
  };

  const stepThickness = (delta: number) => {
    const next = Number(
      Math.max(
        material.minThicknessMm,
        Math.min(material.maxThicknessMm, config.thicknessMm + delta)
      ).toFixed(2)
    );
    onChangeThickness(next);
  };

  const panelBody = (
    <aside
      aria-label="Panel properti dimensi, material, dan pengaturan"
      className="w-[310px] shrink-0 bg-white border-l border-slate-200 h-full overflow-y-auto p-4 flex flex-col gap-5 select-none"
    >
      {/* Mobile Header */}
      <div className="xl:hidden flex items-center justify-between pb-2 border-b border-slate-100">
        <span className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-900">
          Properties
        </span>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Tutup panel properti"
            className="w-7 h-7 flex items-center justify-center rounded-md text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Mini 3D Preview Card */}
      <div className="rounded-xl border border-slate-200 overflow-hidden bg-[#E9EDF3]">
        <div className="h-[172px] relative">
          <Viewport3D
            ref={viewportRef}
            config={config}
            geometry={geometry}
            mappingResult={mappingResult}
            artwork={artwork}
            studio={studio}
            expanded={false}
            onToggleExpand={onExpand3D}
          />
        </div>

        {/* Open — Close Fold Slider */}
        <div className="bg-white border-t border-slate-200 px-3 py-2 flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeFold(0)}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              config.foldProgress <= 0.02
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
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
            aria-label="Open atau Close lipatan kemasan 3D"
            className="studio-slider flex-1"
          />
          <button
            type="button"
            onClick={() => onChangeFold(1)}
            className={`px-2 py-0.5 rounded text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              config.foldProgress >= 0.98
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            CLOSE
          </button>
        </div>
      </div>

      {/* Dimensions Section */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="font-[family-name:var(--font-display)] text-xs font-semibold text-slate-900 uppercase tracking-wider">
            Dimensions
          </h3>
          <div
            className="inline-flex items-center p-0.5 bg-slate-100 rounded-md"
            role="group"
            aria-label="Unit ukuran"
          >
            {(['mm', 'cm', 'in'] as UnitSystem[]).map((u) => (
              <button
                key={u}
                type="button"
                onClick={() => onChangeUnit(u)}
                className={`px-2 py-0.5 text-[11px] font-medium rounded transition-colors cursor-pointer ${
                  config.unit === u
                    ? 'bg-white text-blue-600 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {u}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {(
            [
              { key: 'length', label: 'Length' },
              { key: 'width', label: 'Width' },
              { key: 'height', label: 'Height' },
            ] as const
          ).map(({ key, label }) => (
            <label key={key} className="flex flex-col gap-1">
              <span className="text-[11px] text-slate-500">{label}</span>
              <div className="flex items-center h-8 px-2 rounded-lg border border-slate-200 bg-white focus-within:border-blue-600 focus-within:ring-1 focus-within:ring-blue-600">
                <input
                  type="number"
                  step={config.unit === 'mm' ? '1' : '0.1'}
                  value={mmToUnit(config.dimensionsMm[key], config.unit)}
                  onChange={(e) => handleDimInput(key, e.target.value)}
                  className="w-full text-xs font-[family-name:var(--font-mono)] tabular-nums text-slate-900 bg-transparent focus:outline-none min-w-0"
                />
              </div>
            </label>
          ))}
        </div>

        <label className="flex flex-col gap-1">
          <span className="text-[11px] text-slate-500">Size mode</span>
          <select
            value={config.sizeMode}
            onChange={(e) => onChangeSizeMode(e.target.value as SizeMode)}
            className="w-full h-8 px-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            <option value="manufacture">Manufacture dimensions</option>
            <option value="inner">Inner dimensions</option>
          </select>
        </label>
      </div>

      {/* Material & Thickness */}
      <div className="flex flex-col gap-2.5 pt-3 border-t border-slate-100">
        <h3 className="font-[family-name:var(--font-display)] text-xs font-semibold text-slate-900 uppercase tracking-wider">
          Material & Thickness
        </h3>

        <div className="relative flex items-center">
          <span
            aria-hidden="true"
            className="w-3 h-3 rounded-full border border-slate-300 absolute left-2.5 pointer-events-none"
            style={{ backgroundColor: material.baseColor }}
          />
          <select
            aria-label="Material kemasan"
            value={config.materialId}
            onChange={(e) => onChangeMaterial(e.target.value as MaterialId)}
            className="w-full h-8 pl-7 pr-2.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600 cursor-pointer"
          >
            {(Object.keys(MATERIAL_SPECS) as MaterialId[]).map((mid) => (
              <option key={mid} value={mid}>
                {MATERIAL_SPECS[mid].name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between h-8 px-1.5 rounded-lg border border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => stepThickness(-material.stepMm)}
            aria-label="Kurangi ketebalan"
            className="w-6 h-6 flex items-center justify-center rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <Minus className="w-3 h-3" aria-hidden="true" />
          </button>
          <span className="text-xs font-[family-name:var(--font-mono)] tabular-nums font-medium text-slate-900">
            {config.thicknessMm.toFixed(2).replace(/\.00$/, '.0')} mm
          </span>
          <button
            type="button"
            onClick={() => stepThickness(material.stepMm)}
            aria-label="Tambah ketebalan"
            className="w-6 h-6 flex items-center justify-center rounded text-slate-600 hover:bg-slate-100 cursor-pointer"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Line Styles Settings */}
      <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <h3 className="font-[family-name:var(--font-display)] text-xs font-semibold text-slate-900 uppercase tracking-wider">
            Line styles
          </h3>
          <button
            type="button"
            onClick={onResetLineStyles}
            className="text-[11px] font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
          >
            Reset
          </button>
        </div>
        <div className="flex flex-col gap-1.5">
          {(
            [
              { key: 'bleed', label: 'Bleed' },
              { key: 'cut', label: 'Cut' },
              { key: 'crease', label: 'Crease' },
              { key: 'glueFlap', label: 'Glue flap' },
            ] as Array<{ key: LineLayerKey; label: string }>
          ).map(({ key, label }) => {
            const style = lineStyles[key];
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg border border-slate-200 bg-slate-50/50"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <input
                    type="color"
                    value={style.color}
                    aria-label={`Warna garis ${label}`}
                    onChange={(e) => onUpdateLineStyle(key, { color: e.target.value })}
                    className="w-4 h-4 rounded border border-slate-300 bg-transparent cursor-pointer shrink-0 p-0"
                  />
                  <span className="text-[11px] font-medium text-slate-700 truncate">{label}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateLineStyle(key, {
                        dashPattern: style.dashPattern === 'dashed' ? 'solid' : 'dashed',
                      })
                    }
                    className="px-1.5 py-0.5 text-[10px] font-medium rounded border border-slate-200 bg-white text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {style.dashPattern === 'dashed' ? 'Dashed' : 'Solid'}
                  </button>
                  <input
                    type="number"
                    min={0.1}
                    max={2.5}
                    step={0.05}
                    value={style.strokeWidthMm}
                    aria-label={`Ketebalan garis ${label}`}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (!Number.isNaN(val)) {
                        onUpdateLineStyle(key, {
                          strokeWidthMm: Math.max(0.1, Math.min(2.5, val)),
                        });
                      }
                    }}
                    className="w-11 h-5 px-1 text-[10px] font-[family-name:var(--font-mono)] tabular-nums text-center border border-slate-200 rounded bg-white"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Export Formats */}
      <div className="flex flex-col gap-2 pt-3 border-t border-slate-100">
        <div className="flex items-baseline justify-between">
          <h3 className="font-[family-name:var(--font-display)] text-xs font-semibold text-slate-900 uppercase tracking-wider">
            Quick Export
          </h3>
          <span className="text-[11px] text-slate-500">Siap produksi</span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={onExportSvg}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-blue-600 bg-blue-50/60 text-[11px] font-semibold text-blue-700 hover:bg-blue-50 transition-colors cursor-pointer"
          >
            <FileCode2 className="w-3.5 h-3.5 shrink-0 text-blue-600" aria-hidden="true" />
            <span className="truncate">SVG</span>
          </button>

          <button
            type="button"
            onClick={onExportPdf}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5 shrink-0 text-red-600" aria-hidden="true" />
            <span className="truncate">PDF</span>
          </button>

          <button
            type="button"
            onClick={onExportDxf}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span className="truncate">DXF CAD</span>
          </button>

          <button
            type="button"
            onClick={() => onExportRender('png', 2)}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <FileImage className="w-3.5 h-3.5 shrink-0 text-emerald-600" aria-hidden="true" />
            <span className="truncate">PNG HD</span>
          </button>

          <button
            type="button"
            onClick={() => onExportRender('jpg', 2)}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <FileImage className="w-3.5 h-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            <span className="truncate">JPG</span>
          </button>

          <button
            type="button"
            onClick={onExportGlb}
            className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 transition-colors cursor-pointer"
          >
            <Box className="w-3.5 h-3.5 shrink-0 text-blue-600" aria-hidden="true" />
            <span className="truncate">GLB 3D</span>
          </button>
        </div>
      </div>

      {/* Compact Spec Summary */}
      <div className="pt-3 border-t border-slate-100 text-[11px] text-slate-500 flex items-center justify-between gap-2">
        <span className="truncate">
          {config.sourceMode === 'imported' && importedFileName
            ? importedFileName
            : `${preset.name} (${preset.code})`}
        </span>
        <span className="font-[family-name:var(--font-mono)] tabular-nums shrink-0">
          {verificationStatus === 'parametric_auto'
            ? `${mappingResult?.nodes.length ?? geometry.panels.length} panels`
            : verificationStatus === 'verified'
              ? 'Verified'
              : 'Draft'}
        </span>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden xl:flex h-full shrink-0">{panelBody}</div>
      {mobileOpen && (
        <div className="xl:hidden fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full shadow-xl">{panelBody}</div>
        </div>
      )}
    </>
  );
}
