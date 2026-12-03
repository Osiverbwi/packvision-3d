import * as pdfjsLib from 'pdfjs-dist';
import type {
  FileImportResult,
  RawPoint2D,
  RawVectorPrimitive,
} from '../../types/packaging';
import {
  PT_TO_MM,
  collectMeta,
  normalizeHexColor,
  normalizeToOrigin,
} from './geometryNormalize';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export function findPdfSignatureOffset(bytes: Uint8Array): number {
  const limit = Math.min(bytes.length - 5, 65536);
  for (let i = 0; i <= limit; i++) {
    if (
      bytes[i] === 0x25 && // %
      bytes[i + 1] === 0x50 && // P
      bytes[i + 2] === 0x44 && // D
      bytes[i + 3] === 0x46 && // F
      bytes[i + 4] === 0x2d // -
    ) {
      return i;
    }
  }
  return -1;
}

export function validatePdfSignature(bytes: Uint8Array): boolean {
  const offset = findPdfSignatureOffset(bytes);
  return offset >= 0 && offset < 1024;
}

function apply2DMatrix(m: number[], x: number, y: number): RawPoint2D {
  return {
    x: m[0] * x + m[2] * y + m[4],
    y: m[1] * x + m[3] * y + m[5],
  };
}

function mul2DMatrix(a: number[], b: number[]): number[] {
  return [
    a[0] * b[0] + a[2] * b[1],
    a[1] * b[0] + a[3] * b[1],
    a[0] * b[2] + a[2] * b[3],
    a[1] * b[2] + a[3] * b[3],
    a[0] * b[4] + a[2] * b[5] + a[4],
    a[1] * b[4] + a[3] * b[5] + a[5],
  ];
}

