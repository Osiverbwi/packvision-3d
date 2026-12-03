import { formatDim } from '../../lib/dielineEngine';
import type {
  DimensionCallout,
  PanelRegion,
  RawImportedDocument,
  UnitSystem,
} from '../../types/packaging';

export function extractDielineDimensions(
  doc: RawImportedDocument,
  panels: PanelRegion[],
  unit: UnitSystem
): {
  inferredDimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
  callouts: DimensionCallout[];
} {
  const mainPanels = panels
    .filter((pn) => pn.role !== 'glue_flap')
    .sort((a, b) => b.width * b.height - a.width * a.height);

  const primary = mainPanels[0];
  const secondary = mainPanels[1];
  const inferredL = primary ? Math.round(primary.width) : Math.round(doc.widthMm * 0.45);
  const inferredH = primary ? Math.round(primary.height) : Math.round(doc.heightMm * 0.55);
  const inferredW = secondary
    ? Math.round(Math.min(secondary.width, secondary.height))
    : Math.round(Math.min(inferredL, inferredH) * 0.45);

  const callouts: DimensionCallout[] = [
    {
      id: 'imp-dim-sheet-w',
      axis: 'L',
      label: formatDim(Math.max(10, doc.widthMm - 24), unit),
      x1: 12,
      y1: Math.max(6, doc.heightMm - 6),
      x2: Math.max(24, doc.widthMm - 12),
      y2: Math.max(6, doc.heightMm - 6),
      textX: doc.widthMm / 2,
      textY: Math.max(12, doc.heightMm - 12),
    },
    {
      id: 'imp-dim-sheet-h',
      axis: 'H',
      label: formatDim(Math.max(10, doc.heightMm - 24), unit),
      x1: Math.max(6, doc.widthMm - 6),
      y1: 12,
      x2: Math.max(6, doc.widthMm - 6),
      y2: Math.max(24, doc.heightMm - 12),
      textX: Math.max(12, doc.widthMm - 16),
      textY: doc.heightMm / 2,
      vertical: true,
    },
  ];

  return {
    inferredDimensionsMm: {
      length: Math.max(20, inferredL),
      width: Math.max(20, inferredW),
      height: Math.max(20, inferredH),
    },
    callouts,
  };
}

export const DimensionExtractor = {
  extract: extractDielineDimensions,
};
