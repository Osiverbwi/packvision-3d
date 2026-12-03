import type {
  DielineGeometry,
  DielineLine,
  DielinePolygon,
  RawImportedDocument,
  RecognitionRuleConfig,
  RecognizedDielineResult,
  UnitSystem,
} from '../types/packaging';
import {
  DielineClassifier,
  buildDefaultRecognitionRules,
  classifyPrimitives,
  computeRecognitionConfidence,
} from './services/DielineClassifier';
import { DimensionExtractor, extractDielineDimensions } from './services/DimensionExtractor';
import {
  PanelDetector,
  applyPanelBoundaryCorrections,
  detectPanelRegions,
} from './services/PanelDetector';
import { pointsToSvgPath } from './services/geometryNormalize';

export {
  DielineClassifier,
  buildDefaultRecognitionRules,
  classifyPrimitives,
  computeRecognitionConfidence,
  PanelDetector,
  detectPanelRegions,
  applyPanelBoundaryCorrections,
  DimensionExtractor,
  extractDielineDimensions,
};

export function recognizeDieline(
  doc: RawImportedDocument,
  rules: RecognitionRuleConfig,
  unit: UnitSystem
): RecognizedDielineResult {
  const classified = classifyPrimitives(doc, rules);

  const cutPaths: DielinePolygon[] = [];
  const bleedPaths: DielinePolygon[] = [];
  const glueFlapPaths: DielinePolygon[] = [];
  const creaseLines: DielineLine[] = [];
  const holes: Array<{ cx: number; cy: number; r: number }> = [];

  for (const item of classified) {
    const p = item.primitive;
    if (item.role === 'ignore' || item.role === 'dimension') continue;

    if (p.kind === 'circle' && p.center && p.radius !== undefined) {
      if (item.role === 'cut') {
        holes.push({ cx: p.center.x, cy: p.center.y, r: p.radius });
      }
      continue;
    }

    if (item.role === 'crease') {
      for (let i = 0; i < p.points.length - 1; i++) {
        const a = p.points[i];
        const b = p.points[i + 1];
        creaseLines.push({
          id: `${p.id}-seg-${i}`,
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          layer: 'crease',
        });
      }
      if (p.closed && p.points.length >= 3) {
        const first = p.points[0];
        const last = p.points[p.points.length - 1];
        if (Math.hypot(first.x - last.x, first.y - last.y) > 0.2) {
          creaseLines.push({
            id: `${p.id}-seg-close`,
            x1: last.x,
            y1: last.y,
            x2: first.x,
            y2: first.y,
            layer: 'crease',
          });
        }
      }
    } else if (item.role === 'bleed') {
      bleedPaths.push({
        id: p.id,
        d: pointsToSvgPath(p.points, p.closed),
        layer: 'bleed',
        primitiveId: p.id,
      });
    } else if (item.role === 'glue_flap') {
      glueFlapPaths.push({
        id: p.id,
        d: pointsToSvgPath(p.points, p.closed),
        layer: 'glue_flap',
        primitiveId: p.id,
      });
    } else if (item.role === 'cut') {
      cutPaths.push({
        id: p.id,
        d: pointsToSvgPath(p.points, p.closed),
        layer: 'cut',
        primitiveId: p.id,
      });
    }
  }

  const panels = detectPanelRegions(classified, doc);
  const { inferredDimensionsMm, callouts } = extractDielineDimensions(doc, panels, unit);
  const { overallConfidence, confidenceLevel, confirmationReasons } =
    computeRecognitionConfidence(doc, classified, panels);

  const geometry: DielineGeometry = {
    templateId: 'imported',
    sheetWidthMm: doc.widthMm,
    sheetHeightMm: doc.heightMm,
    effectiveLengthMm: inferredDimensionsMm.length,
    effectiveWidthMm: inferredDimensionsMm.width,
    effectiveHeightMm: inferredDimensionsMm.height,
    bleedOffsetMm: 3,
    cutPaths,
    creaseLines,
    bleedPaths,
    glueFlapPaths,
    holes,
    dimensions: callouts,
    panels,
    sheetAreaCm2: Number(((doc.widthMm * doc.heightMm) / 100).toFixed(1)),
  };

  return {
    documentId: doc.id,
    classified,
    geometry,
    overallConfidence,
    confidenceLevel,
    confirmationReasons,
    stats: {
      cutCount: cutPaths.length + holes.length,
      creaseCount: classified.filter((c) => c.role === 'crease').length,
      bleedCount: bleedPaths.length,
      glueFlapCount: glueFlapPaths.length,
      panelBoundaryCount: panels.length,
      ignoredCount: classified.filter((c) => c.role === 'ignore').length,
    },
    inferredDimensionsMm,
  };
}
