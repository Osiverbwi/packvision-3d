import type * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import {
  DEFAULT_LINE_STYLES,
  type DielineGeometry,
  type LineStyleConfig,
} from '../types/packaging';

const MM_TO_PT = 72 / 25.4;

function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function hexToRgbUnit(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return [0.11, 0.31, 0.85];
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return [r, g, b];
}

function parseSvgPathSegments(d: string): Array<{ points: Array<{ x: number; y: number }>; closed: boolean }> {
  const tokens = d.match(/[MLZmlz]|-?\d+(?:\.\d+)?/g) || [];
  const subpaths: Array<{ points: Array<{ x: number; y: number }>; closed: boolean }> = [];
  let current: { points: Array<{ x: number; y: number }>; closed: boolean } | null = null;
  let cmd = '';
  let i = 0;

  while (i < tokens.length) {
    const t = tokens[i];
    if (/^[MLZmlz]$/.test(t)) {
      cmd = t.toUpperCase();
      i++;
      if (cmd === 'Z') {
        if (current) current.closed = true;
      }
      continue;
    }

    const x = parseFloat(t);
    const y = parseFloat(tokens[i + 1] ?? '0');
    i += 2;
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;

    if (cmd === 'M') {
      if (current && current.points.length > 0) subpaths.push(current);
      current = { points: [{ x, y }], closed: false };
      cmd = 'L';
    } else if (cmd === 'L') {
      if (!current) current = { points: [], closed: false };
      current.points.push({ x, y });
    }
  }

  if (current && current.points.length > 0) {
    subpaths.push(current);
  }
  return subpaths;
}

