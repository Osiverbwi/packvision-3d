import { describe, expect, it } from 'vitest';
import {
  createSampleDxfFile,
  createSampleIllustratorSvgFile,
  importDielineFile,
  parseDxfContent,
  parseSvgContent,
  validateBinarySignature,
} from '../fileImportEngine';

describe('File Import Engine & Content Validation', () => {
  it('rejects empty 0-byte files', async () => {
    const emptyFile = new File([], 'empty.svg', { type: 'image/svg+xml' });
    const res = await importDielineFile(emptyFile);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('invalid_content');
    }
  });

  it('rejects spoofed .svg files whose content is not valid SVG markup', async () => {
    const spoofed = new File(['%PDF-1.4\nnot an svg'], 'fake.svg', {
      type: 'image/svg+xml',
    });
    const res = await importDielineFile(spoofed);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('invalid_content');
    }
  });

  it('rejects spoofed .pdf and .png files by magic byte verification', async () => {
    const fakePdf = new File(['<html>not pdf</html>'], 'doc.pdf', {
      type: 'application/pdf',
    });
    const pdfRes = await importDielineFile(fakePdf);
    expect(pdfRes.ok).toBe(false);
    if (!pdfRes.ok) expect(pdfRes.code).toBe('invalid_content');

    const fakePng = new File(['not png bytes'], 'photo.png', { type: 'image/png' });
    const pngRes = await importDielineFile(fakePng);
    expect(pngRes.ok).toBe(false);
    if (!pngRes.ok) expect(pngRes.code).toBe('invalid_content');

    expect(
      validateBinarySignature(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), 'png')
    ).toBe(true);
    expect(validateBinarySignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]), 'jpg')).toBe(true);
  });

  it('rejects non-PDF-compatible .ai files with clear guidance', async () => {
    const legacyAi = new File(['%!PS-Adobe-3.0\n%%Creator: Illustrator'], 'legacy.ai');
    const res = await importDielineFile(legacyAi);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.code).toBe('ai_incompatible');
      expect(res.actionSteps?.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('separates SourceDocumentGeometry from NormalizedDielineGeometry when parsing SVG', async () => {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="10in" height="5in" viewBox="0 0 10 5">
  <g id="Outer_Group" data-name="Cut_Layer">
    <path id="cut-rect" d="M 2 1 L 8 1 L 8 4 L 2 4 Z" fill="none" stroke="#ec4899" stroke-width="0.02" />
  </g>
</svg>`;
    const res = parseSvgContent(svg, 'test-inches.svg', svg.length);
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.document.scaleToMmApplied).toBeCloseTo(25.4, 2);
      expect(res.document.sourceGeometry).toBeDefined();
      expect(res.document.normalizedGeometry).toBeDefined();
      expect(res.document.sourceGeometry?.groups).toContain('Cut_Layer');
      // Raw coordinates remain in original 2..8 inches
      expect(res.document.sourceGeometry?.rawPrimitives[0].points[0].x).toBeCloseTo(2, 1);
      // Normalized geometry shifts bounding min to pad=12mm and scales by 25.4
      expect(res.document.normalizedGeometry?.primitives[0].points[0].x).toBeCloseTo(12, 1);
      expect(res.document.widthMm).toBeCloseTo(6 * 25.4 + 24, 1);
    }
  });

  it('parses Illustrator sample SVG and CAD DXF files cleanly', async () => {
    const svgFile = createSampleIllustratorSvgFile();
    const svgRes = await importDielineFile(svgFile);
    expect(svgRes.ok).toBe(true);
    if (svgRes.ok) {
      expect(svgRes.document.primitives.length).toBeGreaterThanOrEqual(8);
      expect(svgRes.document.detectedLayers).toContain('Bleed_3mm');
      expect(svgRes.document.detectedLayers).toContain('Cut_Magenta');
    }

    const dxfFile = createSampleDxfFile();
    const dxfText = await dxfFile.text();
    const dxfRes = parseDxfContent(dxfText, dxfFile.name, dxfText.length);
    expect(dxfRes.ok).toBe(true);
    if (dxfRes.ok) {
      expect(dxfRes.document.unitDetected).toContain('Millimeters');
      expect(dxfRes.document.detectedLayers).toContain('CUT_OUTER');
      expect(dxfRes.document.detectedLayers).toContain('CREASE_SCORE');
    }
  });
});
