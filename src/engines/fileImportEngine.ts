import type { FileImportResult, ImportFileFormat } from '../types/packaging';
import { DxfParser, parseDxfContent } from './services/DxfParser';
import {
  PdfImporter,
  findPdfSignatureOffset,
  importPdfOrAiBytes,
  parsePdfBytes,
  validatePdfSignature,
} from './services/PdfImporter';
import {
  RasterImporter,
  parseRasterImage,
  validateRasterSignature,
} from './services/RasterImporter';
import { SvgParser, parseSvgContent } from './services/SvgParser';

const MAX_FILE_SIZE_BYTES = 35 * 1024 * 1024;

export {
  SvgParser,
  parseSvgContent,
  PdfImporter,
  findPdfSignatureOffset,
  parsePdfBytes,
  DxfParser,
  parseDxfContent,
  RasterImporter,
  parseRasterImage,
};

export function validateBinarySignature(
  bytes: Uint8Array,
  expected: 'pdf' | 'png' | 'jpg'
): boolean {
  if (expected === 'pdf') return validatePdfSignature(bytes);
  return validateRasterSignature(bytes, expected);
}

/**
 * Engine 1: File Import Engine
 * Delegates to modular import services (SvgParser, PdfImporter, DxfParser, RasterImporter),
 * validates actual file signatures & content (not just file extensions), and extracts
 * normalized millimeter vector primitives alongside preserved source coordinates.
 */
export async function importDielineFile(file: File): Promise<FileImportResult> {
  if (!file || file.size === 0) {
    return {
      ok: false,
      code: 'invalid_content',
      fileName: file?.name || 'unknown',
      fileSizeBytes: file?.size || 0,
      title: 'File kosong (0 byte)',
      message: 'File yang diunggah tidak berisi data. Pilih file dieline yang valid.',
    };
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return {
      ok: false,
      code: 'invalid_content',
      fileName: file.name,
      fileSizeBytes: file.size,
      title: 'Ukuran file melebihi batas (35 MB)',
      message: 'Kompres aset gambar di dalam file atau ekspor hanya garis vektor dieline.',
    };
  }

  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const formatMap: Record<string, ImportFileFormat> = {
    svg: 'svg',
    pdf: 'pdf',
    ai: 'ai',
    dxf: 'dxf',
    png: 'png',
    jpg: 'jpg',
    jpeg: 'jpg',
  };
  const format = formatMap[ext];

  if (!format) {
    return {
      ok: false,
      code: 'unsupported_format',
      fileName: file.name,
      fileSizeBytes: file.size,
      title: 'Format file belum didukung',
      message: `Ekstensi .${ext || '?'} tidak didukung. Gunakan SVG (utama), PDF, AI (PDF-compatible), DXF, PNG, atau JPG.`,
    };
  }

  if (format === 'svg') {
    const text = await file.text();
    return SvgParser.parse(text, file.name, file.size);
  }

  if (format === 'dxf') {
    const text = await file.text();
    return DxfParser.parse(text, file.name, file.size);
  }

  if (format === 'pdf' || format === 'ai') {
    const buf = new Uint8Array(await file.arrayBuffer());
    return importPdfOrAiBytes(buf, format, file.name, file.size);
  }

  const headerBuf = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!validateBinarySignature(headerBuf, format)) {
    return {
      ok: false,
      code: 'invalid_content',
      fileName: file.name,
      fileSizeBytes: file.size,
      title: `Header gambar ${format.toUpperCase()} tidak valid`,
      message: `Konten biner file tidak cocok dengan format ${format.toUpperCase()} yang sebenarnya.`,
    };
  }

  return RasterImporter.parseRasterImage(file, format);
}

/**
 * Generates a realistic Illustrator-style SVG sample file with custom print-shop colors
 * (Magenta Cut, Cyan Dashed Crease, Emerald Bleed, and Glue Flap layer) for testing Engine 1 & 2.
 */
export function createSampleIllustratorSvgFile(): File {
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<!-- Generator: Adobe Illustrator 28.0, SVG Export Plug-In -->
<svg xmlns="http://www.w3.org/2000/svg" width="380mm" height="270mm" viewBox="0 0 380 270">
  <g id="Bleed_Layer" data-name="Bleed_3mm">
    <path d="M 14 14 L 366 14 L 366 256 L 14 256 Z" fill="none" stroke="#10b981" stroke-width="0.4" />
  </g>
  <g id="Die_Cut_Lines" data-name="Cut_Magenta">
    <path d="M 35 75 L 20 82 L 20 188 L 35 195 L 35 235 L 145 235 L 145 250 L 245 250 L 245 235 L 360 235 L 360 195 L 360 75 L 305 75 L 305 40 L 245 40 L 245 20 L 145 20 L 145 40 L 145 75 Z" fill="none" stroke="#ec4899" stroke-width="0.5" />
  </g>
  <g id="Glue_Flap_Tab" data-name="Glue_Flap">
    <path d="M 35 75 L 20 82 L 20 188 L 35 195 Z" fill="none" stroke="#f59e0b" stroke-width="0.45" />
  </g>
  <g id="Crease_Fold_Lines" data-name="Crease_Cyan">
    <line x1="35" y1="75" x2="35" y2="195" stroke="#06b6d4" stroke-width="0.4" stroke-dasharray="3 2" />
    <line x1="145" y1="75" x2="145" y2="195" stroke="#06b6d4" stroke-width="0.4" stroke-dasharray="3 2" />
    <line x1="205" y1="75" x2="205" y2="195" stroke="#06b6d4" stroke-width="0.4" stroke-dasharray="3 2" />
    <line x1="305" y1="75" x2="305" y2="195" stroke="#06b6d4" stroke-width="0.4" stroke-dasharray="3 2" />
    <line x1="35" y1="75" x2="360" y2="75" stroke="#06b6d4" stroke-width="0.4" stroke-dasharray="3 2" />
    <line x1="35" y1="195" x2="360" y2="195" stroke="#06b6d4" stroke-width="0.4" stroke-dasharray="3 2" />
    <line x1="145" y1="40" x2="245" y2="40" stroke="#06b6d4" stroke-width="0.4" stroke-dasharray="3 2" />
  </g>
</svg>`;
  return new File([svg], 'sample-tuck-carton-illustrator.svg', { type: 'image/svg+xml' });
}

export function createSampleDxfFile(): File {
  const dxf = `0
SECTION
2
HEADER
9
$INSUNITS
70
4
0
ENDSEC
0
SECTION
2
ENTITIES
0
LWPOLYLINE
8
CUT_OUTER
62
5
70
1
90
4
10
0
20
0
10
280
20
0
10
280
20
180
10
0
20
180
0
LINE
8
CREASE_SCORE
62
1
6
DASHED
10
70
20
0
11
70
21
180
0
LINE
8
CREASE_SCORE
62
1
6
DASHED
10
210
20
0
11
210
21
180
0
LINE
8
CREASE_SCORE
62
1
6
DASHED
10
0
20
50
11
280
21
50
0
LINE
8
CREASE_SCORE
62
1
6
DASHED
10
0
20
130
11
280
21
130
0
ENDSEC
0
EOF`;
  return new File([dxf], 'sample-cad-tray.dxf', { type: 'application/dxf' });
}
