import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileCode2,
  FileWarning,
  Layers,
  Palette,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import {
  createSampleDxfFile,
  createSampleIllustratorSvgFile,
} from '../engines/fileImportEngine';
import { createSamplePhotoDielineFile } from '../engines/imageToDielineEngine';
import type {
  DielineRole,
  FileImportFailure,
  PackagingConfig,
  RawImportedDocument,
  RecognitionRuleConfig,
  RecognizedDielineResult,
} from '../types/packaging';
import { DielineCanvas2D } from './DielineCanvas2D';

interface DielineImportWorkspaceProps {
  config: PackagingConfig;
  importedDoc: RawImportedDocument | null;
  importError: FileImportFailure | null;
  isImporting: boolean;
  rules: RecognitionRuleConfig | null;
  recognized: RecognizedDielineResult | null;
  selectedPrimitiveId: string | null;
  onUploadFile: (file: File) => void;
  onUpdateRules: (updater: (prev: RecognitionRuleConfig) => RecognitionRuleConfig) => void;
  onSelectPrimitive: (primitiveId: string | null) => void;
  onToggleLayer: (layer: keyof PackagingConfig['showLayers']) => void;
  onApplyToEditor: () => void;
  onResetImport: () => void;
}

const ROLE_OPTIONS: Array<{ value: DielineRole | ''; label: string }> = [
  { value: '', label: 'Otomatis (Default)' },
  { value: 'cut', label: 'Cut line (Potong)' },
  { value: 'crease', label: 'Crease line (Lipat)' },
  { value: 'bleed', label: 'Bleed line (Cetak)' },
  { value: 'glue_flap', label: 'Glue flap (Perekat)' },
  { value: 'dimension', label: 'Dimension / Guide' },
  { value: 'ignore', label: 'Abaikan (Ignore)' },
];

const ROLE_LABELS: Record<DielineRole, string> = {
  cut: 'Cut line',
  crease: 'Crease line',
  bleed: 'Bleed line',
  glue_flap: 'Glue flap',
  dimension: 'Dimension',
  ignore: 'Diabaikan',
};

