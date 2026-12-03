import type {
  ImportFileFormat,
  PanelRegion,
  RawImportedDocument,
  RawPoint2D,
  RawVectorPrimitive,
} from '../types/packaging';

export type QuadCornersNorm = [RawPoint2D, RawPoint2D, RawPoint2D, RawPoint2D]; // TL, TR, BR, BL

export const DEFAULT_QUAD_CORNERS: QuadCornersNorm = [
  { x: 0.06, y: 0.08 },
  { x: 0.94, y: 0.08 },
  { x: 0.94, y: 0.92 },
  { x: 0.06, y: 0.92 },
];

export interface RectifiedImageResult {
  dataUrl: string;
  width: number;
  height: number;
  imageData: ImageData;
  perspectiveCorrected: boolean;
}

/**
 * Solves an 8x8 linear system Ax = b via Gaussian elimination with partial pivoting.
 */
function solve8x8(A: number[][], b: number[]): number[] {
  const n = 8;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxVal) {
        maxVal = v;
        pivotRow = r;
      }
    }
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    if (Math.abs(pivot) < 1e-10) continue;

    for (let r = col + 1; r < n; r++) {
      const factor = M[r][col] / pivot;
      for (let c = col; c <= n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  const x = new Array<number>(n).fill(0);
  for (let r = n - 1; r >= 0; r--) {
    let sum = M[r][n];
    for (let c = r + 1; c < n; c++) {
      sum -= M[r][c] * x[c];
    }
    x[r] = Math.abs(M[r][r]) < 1e-10 ? 0 : sum / M[r][r];
  }
  return x;
}

/**
 * Computes projective homography mapping 4 destination points -> 4 source points.
 */
function computeHomography(
  fromPts: [RawPoint2D, RawPoint2D, RawPoint2D, RawPoint2D],
  toPts: [RawPoint2D, RawPoint2D, RawPoint2D, RawPoint2D]
): number[] {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const sx = fromPts[i].x;
    const sy = fromPts[i].y;
    const tx = toPts[i].x;
    const ty = toPts[i].y;

    A.push([sx, sy, 1, 0, 0, 0, -tx * sx, -tx * sy]);
    b.push(tx);

    A.push([0, 0, 0, sx, sy, 1, -ty * sx, -ty * sy]);
    b.push(ty);
  }

  const h = solve8x8(A, b);
  return [...h, 1];
}

function isNearDefaultCorners(corners: QuadCornersNorm): boolean {
  const eps = 0.008;
  return corners.every((c, i) => {
    const d = DEFAULT_QUAD_CORNERS[i];
    return Math.abs(c.x - d.x) < eps && Math.abs(c.y - d.y) < eps;
  });
}

/**
 * Applies 4-corner perspective rectification (homography warp + bilinear sampling)
 * so a skewed packaging photo becomes a flat orthographic view ready for scale measurement.
 */