export async function parsePdfBytes(
  pdfBytes: Uint8Array,
  format: 'pdf' | 'ai',
  fileName: string,
  fileSizeBytes: number
): Promise<FileImportResult> {
  try {
    const loadingTask = pdfjsLib.getDocument({ data: pdfBytes });
    const pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.0 });
    const pageHeightPt = viewport.height;

    let rasterPreviewDataUrl: string | undefined;
    try {
      const renderScale = Math.min(2, 900 / Math.max(viewport.width, viewport.height, 1));
      const previewViewport = page.getViewport({ scale: renderScale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(previewViewport.width));
      canvas.height = Math.max(1, Math.round(previewViewport.height));
      const ctx = canvas.getContext('2d');
      if (ctx) {
        await page.render({ canvas, canvasContext: ctx, viewport: previewViewport }).promise;
        rasterPreviewDataUrl = canvas.toDataURL('image/png');
      }
    } catch {
      // Optional preview when running headless/non-canvas
    }

    const opList = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;

    interface GState {
      ctm: number[];
      strokeColor: string;
      isDashed: boolean;
      lineWidth: number;
      layerName: string;
    }

    const stack: GState[] = [];
    let state: GState = {
      ctm: [1, 0, 0, 1, 0, 0],
      strokeColor: '#1d4ed8',
      isDashed: false,
      lineWidth: 0.5,
      layerName: 'PDF Layer 1',
    };

    let pendingSubpaths: Array<{ pts: RawPoint2D[]; closed: boolean }> = [];
    const rawSourcePrimitives: RawVectorPrimitive[] = [];
    const primitives: RawVectorPrimitive[] = [];
    let counter = 1;

    const flushPending = () => {
      for (const sp of pendingSubpaths) {
        if (sp.pts.length < 2) continue;
        const pid = `pdf-p-${counter++}`;
        rawSourcePrimitives.push({
          id: pid,
          kind: 'polyline',
          points: sp.pts.map((pt) => ({ x: pt.x, y: pt.y })),
          closed: sp.closed,
          strokeColor: state.strokeColor,
          strokeWidthMm: state.lineWidth,
          isDashed: state.isDashed,
          layerName: state.layerName,
        });
        const mmPts = sp.pts.map((pt) => ({
          x: pt.x * PT_TO_MM,
          y: (pageHeightPt - pt.y) * PT_TO_MM,
        }));
        primitives.push({
          id: pid,
          kind: 'polyline',
          points: mmPts,
          closed: sp.closed,
          strokeColor: state.strokeColor,
          strokeWidthMm: state.lineWidth * PT_TO_MM,
          isDashed: state.isDashed,
          layerName: state.layerName,
        });
      }
      pendingSubpaths = [];
    };

    for (let i = 0; i < opList.fnArray.length; i++) {
      const fn = opList.fnArray[i];
      const args = opList.argsArray[i];

      if (fn === OPS.save) {
        stack.push({ ...state, ctm: [...state.ctm] });
      } else if (fn === OPS.restore) {
        const prev = stack.pop();
        if (prev) state = prev;
      } else if (fn === OPS.transform && Array.isArray(args) && args.length >= 6) {
        state.ctm = mul2DMatrix(state.ctm, args as number[]);
      } else if (fn === OPS.setLineWidth && typeof args?.[0] === 'number') {
        state.lineWidth = args[0];
      } else if (fn === OPS.setDash && Array.isArray(args)) {
        const dashArr = args[0];
        state.isDashed = Array.isArray(dashArr) && dashArr.length > 0;
      } else if (fn === OPS.setStrokeRGBColor && Array.isArray(args) && args.length >= 3) {
        if (typeof args[0] === 'string') {
          state.strokeColor = normalizeHexColor(args[0], state.strokeColor);
        } else {
          const mul = args[0] <= 1 && args[1] <= 1 && args[2] <= 1 ? 255 : 1;
          const r = Math.round(args[0] * mul);
          const g = Math.round(args[1] * mul);
          const b = Math.round(args[2] * mul);
          state.strokeColor = normalizeHexColor(`rgb(${r},${g},${b})`, state.strokeColor);
        }
      } else if (fn === OPS.setStrokeGray && typeof args?.[0] === 'number') {
        const v = Math.round(Math.max(0, Math.min(1, args[0])) * 255);
        state.strokeColor = normalizeHexColor(`rgb(${v},${v},${v})`, state.strokeColor);
      } else if (fn === OPS.beginMarkedContentProps && Array.isArray(args)) {
        const props = args[1];
        if (props && typeof props === 'object' && props.name) {
          state.layerName = String(props.name);
        }
      } else if (fn === OPS.constructPath && Array.isArray(args)) {
        const subOps = args[0] as number[] | undefined;
        const coords = args[1] as number[] | undefined;
        if (Array.isArray(subOps) && Array.isArray(coords)) {
          let cIdx = 0;
          let curr: { pts: RawPoint2D[]; closed: boolean } | null = null;
          for (const op of subOps) {
            if (op === OPS.moveTo) {
              if (curr && curr.pts.length >= 2) pendingSubpaths.push(curr);
              curr = {
                pts: [apply2DMatrix(state.ctm, coords[cIdx++], coords[cIdx++])],
                closed: false,
              };
            } else if (op === OPS.lineTo) {
              if (curr) curr.pts.push(apply2DMatrix(state.ctm, coords[cIdx++], coords[cIdx++]));
              else cIdx += 2;
            } else if (op === OPS.curveTo) {
              const p0 = curr?.pts[curr.pts.length - 1] ?? { x: 0, y: 0 };
              const c1 = apply2DMatrix(state.ctm, coords[cIdx++], coords[cIdx++]);
              const c2 = apply2DMatrix(state.ctm, coords[cIdx++], coords[cIdx++]);
              const p3 = apply2DMatrix(state.ctm, coords[cIdx++], coords[cIdx++]);
              if (curr) {
                for (let s = 1; s <= 6; s++) {
                  const t = s / 6;
                  const mt = 1 - t;
                  curr.pts.push({
                    x:
                      mt * mt * mt * p0.x +
                      3 * mt * mt * t * c1.x +
                      3 * mt * t * t * c2.x +
                      t * t * t * p3.x,
                    y:
                      mt * mt * mt * p0.y +
                      3 * mt * mt * t * c1.y +
                      3 * mt * t * t * c2.y +
                      t * t * t * p3.y,
                  });
                }
              }
            } else if (op === OPS.curveTo2 || op === OPS.curveTo3) {
              cIdx += 4;
            } else if (op === OPS.rectangle) {
              const rx = coords[cIdx++];
              const ry = coords[cIdx++];
              const rw = coords[cIdx++];
              const rh = coords[cIdx++];
              pendingSubpaths.push({
                pts: [
                  apply2DMatrix(state.ctm, rx, ry),
                  apply2DMatrix(state.ctm, rx + rw, ry),
                  apply2DMatrix(state.ctm, rx + rw, ry + rh),
                  apply2DMatrix(state.ctm, rx, ry + rh),
                  apply2DMatrix(state.ctm, rx, ry),
                ],
                closed: true,
              });
            } else if (op === OPS.closePath) {
              if (curr && curr.pts.length >= 2) {
                curr.closed = true;
                curr.pts.push({ ...curr.pts[0] });
              }
            }
          }
          if (curr && curr.pts.length >= 2) pendingSubpaths.push(curr);
        }
      } else if (
        fn === OPS.stroke ||
        fn === OPS.closeStroke ||
        fn === OPS.fillStroke ||
        fn === OPS.eoFillStroke ||
        fn === OPS.closeFillStroke ||
        fn === OPS.closeEOFillStroke
      ) {
        flushPending();
      } else if (fn === OPS.fill || fn === OPS.eoFill || fn === OPS.endPath) {
        pendingSubpaths = [];
      }
    }

    const normalized = normalizeToOrigin(primitives, PT_TO_MM);
    const meta = collectMeta(normalized.primitives);
    const warnings: string[] = [];

    if (normalized.primitives.length === 0) {
      warnings.push(
        'Tidak ditemukan garis stroke vektor terpisah pada PDF ini (kemungkinan berupa gambar raster di dalam PDF). Gunakan SVG vektor atau tandai panel secara manual.'
      );
    } else if (format === 'ai') {
      warnings.push(
        'File .ai dibaca melalui stream PDF-compatible. Periksa ulang ketepatan layer Cut, Crease, dan Bleed.'
      );
    }

    return {
      ok: true,
      document: {
        id: `doc-${Date.now()}`,
        fileName,
        fileSizeBytes,
        format,
        unitDetected: 'pt (72 dpi -> mm)',
        scaleToMmApplied: PT_TO_MM,
        widthMm: normalized.widthMm || viewport.width * PT_TO_MM,
        heightMm: normalized.heightMm || viewport.height * PT_TO_MM,
        primitives: normalized.primitives,
        sourceGeometry: {
          sourceUnit: 'pt',
          viewBox: [0, 0, viewport.width, viewport.height],
          groups: meta.detectedLayers,
          rawPrimitives: rawSourcePrimitives,
        },
        normalizedGeometry: normalized,
        detectedColors: meta.detectedColors,
        detectedLayers: meta.detectedLayers,
        rasterPreviewDataUrl,
        aiPdfCompatible: format === 'ai' ? true : undefined,
        pdfVectorStats: {
          extractedVectors: normalized.primitives.length,
          hasRasterPreview: Boolean(rasterPreviewDataUrl),
        },
        warnings,
      },
    };
  } catch (err) {
    return {
      ok: false,
      code: 'parse_error',
      fileName,
      fileSizeBytes,
      title: `Gagal membaca dokumen ${format.toUpperCase()}`,
      message:
        err instanceof Error
          ? err.message
          : 'Dokumen PDF/AI tidak dapat diproses. Pastikan file tidak terenkripsi password.',
    };
  }
}

