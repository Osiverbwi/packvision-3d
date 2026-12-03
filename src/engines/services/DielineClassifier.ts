import type {
  ClassifiedPrimitive,
  DielineRole,
  PanelRegion,
  RawImportedDocument,
  RecognitionRuleConfig,
} from '../../types/packaging';
import { getPrimitiveBounds } from './geometryNormalize';

function inferRoleFromLayerName(layerName: string): DielineRole | null {
  const n = layerName.toLowerCase();
  if (/bleed|lebihan|margin/.test(n)) return 'bleed';
  if (/glue|lem|perekat|seam/.test(n)) return 'glue_flap';
  if (/crease|fold|score|lipat|tekuk/.test(n)) return 'crease';
  if (/cut|die|potong|trim|knife/.test(n)) return 'cut';
  if (/dim|ukuran|guide|note|text/.test(n)) return 'dimension';
  return null;
}

function inferRoleFromColorHint(hex: string): DielineRole | null {
  const c = hex.toLowerCase();
  // Green family -> Bleed
  if (c === '#16a34a' || c === '#10b981' || c === '#22c55e' || c === '#00ff00') return 'bleed';
  // Red / Cyan -> Crease
  if (
    c === '#dc2626' ||
    c === '#ef4444' ||
    c === '#ff0000' ||
    c === '#06b6d4' ||
    c === '#00ffff'
  ) {
    return 'crease';
  }
  // Amber / Orange -> Glue Flap
  if (c === '#f59e0b' || c === '#f97316' || c === '#eab308') return 'glue_flap';
  // Blue / Magenta -> Cut
  if (
    c === '#1d4ed8' ||
    c === '#2563eb' ||
    c === '#0000ff' ||
    c === '#ec4899' ||
    c === '#d946ef' ||
    c === '#ff00ff'
  ) {
    return 'cut';
  }
  return null;
}

/**
 * Generates initial multi-signal recognition rules inspected from the uploaded document.
 * Never assumes universal color conventions: users can override any color, layer,
 * stroke style, or individual line mapping.
 */
export function buildDefaultRecognitionRules(doc: RawImportedDocument): RecognitionRuleConfig {
  const colorMappings: Record<string, DielineRole> = {};
  const layerMappings: Record<string, DielineRole> = {};

  for (const layer of doc.detectedLayers) {
    const inferred = inferRoleFromLayerName(layer);
    if (inferred) {
      layerMappings[layer] = inferred;
    }
  }

  for (const color of doc.detectedColors) {
    const matching = doc.primitives.filter((p) => p.strokeColor === color);
    const dashedRatio =
      matching.length > 0 ? matching.filter((p) => p.isDashed).length / matching.length : 0;

    if (dashedRatio >= 0.6) {
      colorMappings[color] = 'crease';
    } else {
      const hint = inferRoleFromColorHint(color);
      if (hint) colorMappings[color] = hint;
    }
  }

  return {
    colorMappings,
    layerMappings,
    treatDashedAsCrease: true,
    autoDetectGlueFlap: true,
    autoDetectBleedOuter: true,
    manualOverrides: {},
  };
}

export function classifyPrimitives(
  doc: RawImportedDocument,
  rules: RecognitionRuleConfig
): ClassifiedPrimitive[] {
  const docArea = Math.max(1, doc.widthMm * doc.heightMm);
  const classified: ClassifiedPrimitive[] = [];

  for (const p of doc.primitives) {
    const bounds = getPrimitiveBounds(p);
    let role: DielineRole = 'cut';
    let matchedBy: ClassifiedPrimitive['matchedBy'] = 'default';
    let confidence = 0.55;

    // 1. Highest priority: Manual user override
    if (rules.manualOverrides[p.id]) {
      role = rules.manualOverrides[p.id];
      matchedBy = 'manual';
      confidence = 1.0;
    }
    // 2. Layer name rule
    else if (rules.layerMappings[p.layerName]) {
      role = rules.layerMappings[p.layerName];
      matchedBy = 'layer';
      confidence = 0.94;
    }
    // 3. Color palette mapping rule
    else if (rules.colorMappings[p.strokeColor]) {
      role = rules.colorMappings[p.strokeColor];
      matchedBy = 'color';
      confidence = 0.9;
    }
    // 4. Stroke style rule (dashed -> crease)
    else if (rules.treatDashedAsCrease && p.isDashed) {
      role = 'crease';
      matchedBy = 'stroke_style';
      confidence = 0.88;
    }
    // 5. Structural geometry heuristics (fallback when colors/layers are uniform)
    else {
      const area = bounds.w * bounds.h;
      const areaRatio = area / docArea;
      const isOuterRect =
        p.closed &&
        p.points.length <= 6 &&
        areaRatio > 0.72 &&
        doc.primitives.length > 3;

      const isNarrowPerimeterTab =
        rules.autoDetectGlueFlap &&
        p.closed &&
        areaRatio < 0.12 &&
        (bounds.w < 26 || bounds.h < 26) &&
        (bounds.minX < 28 || bounds.maxX > doc.widthMm - 28);

      if (rules.autoDetectBleedOuter && isOuterRect) {
        role = 'bleed';
        matchedBy = 'geometry_heuristic';
        confidence = 0.72;
      } else if (isNarrowPerimeterTab) {
        role = 'glue_flap';
        matchedBy = 'geometry_heuristic';
        confidence = 0.68;
      } else if (p.kind === 'circle' && (p.radius ?? 0) < 12) {
        role = 'cut';
        matchedBy = 'geometry_heuristic';
        confidence = 0.82;
      } else if (!p.closed && p.points.length <= 4) {
        role = 'crease';
        matchedBy = 'geometry_heuristic';
        confidence = 0.66;
      } else {
        role = 'cut';
        matchedBy = 'default';
        confidence = 0.56;
      }
    }

    classified.push({ primitive: p, role, matchedBy, confidence });
  }

  return classified;
}

