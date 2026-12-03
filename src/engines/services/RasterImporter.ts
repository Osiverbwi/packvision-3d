import type {
  FileImportResult,
  RawVectorPrimitive,
} from '../../types/packaging';
import { collectMeta, normalizeToOrigin } from './geometryNormalize';

export function validateRasterSignature(
  bytes: Uint8Array,
  expected: 'png' | 'jpg'
): boolean {
  if (expected === 'png') {
    return (
      bytes.length >= 8 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

export async function parseRasterImage(
  file: File,
  format: 'png' | 'jpg'
): Promise<FileImportResult> {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onload = () => {
        const targetWidthMm = 297;
        const aspect = img.height / Math.max(1, img.width);
        const targetHeightMm = targetWidthMm * aspect;

        const w = Math.min(240, img.width);
        const h = Math.max(1, Math.round(w * aspect));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');

        let minX = w;
        let minY = h;
        let maxX = 0;
        let maxY = 0;

        if (ctx) {
          ctx.drawImage(img, 0, 0, w, h);
          const { data } = ctx.getImageData(0, 0, w, h);
          for (let y = 1; y < h - 1; y++) {
            for (let x = 1; x < w - 1; x++) {
              const idx = (y * w + x) * 4;
              const luma = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
              const rightIdx = (y * w + (x + 1)) * 4;
              const lumaR =
                0.299 * data[rightIdx] + 0.587 * data[rightIdx + 1] + 0.114 * data[rightIdx + 2];
              if (Math.abs(luma - lumaR) > 28 || luma < 220) {
                minX = Math.min(minX, x);
                minY = Math.min(minY, y);
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
              }
            }
          }
        }

        if (maxX <= minX || maxY <= minY) {
          minX = Math.round(w * 0.08);
          minY = Math.round(h * 0.08);
          maxX = Math.round(w * 0.92);
          maxY = Math.round(h * 0.92);
        }

        const scaleX = targetWidthMm / w;
        const scaleY = targetHeightMm / h;

        const x1 = minX * scaleX;
        const y1 = minY * scaleY;
        const x2 = maxX * scaleX;
        const y2 = maxY * scaleY;

        const primitives: RawVectorPrimitive[] = [
          {
            id: 'raster-outer-cut',
            kind: 'polyline',
            points: [
              { x: x1, y: y1 },
              { x: x2, y: y1 },
              { x: x2, y: y2 },
              { x: x1, y: y2 },
              { x: x1, y: y1 },
            ],
            closed: true,
            strokeColor: '#1d4ed8',
            strokeWidthMm: 0.5,
            isDashed: false,
            layerName: 'Raster_Outer_Bounds',
          },
          {
            id: 'raster-crease-v1',
            kind: 'polyline',
            points: [
              { x: x1 + (x2 - x1) * 0.25, y: y1 },
              { x: x1 + (x2 - x1) * 0.25, y: y2 },
            ],
            closed: false,
            strokeColor: '#dc2626',
            strokeWidthMm: 0.4,
            isDashed: true,
            layerName: 'Raster_Inferred_Crease',
          },
          {
            id: 'raster-crease-v2',
            kind: 'polyline',
            points: [
              { x: x1 + (x2 - x1) * 0.75, y: y1 },
              { x: x1 + (x2 - x1) * 0.75, y: y2 },
            ],
            closed: false,
            strokeColor: '#dc2626',
            strokeWidthMm: 0.4,
            isDashed: true,
            layerName: 'Raster_Inferred_Crease',
          },
        ];

        const normalized = normalizeToOrigin(primitives, scaleX);
        const meta = collectMeta(normalized.primitives);

        resolve({
          ok: true,
          document: {
            id: `doc-${Date.now()}`,
            fileName: file.name,
            fileSizeBytes: file.size,
            format,
            unitDetected: `Raster ${img.width}×${img.height} px (kalibrasi ${targetWidthMm} mm)`,
            scaleToMmApplied: scaleX,
            widthMm: normalized.widthMm,
            heightMm: normalized.heightMm,
            primitives: normalized.primitives,
            normalizedGeometry: normalized,
            detectedColors: meta.detectedColors,
            detectedLayers: meta.detectedLayers,
            rasterPreviewDataUrl: dataUrl,
            originalPhotoDataUrl: dataUrl,
            isPhotoEstimate: true,
            warnings: [
              'Foto/gambar raster (PNG/JPG) berstatus ESTIMASI. Lakukan kalibrasi skala serta gambar/label panel secara manual.',
            ],
          },
        });
      };
      img.onerror = () => {
        resolve({
          ok: false,
          code: 'parse_error',
          fileName: file.name,
          fileSizeBytes: file.size,
          title: 'Gagal memuat gambar',
          message: 'File gambar rusak atau tidak dapat didekode oleh browser.',
        });
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const RasterImporter = {
  validateSignature: validateRasterSignature,
  parseRasterImage,
};