const MATCH_SOURCE_LABELS: Record<string, string> = {
  manual: 'Manual',
  layer: 'Nama Layer',
  color: 'Aturan Warna',
  stroke_style: 'Jenis Stroke',
  geometry_heuristic: 'Heuristik Geometri',
  default: 'Default Fallback',
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DielineImportWorkspace({
  config,
  importedDoc,
  importError,
  isImporting,
  rules,
  recognized,
  selectedPrimitiveId,
  onUploadFile,
  onUpdateRules,
  onSelectPrimitive,
  onToggleLayer,
  onApplyToEditor,
  onResetImport,
}: DielineImportWorkspaceProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    onUploadFile(files[0]);
  };

  const selectedClassified =
    recognized?.classified.find((c) => c.primitive.id === selectedPrimitiveId) ?? null;

  return (
    <div className="flex-1 flex min-w-0 h-full overflow-hidden bg-slate-50">
      {/* Left / Center: Upload Zone, Diagnostics, and Live Recognition CAD Canvas */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
        {/* Compact Top Bar inside Import Workspace when a document is active */}
        {importedDoc && recognized ? (
          <>
            <div className="bg-white border-b border-slate-200 px-5 py-3 flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-slate-900 truncate">
                    {importedDoc.fileName}
                  </div>
                  <div className="text-xs text-slate-500 flex items-center gap-2">
                    <span className="uppercase font-[family-name:var(--font-mono)]">
                      {importedDoc.format}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-[family-name:var(--font-mono)] tabular-nums">
                      {formatBytes(importedDoc.fileSizeBytes)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{importedDoc.unitDetected}</span>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Ganti File</span>
                </button>
                <button
                  type="button"
                  onClick={onResetImport}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
                >
                  Reset
                </button>
              </div>
            </div>

            {importedDoc.warnings.length > 0 && (
              <div className="bg-amber-50 border-b border-amber-200 px-5 py-2 text-xs text-amber-900 flex flex-col gap-1 shrink-0">
                {importedDoc.warnings.map((warn, i) => (
                  <div key={i} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{warn}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="flex-1 min-h-0 relative">
              <DielineCanvas2D
                config={config}
                geometry={recognized.geometry}
                onToggleLayer={onToggleLayer}
                classifiedPrimitives={recognized.classified}
                selectedPrimitiveId={selectedPrimitiveId}
                onSelectPrimitive={onSelectPrimitive}
                rasterUnderlayUrl={importedDoc.rasterPreviewDataUrl}
              />
            </div>
          </>
        ) : (
          /* Empty / Upload / Error State */
          <div className="flex-1 flex items-center justify-center p-8 overflow-y-auto">
            <div className="max-w-2xl w-full flex flex-col gap-5">
              <div>
                <h1 className="font-[family-name:var(--font-display)] text-xl font-bold text-slate-900">
                  File Import & Dieline Recognition Engine
                </h1>
                <p className="text-sm text-slate-600 mt-1 leading-relaxed">
                  Unggah file dieline dari Adobe Illustrator atau CAD. Sistem menjadikan{' '}
                  <strong className="font-semibold text-slate-900">SVG</strong> sebagai format
                  vektor utama, memvalidasi stream PDF pada file <strong className="font-semibold text-slate-900">.ai</strong>, serta mendukung PDF, DXF, dan PNG/JPG.
                </p>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragOver(true);
                }}
                onDragLeave={() => setIsDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragOver(false);
                  handleFiles(e.dataTransfer.files);
                }}
                className={`rounded-2xl border-2 border-dashed p-10 text-center transition-colors bg-white ${
                  isDragOver
                    ? 'border-blue-600 bg-blue-50/40'
                    : 'border-slate-300 hover:border-slate-400'
                }`}
              >
                <div className="w-11 h-11 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mx-auto mb-3">
                  <Upload className="w-5 h-5" aria-hidden="true" />
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  {isImporting
                    ? 'Memproses struktur vektor...'
                    : 'Seret file dieline ke sini atau klik untuk memilih'}
                </p>
                <p className="text-xs text-slate-500 mt-1.5">
                  Format didukung: SVG (Utama) · PDF (Utama) · AI (PDF-Compatible) · DXF · PNG / JPG
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Pilih File Dieline
                  </button>
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => onUploadFile(createSampleIllustratorSvgFile())}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Uji Contoh SVG Illustrator
                  </button>
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={() => onUploadFile(createSampleDxfFile())}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Uji Contoh DXF CAD
                  </button>
                  <button
                    type="button"
                    disabled={isImporting}
                    onClick={async () => {
                      const f = await createSamplePhotoDielineFile();
                      onUploadFile(f);
                    }}
                    className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                  >
                    Uji Contoh Foto Miring
                  </button>
                </div>
              </div>

              {/* Adobe Illustrator .ai PDF-compatibility or parse failure card */}
              {importError && (
                <div className="rounded-xl border border-red-200 bg-white p-5 space-y-3">
                  <div className="flex items-start gap-3">
                    <FileWarning className="w-5 h-5 text-red-600 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1">
                      <div className="text-sm font-semibold text-slate-900">
                        {importError.title}
                      </div>
                      <div className="text-xs text-slate-500 font-[family-name:var(--font-mono)]">
                        {importError.fileName} · {formatBytes(importError.fileSizeBytes)}
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed pt-1">
                        {importError.message}
                      </p>
                    </div>
                  </div>
                  {importError.actionSteps && importError.actionSteps.length > 0 && (
                    <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-700 bg-slate-50 rounded-lg p-3.5 border border-slate-200">
                      {importError.actionSteps.map((step) => (
                        <li key={step} className="leading-relaxed">
                          {step}
                        </li>
                      ))}
                    </ol>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <input
          ref={fileInputRef}
          type="file"
          accept=".svg,.pdf,.ai,.dxf,.png,.jpg,.jpeg"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
      </div>

      {/* Right Inspector: Engine 2 Multi-Signal Recognition Rules & Manual Confirmation */}
      <aside className="w-[340px] shrink-0 bg-white border-l border-slate-200 h-full p-4 overflow-y-auto flex flex-col gap-5">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-900">
            Dieline Recognition Engine
          </h2>
          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
            Atur pengenalan berdasarkan warna, nama layer, jenis stroke, atau klik garis di kanvas
            untuk koreksi manual.
          </p>
        </div>

        {!importedDoc || !rules || !recognized ? (
          <div className="text-xs text-slate-500 border border-slate-200 rounded-xl p-4 bg-slate-50 leading-relaxed">
            Unggah file dieline atau muat contoh SVG/DXF di sebelah kiri untuk melihat daftar warna,
            layer, jenis stroke, dan batas panel yang terdeteksi.
          </div>
        ) : (
          <>
            {/* Recognition Confidence & Confirmation Banner */}
            <div
              className={`rounded-xl border p-3 space-y-2 text-xs ${
                recognized.confidenceLevel === 'high'
                  ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
                  : recognized.confidenceLevel === 'medium'
                    ? 'border-amber-200 bg-amber-50/80 text-amber-950'
                    : 'border-red-200 bg-red-50/80 text-red-950'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">Keyakinan Pengenalan</span>
                <span className="font-[family-name:var(--font-mono)] font-bold tabular-nums">
                  {Math.round(recognized.overallConfidence * 100)}% (
                  {recognized.confidenceLevel === 'high'
                    ? 'Tinggi'
                    : recognized.confidenceLevel === 'medium'
                      ? 'Sedang'
                      : 'Rendah'}
                  )
                </span>
              </div>
              {recognized.confirmationReasons.length > 0 ? (
                <ul className="space-y-1 list-disc list-inside text-[11px] leading-snug opacity-90">
                  {recognized.confirmationReasons.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              ) : (
                <p className="text-[11px] opacity-90">
                  Sinyal warna, layer, atau stroke terdeteksi konsisten. Tetap periksa panel sebelum produksi.
                </p>
              )}
            </div>

            {/* PDF / AI Preview & Vector Conversion Card */}
            {(importedDoc.format === 'pdf' || importedDoc.format === 'ai') && (
              <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">
                    Preview & Konversi Vektor {importedDoc.format.toUpperCase()}
                  </span>
                  <span className="font-[family-name:var(--font-mono)] text-[11px] text-slate-600">
                    {importedDoc.pdfVectorStats?.extractedVectors ?? importedDoc.primitives.length} path
                  </span>
                </div>
                {importedDoc.rasterPreviewDataUrl && (
                  <div className="rounded-lg border border-slate-200 bg-white overflow-hidden max-h-32 flex items-center justify-center p-1">
                    <img
                      src={importedDoc.rasterPreviewDataUrl}
                      alt={`Preview ${importedDoc.fileName}`}
                      className="max-h-28 object-contain"
                    />
                  </div>
                )}
                {(importedDoc.pdfVectorStats?.extractedVectors ?? importedDoc.primitives.length) === 0 ? (
                  <p className="text-[11px] text-amber-800 leading-snug">
                    Stream PDF tidak memuat garis stroke vektor langsung. Ekspor ulang ke SVG dari Illustrator atau gunakan underlay preview untuk kalibrasi.
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-600 leading-snug">
                    Jalur vektor PDF telah dikonversi ke millimeter (mm) dan tampil sebagai overlay di atas preview halaman.
                  </p>
                )}
              </div>
            )}

            {/* Recognition Summary Metrics */}
            <div className="grid grid-cols-2 gap-2 text-xs border-y border-slate-100 py-3">
              <div className="flex items-center justify-between pr-2">
                <span className="text-slate-500">Cut line</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums font-semibold text-blue-700">
                  {recognized.stats.cutCount}
                </span>
              </div>
              <div className="flex items-center justify-between pl-2">
                <span className="text-slate-500">Crease line</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums font-semibold text-red-600">
                  {recognized.stats.creaseCount}
                </span>
              </div>
              <div className="flex items-center justify-between pr-2">
                <span className="text-slate-500">Bleed line</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums font-semibold text-emerald-600">
                  {recognized.stats.bleedCount}
                </span>
              </div>
              <div className="flex items-center justify-between pl-2">
                <span className="text-slate-500">Glue flap</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums font-semibold text-amber-600">
                  {recognized.stats.glueFlapCount}
                </span>
              </div>
              <div className="flex items-center justify-between pr-2">
                <span className="text-slate-500">Panel boundary</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums font-semibold text-slate-900">
                  {recognized.stats.panelBoundaryCount}
                </span>
              </div>
              <div className="flex items-center justify-between pl-2">
                <span className="text-slate-500">Lembar (mm)</span>
                <span className="font-[family-name:var(--font-mono)] tabular-nums font-medium text-slate-800">
                  {Math.round(recognized.geometry.sheetWidthMm)}×
                  {Math.round(recognized.geometry.sheetHeightMm)}
                </span>
              </div>
            </div>

            {/* Selected Line Manual Confirmation / Override */}
            <div className="rounded-xl border border-slate-200 p-3 bg-slate-50/70 space-y-2.5">
              <div className="text-xs font-semibold text-slate-900">
                Konfirmasi Manual Garis Terpilih
              </div>
              {selectedClassified ? (
                <div className="space-y-2 text-xs">
                  <div className="flex items-center justify-between text-slate-600">
                    <span>ID / Layer</span>
                    <span className="font-[family-name:var(--font-mono)] text-slate-900 truncate max-w-[160px]">
                      {selectedClassified.primitive.layerName}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Stroke</span>
                    <span className="flex items-center gap-1.5 font-[family-name:var(--font-mono)]">
                      <span
                        className="w-3 h-3 rounded-xs border border-slate-300"
                        style={{ backgroundColor: selectedClassified.primitive.strokeColor }}
                      />
                      {selectedClassified.primitive.isDashed ? 'Dashed' : 'Solid'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Klasifikasi saat ini</span>
                    <span className="font-semibold text-slate-900">
                      {ROLE_LABELS[selectedClassified.role]}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-slate-600">
                    <span>Sumber & Keyakinan</span>
                    <span className="font-[family-name:var(--font-mono)] text-slate-700">
                      {MATCH_SOURCE_LABELS[selectedClassified.matchedBy] || selectedClassified.matchedBy} ·{' '}
                      {Math.round(selectedClassified.confidence * 100)}%
                    </span>
                  </div>
                  <select
                    value={rules.manualOverrides[selectedClassified.primitive.id] || ''}
                    onChange={(e) => {
                      const val = e.target.value as DielineRole | '';
                      const pid = selectedClassified.primitive.id;
                      onUpdateRules((prev) => {
                        const nextOverrides = { ...prev.manualOverrides };
                        if (!val) delete nextOverrides[pid];
                        else nextOverrides[pid] = val;
                        return { ...prev, manualOverrides: nextOverrides };
                      });
                    }}
                    className="w-full h-8 px-2.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                  >
                    {ROLE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <p className="text-xs text-slate-500">
                  Aktifkan ikon kursor pada toolbar bawah lalu klik garis mana saja pada kanvas untuk
                  mengubah jenisnya secara manual.
                </p>
              )}
            </div>

            {/* Color Palette Rules */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Palette className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Pemetaan Warna ({importedDoc.detectedColors.length})</span>
              </div>
              <div className="space-y-2">
                {importedDoc.detectedColors.map((color) => (
                  <div key={color} className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-4 h-4 rounded-sm border border-slate-300 shrink-0"
                        style={{ backgroundColor: color }}
                      />
                      <span className="text-xs font-[family-name:var(--font-mono)] text-slate-700 truncate">
                        {color}
                      </span>
                    </div>
                    <select
                      aria-label={`Peran untuk warna ${color}`}
                      value={rules.colorMappings[color] || ''}
                      onChange={(e) => {
                        const val = e.target.value as DielineRole | '';
                        onUpdateRules((prev) => {
                          const next = { ...prev.colorMappings };
                          if (!val) delete next[color];
                          else next[color] = val;
                          return { ...prev, colorMappings: next };
                        });
                      }}
                      className="w-40 h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {/* Layer Name Rules */}
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Layers className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Pemetaan Layer ({importedDoc.detectedLayers.length})</span>
              </div>
              <div className="space-y-2">
                {importedDoc.detectedLayers.map((layer) => (
                  <div key={layer} className="flex items-center justify-between gap-2">
                    <span
                      className="text-xs text-slate-700 truncate max-w-[125px]"
                      title={layer}
                    >
                      {layer}
                    </span>
                    <select
                      aria-label={`Peran untuk layer ${layer}`}
                      value={rules.layerMappings[layer] || ''}
                      onChange={(e) => {
                        const val = e.target.value as DielineRole | '';
                        onUpdateRules((prev) => {
                          const next = { ...prev.layerMappings };
                          if (!val) delete next[layer];
                          else next[layer] = val;
                          return { ...prev, layerMappings: next };
                        });
                      }}
                      className="w-40 h-8 px-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-blue-600"
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {/* Stroke & Geometry Heuristic Switches */}
            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                <FileCode2 className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                <span>Aturan Jenis Stroke & Geometri</span>
              </div>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.treatDashedAsCrease}
                  onChange={(e) =>
                    onUpdateRules((prev) => ({
                      ...prev,
                      treatDashedAsCrease: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Garis putus-putus (Dashed) = Crease</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.autoDetectGlueFlap}
                  onChange={(e) =>
                    onUpdateRules((prev) => ({
                      ...prev,
                      autoDetectGlueFlap: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Deteksi otomatis lidah lem (Glue flap)</span>
              </label>
              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={rules.autoDetectBleedOuter}
                  onChange={(e) =>
                    onUpdateRules((prev) => ({
                      ...prev,
                      autoDetectBleedOuter: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-300 text-blue-600"
                />
                <span>Deteksi otomatis kotak Bleed terluar</span>
              </label>
            </div>

            {/* Apply to 2D CAD Editor */}
            <button
              type="button"
              onClick={onApplyToEditor}
              className="mt-auto w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <span>Buka di Dieline Editor</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </aside>
    </div>
  );
}
