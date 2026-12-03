import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js';
import type {
  FileImportResult,
  RawPoint2D,
  RawVectorPrimitive,
  SourceDocumentGeometry,
} from '../../types/packaging';
import {
  PT_TO_MM,
  PX_96_TO_MM,
  collectMeta,
  normalizeHexColor,
  normalizeToOrigin,
} from './geometryNormalize';

function parseLengthUnit(raw: string | null): { value: number; unit: string } | null {
  if (!raw) return null;
  const m = raw.trim().match(/^([\d.]+)\s*(mm|cm|in|pt|pc|px)?$/i);
  if (!m) return null;
  return { value: parseFloat(m[1]), unit: (m[2] || 'px').toLowerCase() };
}

function resolveSvgScaleToMm(svgEl: Element, svgText: string): { scale: number; unitLabel: string } {
  const widthAttr = parseLengthUnit(svgEl.getAttribute('width'));
  const heightAttr = parseLengthUnit(svgEl.getAttribute('height'));
  const viewBoxAttr = svgEl.getAttribute('viewBox');
  const isIllustrator = /Adobe Illustrator/i.test(svgText);

  const unitToMmMap: Record<string, number> = {
    mm: 1,
    cm: 10,
    in: 25.4,
    pt: PT_TO_MM,
    pc: PT_TO_MM * 12,
    px: isIllustrator ? PT_TO_MM : PX_96_TO_MM,
  };

  if (viewBoxAttr) {
    const vb = viewBoxAttr
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    if (vb.length === 4 && vb[2] > 0) {
      const vbW = vb[2];
      if (widthAttr && widthAttr.value > 0) {
        const physicalW = widthAttr.value * (unitToMmMap[widthAttr.unit] ?? 1);
        return {
          scale: physicalW / vbW,
          unitLabel: `${widthAttr.unit} (viewBox)`,
        };
      }
      if (isIllustrator) {
        return { scale: PT_TO_MM, unitLabel: 'pt (Illustrator 72dpi)' };
      }
      return { scale: 1, unitLabel: 'viewBox unit (1:1 mm)' };
    }
  }

  if (widthAttr || heightAttr) {
    const u = (widthAttr || heightAttr)!.unit;
    if (u in unitToMmMap) {
      return { scale: unitToMmMap[u], unitLabel: u };
    }
  }

  return {
    scale: isIllustrator ? PT_TO_MM : 1,
    unitLabel: isIllustrator ? 'pt (Illustrator)' : 'px/unit (1:1 mm)',
  };
}

function getAncestorGroupPath(node: Element | null): string[] {
  const path: string[] = [];
  let curr: Element | null = node?.parentElement ?? null;
  while (curr && curr.tagName.toLowerCase() !== 'svg') {
    if (curr.tagName.toLowerCase() === 'g') {
      const label =
        curr.getAttribute('data-name') ||
        curr.getAttribute('inkscape:label') ||
        curr.getAttribute('id');
      if (label) path.unshift(label);
    }
    curr = curr.parentElement;
  }
  return path;
}

function getAncestorLayerName(node: Element | null): string {
  const path = getAncestorGroupPath(node);
  if (path.length > 0) return path[path.length - 1];
  return node?.getAttribute('data-name') || node?.getAttribute('id') || 'Layer 1';
}

