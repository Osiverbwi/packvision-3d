import type {
  NormalizedDielineGeometry,
  RawPoint2D,
  RawVectorPrimitive,
} from '../../types/packaging';

export const PT_TO_MM = 25.4 / 72;
export const PX_96_TO_MM = 25.4 / 96;

export function normalizeHexColor(raw: string | null | undefined, fallback = '#1d4ed8'): string {
  if (!raw || raw === 'none' || raw === 'transparent') return fallback;
  const trimmed = raw.trim().toLowerCase();
  if (trimmed.startsWith('#')) {
    if (trimmed.length === 4) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
    }
    if (trimmed.length === 7) return trimmed;
    if (trimmed.length === 9) return trimmed.slice(0, 7);
  }
  const rgbMatch = trimmed.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const r = Number(rgbMatch[1]).toString(16).padStart(2, '0');
    const g = Number(rgbMatch[2]).toString(16).padStart(2, '0');
    const b = Number(rgbMatch[3]).toString(16).padStart(2, '0');
    return `#${r}${g}${b}`;
  }
  const named: Record<string, string> = {
    red: '#dc2626',
    blue: '#1d4ed8',
    green: '#16a34a',
    black: '#0f172a',
    magenta: '#d946ef',
    cyan: '#06b6d4',
    orange: '#ea580c',
    yellow: '#ca8a04',
  };
  return named[trimmed] || fallback;
}

export function normalizeToOrigin(
  primitives: RawVectorPrimitive[],
  scaleToMm: number
): NormalizedDielineGeometry {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const p of primitives) {
    if (p.kind === 'circle' && p.center && p.radius !== undefined) {
      minX = Math.min(minX, p.center.x - p.radius);
      minY = Math.min(minY, p.center.y - p.radius);
      maxX = Math.max(maxX, p.center.x + p.radius);
      maxY = Math.max(maxY, p.center.y + p.radius);
    } else {
      for (const pt of p.points) {
        minX = Math.min(minX, pt.x);
        minY = Math.min(minY, pt.y);
        maxX = Math.max(maxX, pt.x);
        maxY = Math.max(maxY, pt.y);
      }
    }
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) {
    return {
      originShiftMm: { x: 0, y: 0 },
      scaleToMm,
      widthMm: 0,
      heightMm: 0,
      primitives: [],
    };
  }

  const pad = 12;
  const shiftX = -minX + pad;
  const shiftY = -minY + pad;

  const shifted = primitives.map((p) => {
    if (p.kind === 'circle' && p.center) {
      return {
        ...p,
        center: { x: p.center.x + shiftX, y: p.center.y + shiftY },
      };
    }
    return {
      ...p,
      points: p.points.map((pt) => ({ x: pt.x + shiftX, y: pt.y + shiftY })),
    };
  });

  return {
    originShiftMm: { x: shiftX, y: shiftY },
    scaleToMm,
    widthMm: Math.max(10, maxX - minX + pad * 2),
    heightMm: Math.max(10, maxY - minY + pad * 2),
    primitives: shifted,
  };
}

export function collectMeta(primitives: RawVectorPrimitive[]): {
  detectedColors: string[];
  detectedLayers: string[];
} {
  const colors = new Set<string>();
  const layers = new Set<string>();
  for (const p of primitives) {
    colors.add(p.strokeColor);
    if (p.layerName) layers.add(p.layerName);
  }
  return {
    detectedColors: Array.from(colors),
    detectedLayers: Array.from(layers),
  };
}

export function getPrimitiveBounds(p: RawVectorPrimitive): {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  w: number;
  h: number;
} {
  if (p.kind === 'circle' && p.center && p.radius !== undefined) {
    return {
      minX: p.center.x - p.radius,
      minY: p.center.y - p.radius,
      maxX: p.center.x + p.radius,
      maxY: p.center.y + p.radius,
      w: p.radius * 2,
      h: p.radius * 2,
    };
  }
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pt of p.points) {
    minX = Math.min(minX, pt.x);
    minY = Math.min(minY, pt.y);
    maxX = Math.max(maxX, pt.x);
    maxY = Math.max(maxY, pt.y);
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    w: Math.max(0, maxX - minX),
    h: Math.max(0, maxY - minY),
  };
}

export function pointsToSvgPath(points: RawPoint2D[], closed: boolean): string {
  if (points.length === 0) return '';
  const cmds = points.map(
    (pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`
  );
  if (closed) cmds.push('Z');
  return cmds.join(' ');
}
