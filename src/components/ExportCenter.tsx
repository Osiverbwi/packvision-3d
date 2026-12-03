import { Button } from '@/components/ui/button';
import {
  Box,
  CheckCircle2,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Info,
} from 'lucide-react';
import { MATERIAL_SPECS, TEMPLATE_PRESETS } from '../lib/dielineEngine';
import type {
  DielineGeometry,
  PackagingConfig,
  PanelMappingResult,
  StructureVerificationStatus,
} from '../types/packaging';

interface ExportCenterProps {
  projectName: string;
  config: PackagingConfig;
  geometry: DielineGeometry;
  mappingResult: PanelMappingResult;
  importedFileName?: string | null;
  verificationStatus: StructureVerificationStatus;
  onExportSvg: () => void;
  onExportPdf: () => void;
  onExportDxf: () => void;
  onExportRender: (format: 'png' | 'jpg', scale?: number) => void;
  onExportGlb: () => void;
  onSwitchSection: (section: 'dielines' | 'studio') => void;
}

export function ExportCenter({
  projectName,
  config,
  geometry,
  mappingResult,
  importedFileName,
  verificationStatus,
  onExportSvg,
  onExportPdf,
  onExportDxf,
  onExportRender,
  onExportGlb,
  onSwitchSection,
}: ExportCenterProps) {
  const preset = TEMPLATE_PRESETS[config.templateId];
  const material = MATERIAL_SPECS[config.materialId];

  return (
    <div className="flex-1 h-full overflow-y-auto bg-[#F8FAFC] px-6 py-8">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-slate-900">
              Export Center
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              Unduh file dieline produksi 2D (SVG, PDF, DXF) atau hasil render dan model 3D untuk{' '}
              <span className="font-semibold text-slate-900">{projectName}</span>.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => onSwitchSection('dielines')}>
              Kembali ke 2D Dieline
            </Button>
            <Button size="sm" onClick={() => onSwitchSection('studio')}>
              Buka 3D Mockup
            </Button>
          </div>
        </div>

        {/* Specification Bar */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
          <div>
            <div className="text-slate-500">Struktur</div>
            <div className="font-semibold text-slate-900 mt-0.5 truncate">
              {config.sourceMode === 'imported' && importedFileName
                ? importedFileName
                : `${preset.name} (${preset.code})`}
            </div>
          </div>
          <div>
            <div className="text-slate-500">Dimensi (L × W × H)</div>
            <div className="font-[family-name:var(--font-mono)] tabular-nums font-semibold text-slate-900 mt-0.5">
              {Math.round(geometry.effectiveLengthMm)} × {Math.round(geometry.effectiveWidthMm)} ×{' '}
              {Math.round(geometry.effectiveHeightMm)} mm
            </div>
          </div>
          <div>
            <div className="text-slate-500">Material & Ketebalan</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {material.name} ({config.thicknessMm.toFixed(1)} mm)
            </div>
          </div>
          <div>
            <div className="text-slate-500">Status Geometri</div>
            <div className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1.5">
              <CheckCircle2
                className={`w-3.5 h-3.5 ${
                  verificationStatus === 'needs_confirmation' ||
                  verificationStatus === 'photo_estimate'
                    ? 'text-amber-600'
                    : 'text-emerald-600'
                }`}
                aria-hidden="true"
              />
              <span>
                {verificationStatus === 'parametric_auto'
                  ? `Parametrik (${mappingResult.nodes.length} panel)`
                  : verificationStatus === 'verified'
                    ? 'Terverifikasi Manual'
                    : 'Perlu Konfirmasi Panel'}
              </span>
            </div>
          </div>
        </div>

        {/* 2D CAD Production Exports */}
        <section className="space-y-3">
          <div className="flex items-baseline justify-between">
            <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-900">
              File Produksi Dieline 2D (CAD & Percetakan)
            </h2>
            <span className="text-xs text-slate-500 font-[family-name:var(--font-mono)] tabular-nums">
              {geometry.sheetWidthMm.toFixed(1)} × {geometry.sheetHeightMm.toFixed(1)} mm
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <FileCode2 className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">SVG Dieline (.svg)</div>
                    <div className="text-[11px] text-slate-500">Skala 1:1 mm · Layer terpisah</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Vektor terstruktur dengan grup layer Bleed, Cut, Crease, dan Glue Flap siap buka di Adobe Illustrator atau Inkscape.
                </p>
              </div>
              <Button size="sm" onClick={onExportSvg} className="w-full">
                Download SVG
              </Button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-red-50 text-red-600 flex items-center justify-center">
                    <FileText className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">PDF Dieline (.pdf)</div>
                    <div className="text-[11px] text-slate-500">Vektor presisi (pt) · Siap cetak</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Dokumen PDF vektor langsung dengan garis potong, lipatan putus-putus, dan batas bleed akurat.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={onExportPdf} className="w-full">
                Download PDF
              </Button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-600 flex items-center justify-center">
                    <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">DXF CAD (.dxf)</div>
                    <div className="text-[11px] text-slate-500">Mesin die-cutter & AutoCAD</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Format ASCII DXF dengan layer BLEED, CUT, CREASE, dan GLUE_FLAP untuk mesin potong pisau dan plotter CAD.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={onExportDxf} className="w-full">
                Download DXF
              </Button>
            </div>
          </div>
        </section>

        {/* 3D Mockup & Render Exports */}
        <section className="space-y-3">
          <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-900">
            Render Visual & Model 3D
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <FileImage className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Render PNG HD (.png)</div>
                    <div className="text-[11px] text-slate-500">Resolusi 2× · Kualitas presentasi</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Tangkap gambar mockup 3D dengan pencahayaan studio, bayangan halus, dan artwork terpasang pada semua panel.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => onExportRender('png', 1)}>
                  PNG 1×
                </Button>
                <Button size="sm" onClick={() => onExportRender('png', 2)}>
                  PNG 2× HD
                </Button>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                    <FileImage className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Render JPG (.jpg)</div>
                    <div className="text-[11px] text-slate-500">Resolusi 2× · Ukuran ringkas</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Cocok untuk e-commerce, katalog produk, dan pengiriman cepat ke klien.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={() => onExportRender('jpg', 2)} className="w-full">
                Download JPG 2×
              </Button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
                    <Box className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-slate-900">Model 3D (.glb)</div>
                    <div className="text-[11px] text-slate-500">glTF Binary · Mesh + Tekstur UV</div>
                  </div>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Ekspor geometri kemasan 3D terlipat lengkap dengan tekstur artwork untuk Blender, web viewer, atau AR.
                </p>
              </div>
              <Button size="sm" variant="outline" onClick={onExportGlb} className="w-full">
                Download GLB
              </Button>
            </div>
          </div>
        </section>

        {/* Honest Pipeline Note */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3 text-xs text-slate-600">
          <Info className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            Ekspor vektor 2D disediakan dalam format standar terbuka <strong>SVG</strong>, <strong>PDF</strong>, dan <strong>DXF</strong> yang kompatibel langsung dengan Adobe Illustrator dan perangkat lunak CAD. Impor file <code>.ai</code> didukung apabila file memiliki stream PDF kompatibel.
          </p>
        </div>
      </div>
    </div>
  );
}