export function computeRecognitionConfidence(
  doc: RawImportedDocument,
  classified: ClassifiedPrimitive[],
  panels: PanelRegion[]
): {
  overallConfidence: number;
  confidenceLevel: 'high' | 'medium' | 'low';
  confirmationReasons: string[];
} {
  const confirmationReasons: string[] = [];

  if (classified.length === 0) {
    return {
      overallConfidence: 0.25,
      confidenceLevel: 'low',
      confirmationReasons: ['Tidak ada garis vektor yang dapat diklasifikasikan.'],
    };
  }

  const avgPrimitiveConfidence =
    classified.reduce((sum, item) => sum + item.confidence, 0) / classified.length;

  let score = avgPrimitiveConfidence;

  const heuristicOrDefaultCount = classified.filter(
    (c) => c.matchedBy === 'default' || c.matchedBy === 'geometry_heuristic'
  ).length;
  const fallbackRatio = heuristicOrDefaultCount / classified.length;

  const cutCount = classified.filter((c) => c.role === 'cut').length;
  const creaseCount = classified.filter((c) => c.role === 'crease').length;

  if (doc.isPhotoEstimate) {
    const hasManualPanels = Boolean(doc.manualPanels && doc.manualPanels.length > 0);
    score = Math.min(score, hasManualPanels ? 0.68 : 0.45);
    confirmationReasons.push(
      hasManualPanels
        ? 'Sumber gambar raster (PNG/JPG): panel digambar manual setelah kalibrasi skala—periksa ukuran L × W × H sebelum produksi.'
        : 'Sumber gambar raster (PNG/JPG): garis diestimasi dari kontras foto—lakukan kalibrasi skala & gambar batas panel manual.'
    );
  }

  if ((doc.format === 'pdf' || doc.format === 'ai') && doc.pdfVectorStats?.extractedVectors === 0) {
    score = Math.min(score, 0.45);
    confirmationReasons.push(
      'PDF/AI tidak berisi stroke vektor langsung (kemungkinan teks/raster/outline). Gunakan preview PDF atau unggah SVG.'
    );
  }

  if (
    doc.detectedColors.length <= 1 &&
    doc.primitives.every((p) => !p.isDashed) &&
    fallbackRatio > 0.3
  ) {
    score = Math.min(score, 0.62);
    confirmationReasons.push(
      'Semua garis menggunakan warna dan jenis stroke seragam—konfirmasikan peran Cut, Crease, dan Bleed secara manual.'
    );
  } else if (fallbackRatio >= 0.35) {
    score = Math.min(score, 0.74);
    confirmationReasons.push(
      `${heuristicOrDefaultCount} dari ${classified.length} garis diklasifikasikan memakai heuristik/default tanpa aturan warna atau layer yang cocok.`
    );
  }

  if (cutCount === 0) {
    score = Math.min(score, 0.55);
    confirmationReasons.push('Belum ada garis yang terdeteksi sebagai Cut line.');
  }

  if (creaseCount === 0 && !(doc.manualPanels && doc.manualPanels.length > 0)) {
    score = Math.min(score, 0.68);
    confirmationReasons.push(
      'Garis lipatan (Crease) tidak ditemukan—batas panel mungkin belum terpisah dan perlu penyesuaian manual.'
    );
  }

  if (panels.length <= 1 && !(doc.manualPanels && doc.manualPanels.length > 0)) {
    score = Math.min(score, 0.66);
    confirmationReasons.push(
      'Hanya 1 area panel terdeteksi—tambahkan atau koreksi batas panel pada tab Panels.'
    );
  }

  const clamped = Number(Math.max(0.1, Math.min(1, score)).toFixed(2));
  const confidenceLevel: 'high' | 'medium' | 'low' =
    clamped >= 0.85 ? 'high' : clamped >= 0.65 ? 'medium' : 'low';

  return {
    overallConfidence: clamped,
    confidenceLevel,
    confirmationReasons,
  };
}

export const DielineClassifier = {
  buildDefaultRecognitionRules,
  classifyPrimitives,
  computeRecognitionConfidence,
};
