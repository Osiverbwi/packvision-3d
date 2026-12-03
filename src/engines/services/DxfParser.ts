import RawDxfParser, {
  type IArcEntity,
  type ICircleEntity,
  type ILineEntity,
  type ILwpolylineEntity,
  type IPolylineEntity,
} from 'dxf-parser';
import type {
  FileImportResult,
  RawPoint2D,
  RawVectorPrimitive,
} from '../../types/packaging';
import { collectMeta, normalizeToOrigin } from './geometryNormalize';

const ACI_COLOR_MAP: Record<number, string> = {
  1: '#ef4444', // Red
  2: '#eab308', // Yellow
  3: '#16a34a', // Green
  4: '#06b6d4', // Cyan
  5: '#2563eb', // Blue
  6: '#d946ef', // Magenta
  7: '#0f172a', // White/Black
  8: '#64748b',
  9: '#94a3b8',
  30: '#f97316',
  40: '#f59e0b',
  94: '#15803d',
  150: '#1d4ed8',
  210: '#ec4899',
};

export function parseDxfContent(
  dxfText: string,
  fileName: string,
  fileSizeBytes: number
): FileImportResult {
  try {
    if (!/\bSECTION\b/i.test(dxfText) || !/\bENTITIES\b/i.test(dxfText)) {
      return {
        ok: false,
        code: 'invalid_content',
        fileName,
        fileSizeBytes,
        title: 'Konten file bukan ASCII DXF valid',
        message: 'Struktur SECTION / ENTITIES DXF tidak ditemukan di dalam isi file.',
      };
    }

    const parser = new RawDxfParser();
    const dxf = parser.parseSync(dxfText);
    if (!dxf || !dxf.entities) {
      return {
        ok: false,
        code: 'empty_geometry',
        fileName,
        fileSizeBytes,
        title: 'File DXF kosong atau tidak valid',
        message: 'Tidak ada entitas geometri CAD yang dapat dibaca dari file DXF ini.',
      };
    }

    const insUnits = Number((dxf.header as Record<string, unknown> | undefined)?.$INSUNITS ?? 4);
    const unitScaleMap: Record<number, { scale: number; label: string }> = {
      1: { scale: 25.4, label: 'Inches ($INSUNITS=1)' },
      2: { scale: 304.8, label: 'Feet ($INSUNITS=2)' },
      4: { scale: 1, label: 'Millimeters ($INSUNITS=4)' },
      5: { scale: 10, label: 'Centimeters ($INSUNITS=5)' },
      6: { scale: 1000, label: 'Meters ($INSUNITS=6)' },
    };
    const { scale, label } = unitScaleMap[insUnits] || { scale: 1, label: 'CAD Unit (1:1 mm)' };

    const layersTable = dxf.tables?.layer?.layers || {};
    const rawPrimitives: RawVectorPrimitive[] = [];
    const primitives: RawVectorPrimitive[] = [];
    let counter = 1;

    for (const entity of dxf.entities) {
      const layerName = entity.layer || '0';
      const layerInfo = layersTable[layerName];
      const aciIndex =
        (entity as { colorIndex?: number; color?: number }).colorIndex ??
        (entity as { color?: number }).color ??
        layerInfo?.colorIndex ??
        7;
      const strokeColor = ACI_COLOR_MAP[aciIndex] || '#1d4ed8';
      const lineType = String(entity.lineType || '').toUpperCase();
      const isDashed =
        lineType.includes('DASH') ||
        lineType.includes('HID') ||
        lineType.includes('DOT') ||
        lineType.includes('CREASE');

      if (entity.type === 'LINE') {
        const lineEnt = entity as ILineEntity;
        if (lineEnt.vertices && lineEnt.vertices.length >= 2) {
          const pid = `dxf-p-${counter++}`;
          rawPrimitives.push({
            id: pid,
            kind: 'polyline',
            points: [
              { x: lineEnt.vertices[0].x, y: lineEnt.vertices[0].y },
              { x: lineEnt.vertices[1].x, y: lineEnt.vertices[1].y },
            ],
            closed: false,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
          primitives.push({
            id: pid,
            kind: 'polyline',
            points: [
              { x: lineEnt.vertices[0].x * scale, y: -lineEnt.vertices[0].y * scale },
              { x: lineEnt.vertices[1].x * scale, y: -lineEnt.vertices[1].y * scale },
            ],
            closed: false,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
        }
      } else if (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE') {
        const polyEnt = entity as ILwpolylineEntity | IPolylineEntity;
        if (polyEnt.vertices && polyEnt.vertices.length >= 2) {
          const pid = `dxf-p-${counter++}`;
          const rawPts = polyEnt.vertices.map((v) => ({ x: v.x, y: v.y }));
          const pts = polyEnt.vertices.map((v) => ({
            x: v.x * scale,
            y: -v.y * scale,
          }));
          const closed = Boolean((polyEnt as { shape?: boolean }).shape);
          if (closed && pts.length > 2) {
            rawPts.push({ ...rawPts[0] });
            pts.push({ ...pts[0] });
          }
          rawPrimitives.push({
            id: pid,
            kind: 'polyline',
            points: rawPts,
            closed,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
          primitives.push({
            id: pid,
            kind: 'polyline',
            points: pts,
            closed,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
        }
      } else if (entity.type === 'CIRCLE') {
        const circleEnt = entity as ICircleEntity;
        if (circleEnt.center) {
          const pid = `dxf-c-${counter++}`;
          rawPrimitives.push({
            id: pid,
            kind: 'circle',
            points: [],
            closed: true,
            center: { x: circleEnt.center.x, y: circleEnt.center.y },
            radius: circleEnt.radius || 1,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
          primitives.push({
            id: pid,
            kind: 'circle',
            points: [],
            closed: true,
            center: { x: circleEnt.center.x * scale, y: -circleEnt.center.y * scale },
            radius: (circleEnt.radius || 1) * scale,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
        }
      } else if (entity.type === 'ARC') {
        const arcEnt = entity as IArcEntity;
        if (arcEnt.center) {
          const pid = `dxf-a-${counter++}`;
          const rawPts: RawPoint2D[] = [];
          const pts: RawPoint2D[] = [];
          const start = arcEnt.startAngle ?? 0;
          let end = arcEnt.endAngle ?? Math.PI * 2;
          if (end < start) end += Math.PI * 2;
          const steps = 16;
          for (let s = 0; s <= steps; s++) {
            const a = start + ((end - start) * s) / steps;
            rawPts.push({
              x: arcEnt.center.x + arcEnt.radius * Math.cos(a),
              y: arcEnt.center.y + arcEnt.radius * Math.sin(a),
            });
            pts.push({
              x: (arcEnt.center.x + arcEnt.radius * Math.cos(a)) * scale,
              y: -(arcEnt.center.y + arcEnt.radius * Math.sin(a)) * scale,
            });
          }
          rawPrimitives.push({
            id: pid,
            kind: 'polyline',
            points: rawPts,
            closed: false,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
          primitives.push({
            id: pid,
            kind: 'polyline',
            points: pts,
            closed: false,
            strokeColor,
            strokeWidthMm: 0.4,
            isDashed,
            layerName,
          });
        }
      }
    }

    if (primitives.length === 0) {
      return {
        ok: false,
        code: 'empty_geometry',
        fileName,
        fileSizeBytes,
        title: 'Tidak ada garis DXF yang didukung',
        message: 'Pastikan file DXF berisi entitas LINE, POLYLINE, LWPOLYLINE, ARC, atau CIRCLE.',
      };
    }

    const normalized = normalizeToOrigin(primitives, scale);
    const meta = collectMeta(normalized.primitives);

    return {
      ok: true,
      document: {
        id: `doc-${Date.now()}`,
        fileName,
        fileSizeBytes,
        format: 'dxf',
        unitDetected: label,
        scaleToMmApplied: scale,
        widthMm: normalized.widthMm,
        heightMm: normalized.heightMm,
        primitives: normalized.primitives,
        sourceGeometry: {
          sourceUnit: label,
          groups: Object.keys(layersTable),
          rawPrimitives,
        },
        normalizedGeometry: normalized,
        detectedColors: meta.detectedColors,
        detectedLayers: meta.detectedLayers,
        warnings: [],
      },
    };
  } catch (err) {
    return {
      ok: false,
      code: 'parse_error',
      fileName,
      fileSizeBytes,
      title: 'Gagal membaca file DXF',
      message: err instanceof Error ? err.message : 'Format ASCII DXF tidak valid.',
    };
  }
}

export const DxfParser = {
  parse: parseDxfContent,
};
