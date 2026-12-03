import { Check, CornerUpLeft, Move, PlusSquare, RotateCcw, Ruler, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import {
  DEFAULT_QUAD_CORNERS,
  buildEstimatedDielineFromRectifiedPhoto,
  rectifyImagePerspective,
  type QuadCornersNorm,
  type RectifiedImageResult,
} from '../engines/imageToDielineEngine';
import { mmToUnit, unitToMm } from '../lib/dielineEngine';
import type {
  PanelRegion,
  PanelSemanticRole,
  RawImportedDocument,
  RawPoint2D,
  UnitSystem,
} from '../types/packaging';

interface PhotoCalibrationModalProps {
  photoDataUrl: string;
  fileName: string;
  fileSizeBytes: number;
  format: 'png' | 'jpg';
  unit: UnitSystem;
  onCancel: () => void;
  onComplete: (document: RawImportedDocument) => void;
}

interface DrawnPanelNorm {
  id: string;
  name: string;
  role: PanelSemanticRole;
  x: number; // 0..1
  y: number; // 0..1
  width: number; // 0..1
  height: number; // 0..1
}

const ROLE_OPTIONS: Array<{ value: PanelSemanticRole; label: string }> = [
  { value: 'bottom', label: 'Bottom (Alas)' },
  { value: 'front', label: 'Front (Depan)' },
  { value: 'back', label: 'Back (Belakang)' },
  { value: 'left', label: 'Left (Kiri)' },
  { value: 'right', label: 'Right (Kanan)' },
  { value: 'top', label: 'Top (Tutup)' },
  { value: 'flap', label: 'Flap / Tuck' },
  { value: 'glue_flap', label: 'Glue Flap (Perekat)' },
];

export function PhotoCalibrationModal({
  photoDataUrl,
  fileName,
  fileSizeBytes,
  format,
  unit,
  onCancel,
  onComplete,
}: PhotoCalibrationModalProps) {
  const [step, setStep] = useState<'perspective' | 'scale' | 'panels'>('perspective');
  const [corners, setCorners] = useState<QuadCornersNorm>(DEFAULT_QUAD_CORNERS);
  const [imgSize, setImgSize] = useState<{ w: number; h: number }>({ w: 640, h: 480 });
  const [rectified, setRectified] = useState<RectifiedImageResult | null>(null);

  // Reference line in normalized coordinates [0..1] on rectified image
  const [refStart, setRefStart] = useState<RawPoint2D>({ x: 0.25, y: 0.5 });
  const [refEnd, setRefEnd] = useState<RawPoint2D>({ x: 0.75, y: 0.5 });
  const [refLengthMm, setRefLengthMm] = useState<number>(316);
  const [sensitivity, setSensitivity] = useState<number>(0.5);

  // Step 3: Manual drawn panel boundaries
  const [drawnPanels, setDrawnPanels] = useState<DrawnPanelNorm[]>([]);
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [draftBox, setDraftBox] = useState<{ start: RawPoint2D; current: RawPoint2D } | null>(null);

  const [draggingCornerIdx, setDraggingCornerIdx] = useState<number | null>(null);
  const [draggingRefEnd, setDraggingRefEnd] = useState<'start' | 'end' | null>(null);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      imgRef.current = img;
      setImgSize({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });
    };
    img.src = photoDataUrl;
  }, [photoDataUrl]);

  const toNormalizedPoint = (clientX: number, clientY: number): RawPoint2D | null => {
    const el = stageRef.current;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.max(0.01, Math.min(0.99, (clientX - rect.left) / rect.width)),
      y: Math.max(0.01, Math.min(0.99, (clientY - rect.top) / rect.height)),
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = toNormalizedPoint(e.clientX, e.clientY);
    if (!pt) return;

    if (step === 'perspective' && draggingCornerIdx !== null) {
      setCorners((prev) => {
        const next = [...prev] as QuadCornersNorm;
        next[draggingCornerIdx] = pt;
        return next;
      });
    } else if (step === 'scale' && draggingRefEnd !== null) {
      if (draggingRefEnd === 'start') setRefStart(pt);
      else setRefEnd(pt);
    } else if (step === 'panels' && draftBox) {
      setDraftBox((prev) => (prev ? { ...prev, current: pt } : null));
    }
  };

  const handlePointerUp = () => {
    setDraggingCornerIdx(null);
    setDraggingRefEnd(null);
    if (step === 'panels' && draftBox) {
      const x = Math.min(draftBox.start.x, draftBox.current.x);
      const y = Math.min(draftBox.start.y, draftBox.current.y);
      const width = Math.abs(draftBox.current.x - draftBox.start.x);
      const height = Math.abs(draftBox.current.y - draftBox.start.y);
      setDraftBox(null);
      if (width >= 0.03 && height >= 0.03) {
        const idx = drawnPanels.length + 1;
        const newPanel: DrawnPanelNorm = {
          id: `manual-panel-${Date.now()}-${idx}`,
          name: `Panel ${idx}`,
          role: idx === 1 ? 'bottom' : 'front',
          x,
          y,
          width,
          height,
        };
        setDrawnPanels((prev) => [...prev, newPanel]);
        setSelectedPanelId(newPanel.id);
      }
    }
  };

  const ensureRectified = (): RectifiedImageResult | null => {
    if (rectified) return rectified;
    if (!imgRef.current) return null;
    const res = rectifyImagePerspective(imgRef.current, corners, 640);
    setRectified(res);
    return res;
  };

  const handleRectifyAndContinue = (targetStep: 'scale' | 'panels' = 'scale') => {
    const res = ensureRectified();
    if (!res) return;
    setStep(targetStep);
  };

  const refPx = rectified
    ? Math.hypot((refEnd.x - refStart.x) * rectified.width, (refEnd.y - refStart.y) * rectified.height)
    : 100;
  const estMmPerPx = Math.max(1, refLengthMm) / Math.max(10, refPx);
  const estWidthMm = rectified ? Math.round(rectified.width * estMmPerPx) : 0;
  const estHeightMm = rectified ? Math.round(rectified.height * estMmPerPx) : 0;

  const handleSeedDefaultPanels = () => {
    const baseId = Date.now();
    const seeded: DrawnPanelNorm[] = [
      { id: `manual-p-${baseId}-1`, name: 'Left Side', role: 'left', x: 0.08, y: 0.25, width: 0.18, height: 0.5 },
      { id: `manual-p-${baseId}-2`, name: 'Bottom Base', role: 'bottom', x: 0.26, y: 0.25, width: 0.48, height: 0.5 },
      { id: `manual-p-${baseId}-3`, name: 'Right Side', role: 'right', x: 0.74, y: 0.25, width: 0.18, height: 0.5 },
    ];
    setDrawnPanels(seeded);
    setSelectedPanelId(seeded[1].id);
  };

  const handleProcessEstimate = () => {
    const targetRect = ensureRectified();
    if (!targetRect) return;

    const currentMmPerPx =
      Math.max(10, refLengthMm) /
      Math.max(
        10,
        Math.hypot(
          (refEnd.x - refStart.x) * targetRect.width,
          (refEnd.y - refStart.y) * targetRect.height
        )
      );

    const manualPanelsMm: PanelRegion[] | undefined =
      drawnPanels.length > 0
        ? drawnPanels.map((p) => ({
            id: p.id,
            name: p.name.trim() || 'Panel',
            role: p.role,
            x: Number((p.x * targetRect.width * currentMmPerPx).toFixed(2)),
            y: Number((p.y * targetRect.height * currentMmPerPx).toFixed(2)),
            width: Math.max(5, Number((p.width * targetRect.width * currentMmPerPx).toFixed(2))),
            height: Math.max(5, Number((p.height * targetRect.height * currentMmPerPx).toFixed(2))),
          }))
        : undefined;

    const doc = buildEstimatedDielineFromRectifiedPhoto({
      rectified: targetRect,
      originalPhotoDataUrl: photoDataUrl,
      fileName,
      fileSizeBytes,
      format,
      refStartNorm: refStart,
      refEndNorm: refEnd,
      referenceLengthMm: Math.max(10, refLengthMm),
      edgeSensitivity: sensitivity,
      manualPanels: manualPanelsMm,
    });
    onComplete(doc);
  };

  const selectedDrawnPanel = drawnPanels.find((p) => p.id === selectedPanelId) ?? null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Image-to-Dieline Calibration"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-xl max-w-5xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 className="font-[family-name:var(--font-display)] text-base font-bold text-slate-900">
              Image-to-Dieline Calibration & Manual Panels
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {fileName} · Luruskan perspektif, kalibrasi skala fisik (mm), lalu gambar batas panel manual.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Tutup kalibrasi foto"
            className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Main Split Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden">
          {/* Interactive Photo Stage */}
          <div className="flex-1 bg-slate-100 p-5 flex items-center justify-center overflow-auto select-none">
            {step === 'perspective' ? (
              <div
                ref={stageRef}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                className="relative max-w-full max-h-[64vh] shadow-md bg-white touch-none"
                style={{ aspectRatio: `${imgSize.w} / ${imgSize.h}` }}
              >
                <img
                  src={photoDataUrl}
                  alt="Foto kemasan asli"
                  draggable={false}
                  className="w-full h-full object-contain block pointer-events-none"
                />
                <svg
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  className="absolute inset-0 w-full h-full overflow-visible"
                >
                  <polygon
                    points={corners.map((c) => `${c.x * 100},${c.y * 100}`).join(' ')}
                    fill="#2563EB"
                    fillOpacity={0.12}
                    stroke="#2563EB"
                    strokeWidth={0.6}
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>

                {corners.map((c, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Sudut perspektif ${idx + 1}`}
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      stageRef.current?.setPointerCapture?.(e.pointerId);
                      setDraggingCornerIdx(idx);
                    }}
                    style={{ left: `${c.x * 100}%`, top: `${c.y * 100}%` }}
                    className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-blue-600 text-white border-2 border-white shadow-md flex items-center justify-center text-[10px] font-bold cursor-move hover:scale-110 transition-transform"
                  >
                    {idx + 1}
                  </button>
                ))}
              </div>
            ) : (
              rectified && (
                <div
                  ref={stageRef}
                  onPointerDown={(e) => {
                    if (step !== 'panels') return;
                    const pt = toNormalizedPoint(e.clientX, e.clientY);
                    if (!pt) return;
                    stageRef.current?.setPointerCapture?.(e.pointerId);
                    setDraftBox({ start: pt, current: pt });
                  }}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  className={`relative max-w-full max-h-[64vh] shadow-md bg-white touch-none ${
                    step === 'panels' ? 'cursor-crosshair' : ''
                  }`}
                  style={{ aspectRatio: `${rectified.width} / ${rectified.height}` }}
                >
                  <img
                    src={rectified.dataUrl}
                    alt="Hasil koreksi perspektif"
                    draggable={false}
                    className="w-full h-full object-contain block pointer-events-none"
                  />

                  {step === 'scale' && (
                    <>
                      <svg
                        viewBox="0 0 100 100"
                        preserveAspectRatio="none"
                        className="absolute inset-0 w-full h-full overflow-visible pointer-events-none"
                      >
                        <line
                          x1={refStart.x * 100}
                          y1={refStart.y * 100}
                          x2={refEnd.x * 100}
                          y2={refEnd.y * 100}
                          stroke="#0284C7"
                          strokeWidth={2.5}
                          vectorEffect="non-scaling-stroke"
                        />
                      </svg>
                      <button
                        type="button"
                        aria-label="Titik awal garis referensi"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          stageRef.current?.setPointerCapture?.(e.pointerId);
                          setDraggingRefEnd('start');
                        }}
                        style={{ left: `${refStart.x * 100}%`, top: `${refStart.y * 100}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-sky-600 text-white border-2 border-white shadow-md flex items-center justify-center text-[10px] font-bold cursor-move"
                      >
                        A
                      </button>
                      <button
                        type="button"
                        aria-label="Titik akhir garis referensi"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          stageRef.current?.setPointerCapture?.(e.pointerId);
                          setDraggingRefEnd('end');
                        }}
                        style={{ left: `${refEnd.x * 100}%`, top: `${refEnd.y * 100}%` }}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-sky-600 text-white border-2 border-white shadow-md flex items-center justify-center text-[10px] font-bold cursor-move"
                      >
                        B
                      </button>
                    </>
                  )}

                  {step === 'panels' && (
                    <>
                      {drawnPanels.map((p) => {
                        const active = p.id === selectedPanelId;
                        const wMm = Math.round(p.width * rectified.width * estMmPerPx);
                        const hMm = Math.round(p.height * rectified.height * estMmPerPx);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedPanelId(p.id);
                            }}
                            style={{
                              left: `${p.x * 100}%`,
                              top: `${p.y * 100}%`,
                              width: `${p.width * 100}%`,
                              height: `${p.height * 100}%`,
                            }}
                            className={`absolute border-2 flex flex-col items-center justify-center text-center p-1 transition-colors cursor-pointer ${
                              active
                                ? 'border-blue-600 bg-blue-600/20 text-blue-950'
                                : 'border-emerald-600 bg-emerald-500/15 text-slate-900 hover:bg-emerald-500/25'
                            }`}
                          >
                            <span className="text-[11px] font-bold bg-white/85 px-1.5 py-0.5 rounded truncate max-w-full">
                              {p.name}
                            </span>
                            <span className="text-[10px] font-[family-name:var(--font-mono)] bg-white/85 px-1 rounded mt-0.5">
                              {wMm}×{hMm} mm
                            </span>
                          </button>
                        );
                      })}

                      {draftBox && (
                        <div
                          style={{
                            left: `${Math.min(draftBox.start.x, draftBox.current.x) * 100}%`,
                            top: `${Math.min(draftBox.start.y, draftBox.current.y) * 100}%`,
                            width: `${Math.abs(draftBox.current.x - draftBox.start.x) * 100}%`,
                            height: `${Math.abs(draftBox.current.y - draftBox.start.y) * 100}%`,
                          }}
                          className="absolute border-2 border-dashed border-blue-600 bg-blue-500/15 pointer-events-none"
                        />
                      )}
                    </>
                  )}
                </div>
              )
            )}
          </div>

          {/* Right Controls Column */}
          <div className="w-full lg:w-[340px] shrink-0 border-t lg:border-t-0 lg:border-l border-slate-200 p-5 flex flex-col gap-4 overflow-y-auto">
            {/* 3-Step Indicator */}
            <div className="grid grid-cols-3 gap-1.5 text-[11px]">
              <button
                type="button"
                onClick={() => setStep('perspective')}
                className={`py-2 px-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  step === 'perspective'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                1. Perspektif
              </button>
              <button
                type="button"
                onClick={() => handleRectifyAndContinue('scale')}
                className={`py-2 px-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  step === 'scale'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                2. Kalibrasi
              </button>
              <button
                type="button"
                onClick={() => handleRectifyAndContinue('panels')}
                className={`py-2 px-2 rounded-lg border text-left transition-colors cursor-pointer ${
                  step === 'panels'
                    ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                3. Panel ({drawnPanels.length})
              </button>
            </div>

            {step === 'perspective' && (
              <div className="flex flex-col gap-4 flex-1">
                <div className="flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
                  <Move className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Seret titik sudut <strong>1, 2, 3, 4</strong> ke keempat ujung lembaran dieline
                    pada foto agar distorsi miring diluruskan secara ortografis sebelum diukur.
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setCorners(DEFAULT_QUAD_CORNERS)}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Sudut Persegi</span>
                </button>

                <div className="mt-auto pt-3 border-t border-slate-100 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => handleRectifyAndContinue('scale')}
                    className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    Luruskan Perspektif & Kalibrasi Skala
                  </button>
                </div>
              </div>
            )}

            {step === 'scale' && (
              <div className="flex flex-col gap-4 flex-1">
                <div className="flex items-start gap-2.5 text-xs text-slate-600 leading-relaxed">
                  <Ruler className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Geser titik <strong>A</strong> dan <strong>B</strong> di sepanjang salah satu
                    sisi yang diketahui ukurannya, lalu masukkan panjang fisik nyatanya.
                  </span>
                </div>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs font-semibold text-slate-900">
                    Ukuran Referensi Nyata ({unit})
                  </span>
                  <div className="flex items-center h-9 px-3 rounded-lg border border-slate-200 bg-white focus-within:border-blue-600">
                    <input
                      type="number"
                      min={1}
                      step={unit === 'mm' ? '1' : '0.1'}
                      value={mmToUnit(refLengthMm, unit)}
                      onChange={(e) => {
                        const val = parseFloat(e.target.value);
                        if (!Number.isNaN(val) && val > 0) {
                          setRefLengthMm(unitToMm(val, unit));
                        }
                      }}
                      className="w-full text-sm font-[family-name:var(--font-mono)] tabular-nums text-slate-900 focus:outline-none"
                    />
                    <span className="text-xs text-slate-400 ml-1">{unit}</span>
                  </div>
                </label>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-900">Sensitivitas Garis CV</span>
                    <span className="font-[family-name:var(--font-mono)] tabular-nums text-slate-500">
                      {Math.round(sensitivity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.15}
                    max={0.85}
                    step={0.05}
                    value={sensitivity}
                    onChange={(e) => setSensitivity(parseFloat(e.target.value))}
                    className="studio-slider w-full"
                  />
                </div>

                <dl className="divide-y divide-slate-100 border-y border-slate-100 text-xs">
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Skala Terhitung</dt>
                    <dd className="font-[family-name:var(--font-mono)] tabular-nums text-slate-900">
                      {estMmPerPx.toFixed(3)} mm/px
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Estimasi Lembar</dt>
                    <dd className="font-[family-name:var(--font-mono)] tabular-nums text-slate-900">
                      {estWidthMm} × {estHeightMm} mm
                    </dd>
                  </div>
                  <div className="py-2 flex justify-between">
                    <dt className="text-slate-500">Status Output</dt>
                    <dd className="font-semibold text-amber-700">Estimasi</dd>
                  </div>
                </dl>

                <div className="mt-auto pt-3 border-t border-slate-100 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setStep('panels')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <PlusSquare className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Lanjut: Gambar & Label Panel</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleProcessEstimate}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Langsung Proses Estimasi CV</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('perspective')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <CornerUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Atur Ulang Sudut Perspektif</span>
                  </button>
                </div>
              </div>
            )}

            {step === 'panels' && (
              <div className="flex flex-col gap-3 flex-1 min-h-0">
                <div className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed">
                  <PlusSquare className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Klik dan seret pada gambar di sebelah kiri untuk menggambar kotak batas panel,
                    lalu beri label peran tiap panel.
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleSeedDefaultPanels}
                    className="flex-1 py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-[11px] font-medium text-slate-700 cursor-pointer"
                  >
                    Isi 3 Panel Awal
                  </button>
                  {drawnPanels.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setDrawnPanels([]);
                        setSelectedPanelId(null);
                      }}
                      className="py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 text-[11px] font-medium text-red-600 cursor-pointer"
                    >
                      Bersihkan
                    </button>
                  )}
                </div>

                {/* Drawn Panels List */}
                <div className="flex-1 min-h-[110px] overflow-y-auto space-y-1.5 border border-slate-200 rounded-xl p-2 bg-slate-50">
                  {drawnPanels.length === 0 ? (
                    <div className="text-[11px] text-slate-500 p-2 text-center">
                      Belum ada panel manual. Seret kotak pada gambar atau gunakan "Isi 3 Panel Awal".
                    </div>
                  ) : (
                    drawnPanels.map((p) => {
                      const wMm = rectified ? Math.round(p.width * rectified.width * estMmPerPx) : 0;
                      const hMm = rectified ? Math.round(p.height * rectified.height * estMmPerPx) : 0;
                      const active = p.id === selectedPanelId;
                      return (
                        <div
                          key={p.id}
                          onClick={() => setSelectedPanelId(p.id)}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border text-xs cursor-pointer ${
                            active
                              ? 'border-blue-600 bg-blue-50/70'
                              : 'border-slate-200 bg-white hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate">{p.name}</div>
                            <div className="text-[10px] font-[family-name:var(--font-mono)] text-slate-500">
                              {p.role} · {wMm}×{hMm} mm
                            </div>
                          </div>
                          <button
                            type="button"
                            aria-label={`Hapus ${p.name}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              setDrawnPanels((prev) => prev.filter((item) => item.id !== p.id));
                              if (selectedPanelId === p.id) setSelectedPanelId(null);
                            }}
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Selected Drawn Panel Editor */}
                {selectedDrawnPanel && (
                  <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 space-y-2 text-xs">
                    <div className="font-semibold text-slate-900">Label Panel Terpilih</div>
                    <input
                      type="text"
                      aria-label="Nama panel manual"
                      value={selectedDrawnPanel.name}
                      onChange={(e) => {
                        const val = e.target.value;
                        setDrawnPanels((prev) =>
                          prev.map((item) =>
                            item.id === selectedDrawnPanel.id ? { ...item, name: val } : item
                          )
                        );
                      }}
                      className="w-full h-8 px-2.5 bg-white border border-slate-200 rounded-lg text-xs"
                    />
                    <select
                      aria-label="Peran panel manual"
                      value={selectedDrawnPanel.role}
                      onChange={(e) => {
                        const role = e.target.value as PanelSemanticRole;
                        setDrawnPanels((prev) =>
                          prev.map((item) =>
                            item.id === selectedDrawnPanel.id ? { ...item, role } : item
                          )
                        );
                      }}
                      className="w-full h-8 px-2 bg-white border border-slate-200 rounded-lg text-xs"
                    >
                      {ROLE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-slate-100 flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={handleProcessEstimate}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {drawnPanels.length > 0
                        ? `Simpan ${drawnPanels.length} Panel & Proses`
                        : 'Proses Estimasi Dieline'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setStep('scale')}
                    className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 text-xs font-medium text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <CornerUpLeft className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Kembali ke Kalibrasi Skala</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