function parseInlineCssRules(svgEl: Element): Record<string, Record<string, string>> {
  const rules: Record<string, Record<string, string>> = {};
  const styleEls = svgEl.querySelectorAll('style');
  styleEls.forEach((styleEl) => {
    const css = styleEl.textContent || '';
    const blockRe = /([.#]?[a-zA-Z0-9_-]+)\s*\{([^}]+)\}/g;
    let match: RegExpExecArray | null;
    while ((match = blockRe.exec(css)) !== null) {
      const selector = match[1].trim();
      const body = match[2];
      const props: Record<string, string> = {};
      body.split(';').forEach((decl) => {
        const [k, v] = decl.split(':').map((s) => s.trim());
        if (k && v) props[k.toLowerCase()] = v;
      });
      rules[selector] = { ...(rules[selector] || {}), ...props };
    }
  });
  return rules;
}

function resolveNodeStrokeAttrs(
  node: Element | null,
  cssRules: Record<string, Record<string, string>>
): { strokeColor: string; isDashed: boolean; strokeWidth: number } {
  let strokeRaw: string | null = null;
  let dashRaw: string | null = null;
  let widthRaw: string | null = null;

  let curr: Element | null = node;
  while (curr && curr.tagName.toLowerCase() !== 'svg') {
    const styleAttr = curr.getAttribute('style') || '';
    const inlineStyle: Record<string, string> = {};
    styleAttr.split(';').forEach((d) => {
      const [k, v] = d.split(':').map((s) => s.trim());
      if (k && v) inlineStyle[k.toLowerCase()] = v;
    });

    const classNames = (curr.getAttribute('class') || '').split(/\s+/).filter(Boolean);
    let classStroke: string | undefined;
    let classDash: string | undefined;
    let classWidth: string | undefined;
    for (const cls of classNames) {
      const rule = cssRules[`.${cls}`];
      if (rule) {
        if (rule.stroke) classStroke = rule.stroke;
        if (rule['stroke-dasharray']) classDash = rule['stroke-dasharray'];
        if (rule['stroke-width']) classWidth = rule['stroke-width'];
      }
    }

    if (!strokeRaw) {
      strokeRaw = inlineStyle.stroke || curr.getAttribute('stroke') || classStroke || null;
    }
    if (!dashRaw) {
      dashRaw =
        inlineStyle['stroke-dasharray'] ||
        curr.getAttribute('stroke-dasharray') ||
        classDash ||
        null;
    }
    if (!widthRaw) {
      widthRaw =
        inlineStyle['stroke-width'] || curr.getAttribute('stroke-width') || classWidth || null;
    }
    curr = curr.parentElement;
  }

  const isDashed =
    Boolean(dashRaw) && dashRaw !== 'none' && dashRaw !== '0' && /[1-9]/.test(dashRaw!);

  return {
    strokeColor: normalizeHexColor(strokeRaw, '#0f172a'),
    isDashed,
    strokeWidth: widthRaw ? Math.max(0.2, parseFloat(widthRaw) || 0.4) : 0.4,
  };
}

export function parseSvgContent(
  svgText: string,
  fileName: string,
  fileSizeBytes: number
): FileImportResult {
  try {
    const trimmed = svgText.trim();
    if (!trimmed || !/<svg[\s>]/i.test(trimmed)) {
      return {
        ok: false,
        code: 'invalid_content',
        fileName,
        fileSizeBytes,
        title: 'Konten file bukan SVG yang valid',
        message: 'Isi file tidak mengandung markup <svg> yang valid meskipun berekstensi .svg.',
      };
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(svgText, 'image/svg+xml');
    if (doc.querySelector('parsererror')) {
      return {
        ok: false,
        code: 'invalid_content',
        fileName,
        fileSizeBytes,
        title: 'XML SVG rusak atau tidak valid',
        message: 'Dokumen XML pada file SVG gagal divalidasi oleh parser.',
      };
    }
    const svgEl = doc.querySelector('svg');
    if (!svgEl) {
      return {
        ok: false,
        code: 'invalid_content',
        fileName,
        fileSizeBytes,
        title: 'Struktur SVG tidak valid',
        message: 'Elemen akar <svg> tidak ditemukan di dalam file.',
      };
    }

    const { scale, unitLabel } = resolveSvgScaleToMm(svgEl, svgText);
    const cssRules = parseInlineCssRules(svgEl);
    const loader = new SVGLoader();
    const result = loader.parse(svgText);

    const viewBoxAttr = svgEl.getAttribute('viewBox');
    let parsedViewBox: [number, number, number, number] | undefined;
    if (viewBoxAttr) {
      const nums = viewBoxAttr.trim().split(/[\s,]+/).map(Number);
      if (nums.length === 4 && nums.every((n) => Number.isFinite(n))) {
        parsedViewBox = [nums[0], nums[1], nums[2], nums[3]];
      }
    }

    const rawPrimitives: RawVectorPrimitive[] = [];
    const normalizedInputPrimitives: RawVectorPrimitive[] = [];
    const groupSet = new Set<string>();
    const warnings: string[] = [];
    let counter = 1;

    for (const shapePath of result.paths) {
      const node = (shapePath.userData?.node as Element | undefined) ?? null;
      const groupPath = getAncestorGroupPath(node);
      groupPath.forEach((g) => groupSet.add(g));
      const layerName = getAncestorLayerName(node);
      const { strokeColor, isDashed, strokeWidth } = resolveNodeStrokeAttrs(node, cssRules);
      const elementId = node?.getAttribute('id') || undefined;
      const rawStyleAttr = node?.getAttribute('style') || undefined;

      for (const subPath of shapePath.subPaths) {
        const rawPts = subPath.getPoints(16);
        if (rawPts.length < 2) continue;

        const pid = `svg-p-${counter++}`;
        const rawSourcePts: RawPoint2D[] = rawPts.map((pt) => ({ x: pt.x, y: pt.y }));
        const mmPts: RawPoint2D[] = rawPts.map((pt) => ({
          x: pt.x * scale,
          y: pt.y * scale,
        }));

        const first = mmPts[0];
        const last = mmPts[mmPts.length - 1];
        const dist = Math.hypot(first.x - last.x, first.y - last.y);
        const closed =
          Boolean((subPath as unknown as { autoClose?: boolean }).autoClose) || dist < 0.25;

        rawPrimitives.push({
          id: pid,
          kind: 'polyline',
          points: rawSourcePts,
          closed,
          strokeColor,
          strokeWidthMm: strokeWidth,
          isDashed,
          layerName,
          groupPath,
          elementId,
          rawStyleAttr,
        });

        normalizedInputPrimitives.push({
          id: pid,
          kind: 'polyline',
          points: mmPts,
          closed,
          strokeColor,
          strokeWidthMm: strokeWidth * scale,
          isDashed,
          layerName,
          groupPath,
          elementId,
          rawStyleAttr,
        });
      }
    }

    if (normalizedInputPrimitives.length === 0) {
      return {
        ok: false,
        code: 'empty_geometry',
        fileName,
        fileSizeBytes,
        title: 'Tidak ada garis vektor ditemukan',
        message: 'File SVG ini tidak memiliki path, garis, atau kurva yang dapat diekstrak.',
      };
    }

    if (!svgEl.getAttribute('width') && !svgEl.getAttribute('height')) {
      warnings.push(
        'SVG tidak mencantumkan atribut width/height fisik; sistem mengasumsikan rasio viewBox default. Periksa kembali dimensi L × W × H.'
      );
    }

    const sourceGeometry: SourceDocumentGeometry = {
      sourceUnit: unitLabel,
      viewBox: parsedViewBox,
      declaredWidth: svgEl.getAttribute('width'),
      declaredHeight: svgEl.getAttribute('height'),
      groups: Array.from(groupSet),
      rawPrimitives,
    };

    const normalized = normalizeToOrigin(normalizedInputPrimitives, scale);
    const meta = collectMeta(normalized.primitives);

    if (meta.detectedColors.length === 1 && normalized.primitives.every((p) => !p.isDashed)) {
      warnings.push(
        'Semua garis memakai satu warna solid tanpa garis putus-putus. Konfirmasikan pembagian Cut, Crease, dan Bleed secara manual.'
      );
    }

    return {
      ok: true,
      document: {
        id: `doc-${Date.now()}`,
        fileName,
        fileSizeBytes,
        format: 'svg',
        unitDetected: unitLabel,
        scaleToMmApplied: scale,
        widthMm: normalized.widthMm,
        heightMm: normalized.heightMm,
        primitives: normalized.primitives,
        sourceGeometry,
        normalizedGeometry: normalized,
        detectedColors: meta.detectedColors,
        detectedLayers: meta.detectedLayers,
        warnings,
      },
    };
  } catch (err) {
    return {
      ok: false,
      code: 'parse_error',
      fileName,
      fileSizeBytes,
      title: 'Gagal membaca file SVG',
      message: err instanceof Error ? err.message : 'Terjadi kesalahan saat mem-parsing SVG.',
    };
  }
}

export const SvgParser = {
  parse: parseSvgContent,
  resolveScaleToMm: resolveSvgScaleToMm,
};
