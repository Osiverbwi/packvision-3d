import type {
  ArtworkCropRect,
  MaterialSpec,
  PanelArtworkConfig,
  PaperFinish,
} from '../types/packaging';

export interface ComputedArtworkDraw {
  srcX: number;
  srcY: number;
  srcW: number;
  srcH: number;
  destCenterX: number;
  destCenterY: number;
  destW: number;
  destH: number;
  rotationRad: number;
}

export function clampCropRect(rect: ArtworkCropRect): ArtworkCropRect {
  const x = Math.max(0, Math.min(0.95, rect.x));
  const y = Math.max(0, Math.min(0.95, rect.y));
  const width = Math.max(0.05, Math.min(1 - x, rect.width));
  const height = Math.max(0.05, Math.min(1 - y, rect.height));
  return {
    x: Number(x.toFixed(3)),
    y: Number(y.toFixed(3)),
    width: Number(width.toFixed(3)),
    height: Number(height.toFixed(3)),
  };
}

/**
 * Computes deterministic source crop and destination transform rectangles
 * in target canvas pixel coordinates.
 */
export function computeArtworkPlacement(
  targetW: number,
  targetH: number,
  imgW: number,
  imgH: number,
  art: PanelArtworkConfig
): ComputedArtworkDraw {
  const crop = clampCropRect(art.cropRect || { x: 0, y: 0, width: 1, height: 1 });
  const srcX = crop.x * imgW;
  const srcY = crop.y * imgH;
  const srcW = Math.max(1, crop.width * imgW);
  const srcH = Math.max(1, crop.height * imgH);

  const srcAspect = srcW / srcH;
  const dstAspect = targetW / Math.max(1, targetH);

  let baseW = targetW;
  let baseH = targetH;

  if (art.fitMode === 'cover') {
    if (srcAspect > dstAspect) {
      baseH = targetH;
      baseW = targetH * srcAspect;
    } else {
      baseW = targetW;
      baseH = targetW / srcAspect;
    }
  } else {
    // 'contain' or 'custom' base fit
    if (srcAspect > dstAspect) {
      baseW = targetW;
      baseH = targetW / srcAspect;
    } else {
      baseH = targetH;
      baseW = targetH * srcAspect;
    }
  }

  const safeScale = Math.max(0.1, Math.min(4, art.scale || 1));
  const destW = baseW * safeScale;
  const destH = baseH * safeScale;

  const destCenterX = targetW * (0.5 + (art.offsetX || 0) * 0.5);
  const destCenterY = targetH * (0.5 + (art.offsetY || 0) * 0.5);
  const rotationRad = ((art.rotationDeg || 0) * Math.PI) / 180;

  return {
    srcX,
    srcY,
    srcW,
    srcH,
    destCenterX,
    destCenterY,
    destW,
    destH,
    rotationRad,
  };
}

const loadedImageCache = new Map<string, Promise<HTMLImageElement>>();
const loadedImageSyncCache = new Map<string, HTMLImageElement>();

export function getLoadedImageSync(dataUrl: string): HTMLImageElement | null {
  return loadedImageSyncCache.get(dataUrl) ?? null;
}

export function loadImageCached(dataUrl: string): Promise<HTMLImageElement> {
  const syncImg = loadedImageSyncCache.get(dataUrl);
  if (syncImg) return Promise.resolve(syncImg);

  const existing = loadedImageCache.get(dataUrl);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      loadedImageSyncCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = (err) => {
      loadedImageCache.delete(dataUrl);
      loadedImageSyncCache.delete(dataUrl);
      reject(err);
    };
    img.src = dataUrl;
  });

  loadedImageCache.set(dataUrl, promise);
  return promise;
}

export function getPaperFinishParams(finish: PaperFinish, fallbackSpec: MaterialSpec) {
  switch (finish) {
    case 'glossy':
      return { roughness: 0.22, metalness: 0.08, grainOpacity: 0.015, corrugated: false };
    case 'matte':
      return { roughness: 0.68, metalness: 0.02, grainOpacity: 0.03, corrugated: false };
    case 'uncoated':
      return { roughness: 0.88, metalness: 0.01, grainOpacity: 0.055, corrugated: false };
    case 'kraft':
      return { roughness: 0.9, metalness: 0.01, grainOpacity: 0.07, corrugated: false };
    case 'corrugated':
      return {
        roughness: Math.max(0.82, fallbackSpec.roughness),
        metalness: fallbackSpec.metalness,
        grainOpacity: 0.055,
        corrugated: true,
      };
  }
}

export function paintPaperGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  grainOpacity: number,
  corrugated: boolean
): void {
  if (grainOpacity > 0) {
    const stepCount = Math.min(2200, Math.round((w * h) / 180));
    for (let i = 0; i < stepCount; i++) {
      // Deterministic pseudo-random distribution for consistent renders
      const px = ((i * 7919) % 10007) / 10007;
      const py = ((i * 104729) % 10009) / 10009;
      ctx.fillStyle =
        i % 2 === 0
          ? `rgba(255,255,255,${grainOpacity.toFixed(3)})`
          : `rgba(30,20,10,${grainOpacity.toFixed(3)})`;
      ctx.fillRect(px * w, py * h, 2 + (i % 3), 1);
    }
  }
  if (corrugated) {
    ctx.fillStyle = 'rgba(60,40,20,0.03)';
    for (let y = 0; y < h; y += 10) {
      ctx.fillRect(0, y, w, 2);
    }
  }
}

function drawPanelArtworkFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  art: PanelArtworkConfig | undefined,
  baseMaterialColor: string,
  paperFinish: PaperFinish,
  materialSpec: MaterialSpec,
  img: HTMLImageElement | null,
  uvSlice?: [number, number]
): void {
  const finishParams = getPaperFinishParams(paperFinish, materialSpec);
  const fillHex = art?.color || baseMaterialColor;

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = fillHex;
  ctx.fillRect(0, 0, w, h);

  if (art?.mode === 'image' && img) {
    // Support full-panel placement or horizontal half-slice (e.g., split gift bag gussets)
    const sliceStart = uvSlice ? uvSlice[0] : 0;
    const sliceSpan = uvSlice ? Math.max(0.1, uvSlice[1] - uvSlice[0]) : 1;
    const virtualW = w / sliceSpan;
    const draw = computeArtworkPlacement(
      virtualW,
      h,
      img.naturalWidth || img.width || virtualW,
      img.naturalHeight || img.height || h,
      art
    );

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.clip();
    ctx.translate(draw.destCenterX - sliceStart * virtualW, draw.destCenterY);
    ctx.rotate(draw.rotationRad);
    ctx.drawImage(
      img,
      draw.srcX,
      draw.srcY,
      draw.srcW,
      draw.srcH,
      -draw.destW / 2,
      -draw.destH / 2,
      draw.destW,
      draw.destH
    );
    ctx.restore();
  }

  paintPaperGrain(ctx, w, h, finishParams.grainOpacity, finishParams.corrugated);
}

/**
 * Renders panel artwork synchronously if the image is already cached in memory,
 * or returns false when an async image decode is required.
 */
export function renderPanelArtworkToCanvasSync(
  canvas: HTMLCanvasElement,
  art: PanelArtworkConfig | undefined,
  baseMaterialColor: string,
  paperFinish: PaperFinish,
  materialSpec: MaterialSpec,
  uvSlice?: [number, number]
): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return true;

  if (art?.mode === 'image' && art.imageDataUrl) {
    const cached = getLoadedImageSync(art.imageDataUrl);
    if (!cached) {
      return false;
    }
    drawPanelArtworkFrame(
      ctx,
      canvas.width,
      canvas.height,
      art,
      baseMaterialColor,
      paperFinish,
      materialSpec,
      cached,
      uvSlice
    );
    return true;
  }

  drawPanelArtworkFrame(
    ctx,
    canvas.width,
    canvas.height,
    art,
    baseMaterialColor,
    paperFinish,
    materialSpec,
    null,
    uvSlice
  );
  return true;
}

export async function renderPanelArtworkToCanvas(
  canvas: HTMLCanvasElement,
  art: PanelArtworkConfig | undefined,
  baseMaterialColor: string,
  paperFinish: PaperFinish,
  materialSpec: MaterialSpec,
  uvSlice?: [number, number]
): Promise<void> {
  if (
    renderPanelArtworkToCanvasSync(
      canvas,
      art,
      baseMaterialColor,
      paperFinish,
      materialSpec,
      uvSlice
    )
  ) {
    return;
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let img: HTMLImageElement | null = null;
  if (art?.mode === 'image' && art.imageDataUrl) {
    try {
      img = await loadImageCached(art.imageDataUrl);
    } catch {
      img = null;
    }
  }

  drawPanelArtworkFrame(
    ctx,
    canvas.width,
    canvas.height,
    art,
    baseMaterialColor,
    paperFinish,
    materialSpec,
    img,
    uvSlice
  );
}

/**
 * Generates a crisp sample vector-rendered PNG artwork data URL for testing panel artwork mapping.
 */
export function createSampleBrandArtworkDataUrl(
  panelLabel = 'PACKVISION',
  brandHex = '#1D4ED8'
): { dataUrl: string; width: number; height: number } {
  const w = 800;
  const h = 800;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, w, h);

    // Subtle botanical / geometric accent band
    ctx.fillStyle = brandHex;
    ctx.fillRect(0, 0, w, 170);

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.beginPath();
    ctx.arc(660, 85, 110, 0, Math.PI * 2);
    ctx.fill();

    // Central framing border
    ctx.strokeStyle = brandHex;
    ctx.lineWidth = 10;
    ctx.strokeRect(48, 48, w - 96, h - 96);

    // Brand typography
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 42px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('BOTANICAL STUDIO', w / 2, 102);

    ctx.fillStyle = '#0F172A';
    ctx.font = 'bold 64px sans-serif';
    ctx.fillText(panelLabel.toUpperCase().slice(0, 14), w / 2, 405);

    ctx.fillStyle = '#64748B';
    ctx.font = '500 28px sans-serif';
    ctx.fillText('PURE STRUCTURAL PACKAGING EDITION', w / 2, 465);

    // Minimalist icon emblem
    ctx.strokeStyle = brandHex;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(w / 2, 285, 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = brandHex;
    ctx.font = '600 24px monospace';
    ctx.fillText('NET WT. 250 ML · RECYCLABLE', w / 2, 680);
  }

  return {
    dataUrl: canvas.toDataURL('image/png'),
    width: w,
    height: h,
  };
}