export function buildLayeredSvgString(
  geometry: DielineGeometry,
  lineStyles: LineStyleConfig = DEFAULT_LINE_STYLES
): string {
  const w = geometry.sheetWidthMm.toFixed(2);
  const h = geometry.sheetHeightMm.toFixed(2);

  const dashAttr = (dash: 'solid' | 'dashed') =>
    dash === 'dashed' ? ' stroke-dasharray="2.5 1.8"' : '';

  const bleedSvg = geometry.bleedPaths
    .map(
      (p) =>
        `    <path id="${p.id}" d="${p.d}" fill="none" stroke="${lineStyles.bleed.color}" stroke-width="${lineStyles.bleed.strokeWidthMm}"${dashAttr(lineStyles.bleed.dashPattern)} />`
    )
    .join('\n');

  const glueSvg = (geometry.glueFlapPaths || [])
    .map(
      (p) =>
        `    <path id="${p.id}" d="${p.d}" fill="none" stroke="${lineStyles.glueFlap.color}" stroke-width="${lineStyles.glueFlap.strokeWidthMm}"${dashAttr(lineStyles.glueFlap.dashPattern)} />`
    )
    .join('\n');

  const cutSvg = geometry.cutPaths
    .map(
      (p) =>
        `    <path id="${p.id}" d="${p.d}" fill="none" stroke="${lineStyles.cut.color}" stroke-width="${lineStyles.cut.strokeWidthMm}"${dashAttr(lineStyles.cut.dashPattern)} />`
    )
    .join('\n');

  const holesSvg = geometry.holes
    .map(
      (hole, idx) =>
        `    <circle id="cut-hole-${idx + 1}" cx="${hole.cx.toFixed(2)}" cy="${hole.cy.toFixed(2)}" r="${hole.r.toFixed(2)}" fill="none" stroke="${lineStyles.cut.color}" stroke-width="${lineStyles.cut.strokeWidthMm}" />`
    )
    .join('\n');

  const creaseSvg = geometry.creaseLines
    .map(
      (l) =>
        `    <line id="${l.id}" x1="${l.x1.toFixed(2)}" y1="${l.y1.toFixed(2)}" x2="${l.x2.toFixed(2)}" y2="${l.y2.toFixed(2)}" stroke="${lineStyles.crease.color}" stroke-width="${lineStyles.crease.strokeWidthMm}"${dashAttr(lineStyles.crease.dashPattern)} />`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
  <title>PackVision 3D Dieline (${geometry.templateId})</title>
  <g id="Bleed">
${bleedSvg}
  </g>
  <g id="Cut">
${cutSvg}
${holesSvg}
  </g>
  <g id="Crease">
${creaseSvg}
  </g>
  <g id="Glue_Flap">
${glueSvg}
  </g>
</svg>
`;
}

/**
 * Pure TypeScript Vector PDF 1.4 Generator with accurate mm-to-pt scaling
 * and separated Cut, Crease, Bleed, and Glue Flap stroke operations.
 */
export function buildDielinePdfBytes(
  geometry: DielineGeometry,
  lineStyles: LineStyleConfig = DEFAULT_LINE_STYLES
): Uint8Array {
  const pageW = Math.max(100, geometry.sheetWidthMm * MM_TO_PT);
  const pageH = Math.max(100, geometry.sheetHeightMm * MM_TO_PT);

  const toPdfX = (mm: number) => (mm * MM_TO_PT).toFixed(3);
  const toPdfY = (mm: number) => (pageH - mm * MM_TO_PT).toFixed(3);

  const ops: string[] = [];

  const emitPathGroup = (
    paths: Array<{ d: string }>,
    style: LineStyleConfig[keyof LineStyleConfig]
  ) => {
    if (paths.length === 0) return;
    const [r, g, b] = hexToRgbUnit(style.color);
    ops.push('q');
    ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
    ops.push(`${(style.strokeWidthMm * MM_TO_PT).toFixed(3)} w`);
    ops.push(style.dashPattern === 'dashed' ? '[5 3] 0 d' : '[] 0 d');

    for (const p of paths) {
      const subpaths = parseSvgPathSegments(p.d);
      for (const sp of subpaths) {
        sp.points.forEach((pt, idx) => {
          ops.push(`${toPdfX(pt.x)} ${toPdfY(pt.y)} ${idx === 0 ? 'm' : 'l'}`);
        });
        ops.push(sp.closed ? 'h S' : 'S');
      }
    }
    ops.push('Q');
  };

  emitPathGroup(geometry.bleedPaths, lineStyles.bleed);
  emitPathGroup(geometry.glueFlapPaths || [], lineStyles.glueFlap);
  emitPathGroup(geometry.cutPaths, lineStyles.cut);

  // Punch holes as 16-segment polygons in PDF
  if (geometry.holes.length > 0) {
    const [r, g, b] = hexToRgbUnit(lineStyles.cut.color);
    ops.push('q');
    ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
    ops.push(`${(lineStyles.cut.strokeWidthMm * MM_TO_PT).toFixed(3)} w`);
    for (const hole of geometry.holes) {
      for (let s = 0; s < 16; s++) {
        const ang = (s / 16) * Math.PI * 2;
        const hx = hole.cx + Math.cos(ang) * hole.r;
        const hy = hole.cy + Math.sin(ang) * hole.r;
        ops.push(`${toPdfX(hx)} ${toPdfY(hy)} ${s === 0 ? 'm' : 'l'}`);
      }
      ops.push('h S');
    }
    ops.push('Q');
  }

  // Crease lines
  if (geometry.creaseLines.length > 0) {
    const [r, g, b] = hexToRgbUnit(lineStyles.crease.color);
    ops.push('q');
    ops.push(`${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)} RG`);
    ops.push(`${(lineStyles.crease.strokeWidthMm * MM_TO_PT).toFixed(3)} w`);
    ops.push(lineStyles.crease.dashPattern === 'dashed' ? '[5 3] 0 d' : '[] 0 d');
    for (const l of geometry.creaseLines) {
      ops.push(`${toPdfX(l.x1)} ${toPdfY(l.y1)} m ${toPdfX(l.x2)} ${toPdfY(l.y2)} l S`);
    }
    ops.push('Q');
  }

  // Footer specification metadata text
  const footerText = `PackVision 3D | ${geometry.effectiveLengthMm.toFixed(1)} x ${geometry.effectiveWidthMm.toFixed(1)} x ${geometry.effectiveHeightMm.toFixed(1)} mm`;
  ops.push(`BT /F1 8 Tf 0.28 0.33 0.41 rg 14 10 Td (${footerText}) Tj ET`);

  const contentStream = ops.join('\n');

  const objects: string[] = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageW.toFixed(2)} ${pageH.toFixed(2)}] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>\nendobj\n`,
    `4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

/**
 * Pure TypeScript ASCII DXF R2000 CAD Export with BLEED, CUT, CREASE, and GLUE_FLAP layers.
 */
export function buildDielineDxfString(geometry: DielineGeometry): string {
  const lines: string[] = [];
  const push = (...pairs: Array<string | number>) => {
    for (const p of pairs) lines.push(String(p));
  };

  push(
    0, 'SECTION',
    2, 'HEADER',
    9, '$INSUNITS', 70, 4,
    0, 'ENDSEC',
    0, 'SECTION',
    2, 'TABLES',
    0, 'TABLE', 2, 'LAYER', 70, 4,
    0, 'LAYER', 2, 'BLEED', 70, 0, 62, 3, 6, 'CONTINUOUS',
    0, 'LAYER', 2, 'CUT', 70, 0, 62, 5, 6, 'CONTINUOUS',
    0, 'LAYER', 2, 'CREASE', 70, 0, 62, 1, 6, 'DASHED',
    0, 'LAYER', 2, 'GLUE_FLAP', 70, 0, 62, 30, 6, 'CONTINUOUS',
    0, 'ENDTAB',
    0, 'ENDSEC',
    0, 'SECTION',
    2, 'ENTITIES'
  );

  const flipY = (y: number) => geometry.sheetHeightMm - y;

  const emitPolygons = (paths: Array<{ d: string }>, layer: string, aci: number) => {
    for (const p of paths) {
      const subpaths = parseSvgPathSegments(p.d);
      for (const sp of subpaths) {
        if (sp.points.length < 2) continue;
        push(
          0, 'LWPOLYLINE',
          8, layer,
          62, aci,
          90, sp.points.length,
          70, sp.closed ? 1 : 0
        );
        for (const pt of sp.points) {
          push(10, pt.x.toFixed(3), 20, flipY(pt.y).toFixed(3));
        }
      }
    }
  };

  emitPolygons(geometry.bleedPaths, 'BLEED', 3);
  emitPolygons(geometry.cutPaths, 'CUT', 5);
  emitPolygons(geometry.glueFlapPaths || [], 'GLUE_FLAP', 30);

  for (const hole of geometry.holes) {
    push(
      0, 'CIRCLE',
      8, 'CUT',
      62, 5,
      10, hole.cx.toFixed(3),
      20, flipY(hole.cy).toFixed(3),
      30, 0,
      40, hole.r.toFixed(3)
    );
  }

  for (const l of geometry.creaseLines) {
    push(
      0, 'LINE',
      8, 'CREASE',
      62, 1,
      6, 'DASHED',
      10, l.x1.toFixed(3),
      20, flipY(l.y1).toFixed(3),
      30, 0,
      11, l.x2.toFixed(3),
      21, flipY(l.y2).toFixed(3),
      31, 0
    );
  }

  push(0, 'ENDSEC', 0, 'EOF');
  return lines.join('\n');
}

export function exportDielineSvg(
  geometry: DielineGeometry,
  lineStyles: LineStyleConfig,
  baseName: string
): void {
  const svg = buildLayeredSvgString(geometry, lineStyles);
  triggerDownload(
    new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
    `${baseName}.svg`
  );
}

export function exportDielinePdf(
  geometry: DielineGeometry,
  lineStyles: LineStyleConfig,
  baseName: string
): void {
  const bytes = buildDielinePdfBytes(geometry, lineStyles);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  triggerDownload(new Blob([copy], { type: 'application/pdf' }), `${baseName}.pdf`);
}

export function exportDielineDxf(geometry: DielineGeometry, baseName: string): void {
  const dxf = buildDielineDxfString(geometry);
  triggerDownload(
    new Blob([dxf], { type: 'application/dxf;charset=utf-8' }),
    `${baseName}.dxf`
  );
}

export async function exportCanvasRender(
  canvas: HTMLCanvasElement,
  format: 'png' | 'jpg',
  baseName: string
): Promise<void> {
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const quality = format === 'jpg' ? 0.94 : undefined;
  await new Promise<void>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Gagal menghasilkan gambar render 3D.'));
          return;
        }
        triggerDownload(blob, `${baseName}.${format}`);
        resolve();
      },
      mime,
      quality
    );
  });
}

export async function exportModelGlb(root: THREE.Object3D, baseName: string): Promise<void> {
  const exporter = new GLTFExporter();
  const buffer = await new Promise<ArrayBuffer>((resolve, reject) => {
    exporter.parse(
      root,
      (res) => {
        if (res instanceof ArrayBuffer) {
          resolve(res);
        } else {
          const json = JSON.stringify(res);
          resolve(new TextEncoder().encode(json).buffer);
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
  triggerDownload(new Blob([buffer], { type: 'model/gltf-binary' }), `${baseName}.glb`);
}