export function rectifyImagePerspective(
  img: HTMLImageElement,
  cornersNorm: QuadCornersNorm,
  maxOutputDim = 640
): RectifiedImageResult {
  const srcW = Math.max(1, img.naturalWidth || img.width);
  const srcH = Math.max(1, img.naturalHeight || img.height);

  // Downsample huge phone photos before warping for instant UI responsiveness
  const preScale = Math.min(1, 1280 / Math.max(srcW, srcH));
  const workW = Math.max(16, Math.round(srcW * preScale));
  const workH = Math.max(16, Math.round(srcH * preScale));

  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = workW;
  srcCanvas.height = workH;
  const srcCtx = srcCanvas.getContext('2d');
  if (!srcCtx) {
    throw new Error('Canvas 2D context tidak tersedia untuk memproses foto.');
  }
  srcCtx.drawImage(img, 0, 0, workW, workH);
  const srcData = srcCtx.getImageData(0, 0, workW, workH).data;

  const srcPts: [RawPoint2D, RawPoint2D, RawPoint2D, RawPoint2D] = [
    { x: cornersNorm[0].x * workW, y: cornersNorm[0].y * workH },
    { x: cornersNorm[1].x * workW, y: cornersNorm[1].y * workH },
    { x: cornersNorm[2].x * workW, y: cornersNorm[2].y * workH },
    { x: cornersNorm[3].x * workW, y: cornersNorm[3].y * workH },
  ];

  const topW = Math.hypot(srcPts[1].x - srcPts[0].x, srcPts[1].y - srcPts[0].y);
  const botW = Math.hypot(srcPts[2].x - srcPts[3].x, srcPts[2].y - srcPts[3].y);
  const leftH = Math.hypot(srcPts[3].x - srcPts[0].x, srcPts[3].y - srcPts[0].y);
  const rightH = Math.hypot(srcPts[2].x - srcPts[1].x, srcPts[2].y - srcPts[1].y);

  const avgW = Math.max(20, (topW + botW) / 2);
  const avgH = Math.max(20, (leftH + rightH) / 2);
  const aspect = avgW / avgH;

  let dstW: number;
  let dstH: number;
  if (aspect >= 1) {
    dstW = maxOutputDim;
    dstH = Math.max(80, Math.round(maxOutputDim / aspect));
  } else {
    dstH = maxOutputDim;
    dstW = Math.max(80, Math.round(maxOutputDim * aspect));
  }

  const dstPts: [RawPoint2D, RawPoint2D, RawPoint2D, RawPoint2D] = [
    { x: 0, y: 0 },
    { x: dstW - 1, y: 0 },
    { x: dstW - 1, y: dstH - 1 },
    { x: 0, y: dstH - 1 },
  ];

  const H = computeHomography(dstPts, srcPts);

  const dstCanvas = document.createElement('canvas');
  dstCanvas.width = dstW;
  dstCanvas.height = dstH;
  const dstCtx = dstCanvas.getContext('2d')!;
  const dstImg = dstCtx.createImageData(dstW, dstH);
  const dst = dstImg.data;

  for (let y = 0; y < dstH; y++) {
    for (let x = 0; x < dstW; x++) {
      const denom = H[6] * x + H[7] * y + H[8];
      const sx = (H[0] * x + H[1] * y + H[2]) / (denom || 1e-6);
      const sy = (H[3] * x + H[4] * y + H[5]) / (denom || 1e-6);

      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      const dx = sx - x0;
      const dy = sy - y0;

      const outIdx = (y * dstW + x) * 4;
      if (x0 < 0 || y0 < 0 || x0 >= workW - 1 || y0 >= workH - 1) {
        const cx = Math.max(0, Math.min(workW - 1, Math.round(sx)));
        const cy = Math.max(0, Math.min(workH - 1, Math.round(sy)));
        const cIdx = (cy * workW + cx) * 4;
        dst[outIdx] = srcData[cIdx];
        dst[outIdx + 1] = srcData[cIdx + 1];
        dst[outIdx + 2] = srcData[cIdx + 2];
        dst[outIdx + 3] = 255;
        continue;
      }

      const i00 = (y0 * workW + x0) * 4;
      const i10 = (y0 * workW + (x0 + 1)) * 4;
      const i01 = ((y0 + 1) * workW + x0) * 4;
      const i11 = ((y0 + 1) * workW + (x0 + 1)) * 4;

      const w00 = (1 - dx) * (1 - dy);
      const w10 = dx * (1 - dy);
      const w01 = (1 - dx) * dy;
      const w11 = dx * dy;

      dst[outIdx] = Math.round(
        srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11
      );
      dst[outIdx + 1] = Math.round(
        srcData[i00 + 1] * w00 +
          srcData[i10 + 1] * w10 +
          srcData[i01 + 1] * w01 +
          srcData[i11 + 1] * w11
      );
      dst[outIdx + 2] = Math.round(
        srcData[i00 + 2] * w00 +
          srcData[i10 + 2] * w10 +
          srcData[i01 + 2] * w01 +
          srcData[i11 + 2] * w11
      );
      dst[outIdx + 3] = 255;
    }
  }

  dstCtx.putImageData(dstImg, 0, 0);

  return {
    dataUrl: dstCanvas.toDataURL('image/png'),
    width: dstW,
    height: dstH,
    imageData: dstImg,
    perspectiveCorrected: !isNearDefaultCorners(cornersNorm),
  };
}