export async function importPdfOrAiBytes(
  buf: Uint8Array,
  format: 'pdf' | 'ai',
  fileName: string,
  fileSizeBytes: number
): Promise<FileImportResult> {
  if (format === 'pdf') {
    if (!validatePdfSignature(buf)) {
      return {
        ok: false,
        code: 'invalid_content',
        fileName,
        fileSizeBytes,
        title: 'Header PDF tidak valid',
        message: 'Isi file tidak diawali tanda %PDF- yang valid meskipun berekstensi .pdf.',
      };
    }
    return parsePdfBytes(buf, 'pdf', fileName, fileSizeBytes);
  }

  const pdfOffset = findPdfSignatureOffset(buf);
  if (pdfOffset === -1) {
    return {
      ok: false,
      code: 'ai_incompatible',
      fileName,
      fileSizeBytes,
      title: 'File Adobe Illustrator (.ai) tidak memiliki stream PDF kompatibel',
      message:
        'File .ai ini disimpan tanpa opsi "Create PDF Compatible File", sehingga browser tidak dapat mengekstrak struktur vektornya secara langsung.',
      actionSteps: [
        'Buka file di Adobe Illustrator, lalu pilih File > Save As > SVG (*.svg) (Disarankan sebagai format utama).',
        'Atau pilih File > Save As > Adobe PDF (*.pdf).',
        'Jika ingin tetap memakai .ai, centang "Create PDF Compatible File" pada dialog Illustrator Options saat menyimpan.',
      ],
    };
  }
  const slicedPdf = pdfOffset > 0 ? buf.slice(pdfOffset) : buf;
  return parsePdfBytes(slicedPdf, 'ai', fileName, fileSizeBytes);
}

export const PdfImporter = {
  findPdfSignatureOffset,
  validatePdfSignature,
  parsePdfBytes,
  importPdfOrAiBytes,
};
