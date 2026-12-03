import type {
  ClassifiedPrimitive,
  PanelMappingConfig,
  PanelRegion,
  RawImportedDocument,
} from '../../types/packaging';
import { getPrimitiveBounds } from './geometryNormalize';

function clusterAxisValues(values: number[], toleranceMm = 2.5): number[] {
  if (values.length === 0) return [];
  const sorted = [...values].sort((a, b) => a - b);
  const clusters: number[][] = [[sorted[0]]];
  for (let i = 1; i < sorted.length; i++) {
    const lastCluster = clusters[clusters.length - 1];
    const avg = lastCluster.reduce((s, v) => s + v, 0) / lastCluster.length;
    if (Math.abs(sorted[i] - avg) <= toleranceMm) {
      lastCluster.push(sorted[i]);
    } else {
      clusters.push([sorted[i]]);
    }
  }
  return clusters.map((c) => Number((c.reduce((s, v) => s + v, 0) / c.length).toFixed(2)));
}

export function detectPanelRegions(
  classified: ClassifiedPrimitive[],
  doc: RawImportedDocument
): PanelRegion[] {
  // Preserve manually drawn & labeled panel boundaries from calibrated raster images
  if (doc.manualPanels && doc.manualPanels.length > 0) {
    return doc.manualPanels.map((p) => ({ ...p }));
  }

  const cuts = classified.filter((c) => c.role === 'cut');
  const creases = classified.filter((c) => c.role === 'crease');
  const glueFlaps = classified.filter((c) => c.role === 'glue_flap');

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const c of cuts) {
    const b = getPrimitiveBounds(c.primitive);
    minX = Math.min(minX, b.minX);
    minY = Math.min(minY, b.minY);
    maxX = Math.max(maxX, b.maxX);
    maxY = Math.max(maxY, b.maxY);
  }

  if (!Number.isFinite(minX)) {
    minX = 12;
    minY = 12;
    maxX = Math.max(40, doc.widthMm - 12);
    maxY = Math.max(40, doc.heightMm - 12);
  }

  const vAxes: number[] = [minX, maxX];
  const hAxes: number[] = [minY, maxY];

  for (const cr of creases) {
    const pts = cr.primitive.points;
    for (let i = 0; i < pts.length - 1; i++) {
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const dx = Math.abs(p2.x - p1.x);
      const dy = Math.abs(p2.y - p1.y);
      if (dx < 2 && dy > 8) {
        vAxes.push((p1.x + p2.x) / 2);
      } else if (dy < 2 && dx > 8) {
        hAxes.push((p1.y + p2.y) / 2);
      }
    }
  }

  const xs = clusterAxisValues(vAxes, 3.0).filter((x) => x >= minX - 1 && x <= maxX + 1);
  const ys = clusterAxisValues(hAxes, 3.0).filter((y) => y >= minY - 1 && y <= maxY + 1);

  const panels: PanelRegion[] = [];
  let idx = 1;

  for (let r = 0; r < ys.length - 1; r++) {
    for (let c = 0; c < xs.length - 1; c++) {
      const w = xs[c + 1] - xs[c];
      const h = ys[r + 1] - ys[r];
      if (w < 12 || h < 12) continue;
      const isThinEdge = w < 26 && (c === 0 || c === xs.length - 2);
      panels.push({
        id: `panel-${idx}`,
        name: isThinEdge ? `Glue/Tab ${idx}` : `Panel ${idx}`,
        role: isThinEdge ? 'glue_flap' : 'front',
        x: xs[c],
        y: ys[r],
        width: w,
        height: h,
      });
      idx++;
    }
  }

  glueFlaps.forEach((gf, i) => {
    const b = getPrimitiveBounds(gf.primitive);
    if (b.w > 2 && b.h > 5) {
      panels.push({
        id: `glue-panel-${i + 1}`,
        name: `Glue Flap ${i + 1}`,
        role: 'glue_flap',
        x: b.minX,
        y: b.minY,
        width: b.w,
        height: b.h,
      });
    }
  });

  return panels;
}

export function applyPanelBoundaryCorrections(
  panels: PanelRegion[],
  mappingConfig?: PanelMappingConfig
): PanelRegion[] {
  if (!mappingConfig) return panels;

  const removed = new Set(mappingConfig.removedPanelIds ?? []);
  const boundaryOverrides = mappingConfig.boundaryOverrides ?? {};
  const added = mappingConfig.addedPanels ?? [];

  const combined = [...panels, ...added];
  const seen = new Set<string>();
  const result: PanelRegion[] = [];

  for (const panel of combined) {
    if (removed.has(panel.id) || seen.has(panel.id)) continue;
    seen.add(panel.id);

    const b = boundaryOverrides[panel.id];
    const roleOverride = mappingConfig.overrides?.[panel.id]?.role;
    const nameOverride = mappingConfig.overrides?.[panel.id]?.name;

    result.push({
      ...panel,
      name: nameOverride ?? panel.name,
      role: roleOverride ?? panel.role,
      x: b?.x !== undefined && Number.isFinite(b.x) ? Number(b.x.toFixed(2)) : panel.x,
      y: b?.y !== undefined && Number.isFinite(b.y) ? Number(b.y.toFixed(2)) : panel.y,
      width:
        b?.width !== undefined && Number.isFinite(b.width)
          ? Math.max(5, Number(b.width.toFixed(2)))
          : panel.width,
      height:
        b?.height !== undefined && Number.isFinite(b.height)
          ? Math.max(5, Number(b.height.toFixed(2)))
          : panel.height,
    });
  }

  return result;
}

export const PanelDetector = {
  detectPanelRegions,
  applyPanelBoundaryCorrections,
};