function findProjectionPeaks(
  profile: Float32Array,
  startIdx: number,
  endIdx: number,
  threshold: number,
  minSpacingPx: number
): number[] {
  const peaks: Array<{ idx: number; val: number }> = [];
  for (let i = startIdx; i <= endIdx; i++) {
    const v = profile[i];
    if (v >= threshold && v >= profile[i - 1] && v >= profile[i + 1]) {
      peaks.push({ idx: i, val: v });
    }
  }
  peaks.sort((a, b) => b.val - a.val);

  const accepted: number[] = [];
  for (const p of peaks) {
    if (accepted.every((a) => Math.abs(a - p.idx) >= minSpacingPx)) {
      accepted.push(p.idx);
    }
  }
  return accepted.sort((a, b) => a - b);
}

/**
 * Runs local Computer Vision (Sobel edge + axis projection) on the perspective-rectified
 * image and converts coordinates into physical millimeters using the user's calibrated reference line.
 */
export function buildEstimatedDielineFromRectifiedPhoto(params: {
  rectified: RectifiedImageResult;
  originalPhotoDataUrl: string;
  fileName: string;
  fileSizeBytes: number;
  format: ImportFileFormat;
  refStartNorm: RawPoint2D;
  refEndNorm: RawPoint2D;
  referenceLengthMm: number;
  edgeSensitivity: number; // 0.15 .. 0.85
  manualPanels?: PanelRegion[];
}): RawImportedDocument {
  const {
    rectified,
    originalPhotoDataUrl,
    fileName,
    fileSizeBytes,
    format,
    refStartNorm,
    refEndNorm,
    referenceLengthMm,
    edgeSensitivity,
    manualPanels,
  } = params;

  const { width: w, height: h, imageData } = rectified;
  const data = imageData.data;

  // 1. Physical scale calibration from reference line
  const refDx = (refEndNorm.x - refStartNorm.x) * w;
  const refDy = (refEndNorm.y - refStartNorm.y) * h;
  const refPixelDist = Math.max(12, Math.hypot(refDx, refDy));
  const mmPerPx = Math.max(0.05, Math.min(10, referenceLengthMm / refPixelDist));

  // 2. Grayscale luminance + Sobel gradient magnitude
  const luma = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const p = i * 4;
    luma[i] = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
  }

  const gxArr = new Float32Array(w * h);
  const gyArr = new Float32Array(w * h);
  const gradMag = new Float32Array(w * h);

  let maxGrad = 1;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const tl = luma[(y - 1) * w + (x - 1)];
      const tc = luma[(y - 1) * w + x];
      const tr = luma[(y - 1) * w + (x + 1)];
      const ml = luma[y * w + (x - 1)];
      const mr = luma[y * w + (x + 1)];
      const bl = luma[(y + 1) * w + (x - 1)];
      const bc = luma[(y + 1) * w + x];
      const br = luma[(y + 1) * w + (x + 1)];

      const gx = Math.abs(-tl + tr - 2 * ml + 2 * mr - bl + br);
      const gy = Math.abs(-tl - 2 * tc - tr + bl + 2 * bc + br);
      const mag = gx + gy;

      const idx = y * w + x;
      gxArr[idx] = gx;
      gyArr[idx] = gy;
      gradMag[idx] = mag;
      if (mag > maxGrad) maxGrad = mag;
    }
  }

  // 3. Detect active dieline bounding box inside rectified image
  const edgeGate = maxGrad * Math.max(0.08, 0.24 - edgeSensitivity * 0.14);
  let minX = w;
  let minY = h;
  let maxX = 0;
  let maxY = 0;
  let hits = 0;

  for (let y = 4; y < h - 4; y++) {
    for (let x = 4; x < w - 4; x++) {
      if (gradMag[y * w + x] >= edgeGate) {
        minX = Math.min(minX, x);
        minY = Math.min(minY, y);
        maxX = Math.max(maxX, x);
        maxY = Math.max(maxY, y);
        hits++;
      }
    }
  }

  if (hits < 25 || maxX - minX < 24 || maxY - minY < 24) {
    minX = Math.round(w * 0.06);
    minY = Math.round(h * 0.06);
    maxX = Math.round(w * 0.94);
    maxY = Math.round(h * 0.94);
  }

  // 4. Vertical & Horizontal gradient projection inside bounding box to infer Crease lines
  const projX = new Float32Array(w);
  const projY = new Float32Array(h);
  const boxH = Math.max(1, maxY - minY);
  const boxW = Math.max(1, maxX - minX);

  for (let x = minX + 12; x <= maxX - 12; x++) {
    let sum = 0;
    for (let y = minY; y <= maxY; y++) {
      sum += gxArr[y * w + x];
    }
    projX[x] = sum / boxH;
  }

  for (let y = minY + 12; y <= maxY - 12; y++) {
    let sum = 0;
    for (let x = minX; x <= maxX; x++) {
      sum += gyArr[y * w + x];
    }
    projY[y] = sum / boxW;
  }

  let peakMaxX = 0;
  for (let x = minX + 12; x <= maxX - 12; x++) peakMaxX = Math.max(peakMaxX, projX[x]);
  let peakMaxY = 0;
  for (let y = minY + 12; y <= maxY - 12; y++) peakMaxY = Math.max(peakMaxY, projY[y]);

  const ratioThresh = 0.72 - edgeSensitivity * 0.42;
  const vCreasesPx =
    peakMaxX > 12
      ? findProjectionPeaks(
          projX,
          minX + 14,
          maxX - 14,
          peakMaxX * ratioThresh,
          Math.max(18, Math.round(boxW * 0.12))
        ).slice(0, 4)
      : [];
  const hCreasesPx =
    peakMaxY > 12
      ? findProjectionPeaks(
          projY,
          minY + 14,
          maxY - 14,
          peakMaxY * ratioThresh,
          Math.max(18, Math.round(boxH * 0.12))
        ).slice(0, 4)
      : [];

  // Fallback symmetric creases if photo is low-contrast so user still gets a 3D foldable grid to verify
  if (vCreasesPx.length === 0) {
    vCreasesPx.push(Math.round(minX + boxW * 0.25), Math.round(minX + boxW * 0.75));
  }
  if (hCreasesPx.length === 0) {
    hCreasesPx.push(Math.round(minY + boxH * 0.25), Math.round(minY + boxH * 0.75));
  }

  const padMm = 12;
  const ox = padMm;
  const oy = padMm;

  const x1 = ox + minX * mmPerPx;
  const y1 = oy + minY * mmPerPx;
  const x2 = ox + maxX * mmPerPx;
  const y2 = oy + maxY * mmPerPx;

  const primitives: RawVectorPrimitive[] = [
    {
      id: 'photo-cut-outer',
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
      layerName: 'Photo_Cut_Estimate',
    },
  ];

  vCreasesPx.forEach((cxPx, idx) => {
    const cxMm = ox + cxPx * mmPerPx;
    primitives.push({
      id: `photo-crease-v-${idx + 1}`,
      kind: 'polyline',
      points: [
        { x: cxMm, y: y1 },
        { x: cxMm, y: y2 },
      ],
      closed: false,
      strokeColor: '#dc2626',
      strokeWidthMm: 0.4,
      isDashed: true,
      layerName: 'Photo_Crease_Estimate',
    });
  });

  hCreasesPx.forEach((cyPx, idx) => {
    const cyMm = oy + cyPx * mmPerPx;
    primitives.push({
      id: `photo-crease-h-${idx + 1}`,
      kind: 'polyline',
      points: [
        { x: x1, y: cyMm },
        { x: x2, y: cyMm },
      ],
      closed: false,
      strokeColor: '#dc2626',
      strokeWidthMm: 0.4,
      isDashed: true,
      layerName: 'Photo_Crease_Estimate',
    });
  });

  const sheetWidthMm = Number((w * mmPerPx + padMm * 2).toFixed(1));
  const sheetHeightMm = Number((h * mmPerPx + padMm * 2).toFixed(1));

  const normalizedManualPanels: PanelRegion[] | undefined =
    manualPanels && manualPanels.length > 0
      ? manualPanels.map((p) => ({
          ...p,
          x: Number((ox + p.x).toFixed(2)),
          y: Number((oy + p.y).toFixed(2)),
          width: Math.max(5, Number(p.width.toFixed(2))),
          height: Math.max(5, Number(p.height.toFixed(2))),
        }))
      : undefined;

  return {
    id: `photo-${Date.now()}`,
    fileName,
    fileSizeBytes,
    format,
    unitDetected: `Estimasi Foto · Skala Ref ${referenceLengthMm.toFixed(0)} mm`,
    scaleToMmApplied: mmPerPx,
    widthMm: sheetWidthMm,
    heightMm: sheetHeightMm,
    primitives,
    detectedColors: ['#1d4ed8', '#dc2626'],
    detectedLayers: ['Photo_Cut_Estimate', 'Photo_Crease_Estimate'],
    rasterPreviewDataUrl: rectified.dataUrl,
    originalPhotoDataUrl,
    isPhotoEstimate: true,
    photoCalibration: {
      referenceLengthMm,
      mmPerPixel: mmPerPx,
      perspectiveCorrected: rectified.perspectiveCorrected,
      edgeSensitivity,
    },
    manualPanels: normalizedManualPanels,
    warnings: [
      normalizedManualPanels
        ? `Kalibrasi raster memakai ${normalizedManualPanels.length} panel manual yang digambar pengguna. Periksa ukuran fisik sebelum produksi.`
        : 'Hasil Image-to-Dieline berstatus ESTIMASI. Periksa dimensi fisik, garis lipatan, dan pemetaan panel lalu tekan "Konfirmasi & Verifikasi".',
    ],
  };
}

/**
 * Generates a synthetic photographed packaging dieline image (with slight perspective tilt)
 * so users can test perspective correction & physical scale calibration immediately.
 */
export function createSamplePhotoDielineFile(): Promise<File> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    canvas.width = 760;
    canvas.height = 540;
    const ctx = canvas.getContext('2d')!;

    // Warm tabletop gradient background
    const bg = ctx.createLinearGradient(0, 0, 760, 540);
    bg.addColorStop(0, '#e2ddd5');
    bg.addColorStop(1, '#cfc6b8');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 760, 540);

    // Perspective-skewed white carton sheet (trapezoid)
    const tl = { x: 110, y: 78 };
    const tr = { x: 650, y: 58 };
    const br = { x: 695, y: 472 };
    const bl = { x: 74, y: 454 };

    ctx.save();
    ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#fbfbfa';
    ctx.beginPath();
    ctx.moveTo(tl.x, tl.y);
    ctx.lineTo(tr.x, tr.y);
    ctx.lineTo(br.x, br.y);
    ctx.lineTo(bl.x, bl.y);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Helper bilinear point inside quad
    const quadPt = (u: number, v: number) => ({
      x: (1 - u) * (1 - v) * tl.x + u * (1 - v) * tr.x + u * v * br.x + (1 - u) * v * bl.x,
      y: (1 - u) * (1 - v) * tl.y + u * (1 - v) * tr.y + u * v * br.y + (1 - u) * v * bl.y,
    });

    // Outer Cut border inside sheet
    const cTL = quadPt(0.08, 0.08);
    const cTR = quadPt(0.92, 0.08);
    const cBR = quadPt(0.92, 0.92);
    const cBL = quadPt(0.08, 0.92);

    ctx.strokeStyle = '#1e3a8a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cTL.x, cTL.y);
    ctx.lineTo(cTR.x, cTR.y);
    ctx.lineTo(cBR.x, cBR.y);
    ctx.lineTo(cBL.x, cBL.y);
    ctx.closePath();
    ctx.stroke();

    // Internal crease lines (2 vertical, 2 horizontal)
    ctx.strokeStyle = '#b91c1c';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([10, 6]);
    for (const u of [0.28, 0.72]) {
      const p1 = quadPt(u, 0.08);
      const p2 = quadPt(u, 0.92);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    for (const v of [0.27, 0.73]) {
      const p1 = quadPt(0.08, v);
      const p2 = quadPt(0.92, v);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Printed reference text on center panel
    const center = quadPt(0.5, 0.5);
    ctx.fillStyle = '#334155';
    ctx.font = 'bold 18px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('L = 316 mm × W = 216 mm', center.x, center.y);

    canvas.toBlob((blob) => {
      const file = new File([blob || new Blob()], 'contoh-foto-kemasan-miring.png', {
        type: 'image/png',
      });
      resolve(file);
    }, 'image/png');
  });
}
