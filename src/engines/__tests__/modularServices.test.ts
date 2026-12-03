import { describe, expect, it } from 'vitest';
import { buildParametricDieline } from '../../lib/dielineEngine';
import { createDefaultPackagingConfig } from '../../lib/projectRepository';
import type { RawImportedDocument } from '../../types/packaging';
import { recognizeDieline } from '../dielineRecognitionEngine';
import { buildPanelMapping } from '../panelMappingEngine';
import { DielineClassifier } from '../services/DielineClassifier';
import { DimensionExtractor } from '../services/DimensionExtractor';
import { DxfParser } from '../services/DxfParser';
import { PanelDetector } from '../services/PanelDetector';
import { PdfImporter } from '../services/PdfImporter';
import { RasterImporter } from '../services/RasterImporter';
import { SvgParser } from '../services/SvgParser';

describe('Modular Dieline Import & Recognition Services', () => {
  it('SvgParser reads viewBox, physical units (cm, pt), CSS classes, and groups while preserving source geometry', () => {
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="30cm" height="20cm" viewBox="0 0 300 200">
  <style>
    .cut-custom { stroke: #9333ea; stroke-width: 0.5; }
    .score-custom { stroke: #0284c7; stroke-dasharray: 4,2; }
  </style>
  <g id="Outer_Cut" data-name="Custom_Cut_Layer">
    <path id="p-cut" class="cut-custom" d="M 20 20 L 280 20 L 280 180 L 20 180 Z" fill="none" />
  </g>
  <g id="Score_Group" data-name="Fold_Lines">
    <line id="l-1" class="score-custom" x1="100" y1="20" x2="100" y2="180" />
    <line id="l-2" class="score-custom" x1="200" y1="20" x2="200" y2="180" />
  </g>
</svg>`;

    const res = SvgParser.parse(svg, 'carton-cm.svg', svg.length);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.document.unitDetected).toContain('cm');
    expect(res.document.scaleToMmApplied).toBeCloseTo(10 * (30 / 300), 3); // 1 viewBox unit = 1mm
    expect(res.document.sourceGeometry?.groups).toContain('Custom_Cut_Layer');
    expect(res.document.sourceGeometry?.groups).toContain('Fold_Lines');
    expect(res.document.detectedColors).toContain('#9333ea');
    expect(res.document.detectedColors).toContain('#0284c7');
    expect(res.document.primitives.filter((p) => p.isDashed)).toHaveLength(2);
    // Source coordinates preserved (starts at x=20), normalized starts at pad=12mm
    expect(res.document.sourceGeometry?.rawPrimitives[0].points[0].x).toBeCloseTo(20, 1);
    expect(res.document.normalizedGeometry?.primitives[0].points[0].x).toBeCloseTo(12, 1);
  });

  it('DielineClassifier supports non-standard print-shop colors and reports low confidence with reasons on uniform solid SVGs', () => {
    const uniformSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 160">
      <g id="Layer_A">
        <rect x="10" y="10" width="220" height="140" fill="none" stroke="#334155" />
        <line x1="80" y1="10" x2="80" y2="150" stroke="#334155" />
      </g>
    </svg>`;

    const parsed = SvgParser.parse(uniformSvg, 'uniform-solid.svg', uniformSvg.length);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    // Without physical width/height and with uniform solid color, warnings + low/medium confidence must trigger
    expect(parsed.document.warnings.length).toBeGreaterThanOrEqual(2);

    const defaultRules = DielineClassifier.buildDefaultRecognitionRules(parsed.document);
    const recognizedLow = recognizeDieline(parsed.document, defaultRules, 'mm');
    expect(recognizedLow.overallConfidence).toBeLessThan(0.75);
    expect(recognizedLow.confidenceLevel).not.toBe('high');
    expect(recognizedLow.confirmationReasons.length).toBeGreaterThanOrEqual(1);

    // Non-standard purple/slate color can be configured by the user as crease
    const customRules = {
      ...defaultRules,
      colorMappings: { '#334155': 'crease' as const },
    };
    const classifiedCustom = DielineClassifier.classifyPrimitives(parsed.document, customRules);
    expect(classifiedCustom.every((c) => c.role === 'crease')).toBe(true);
  });

  it('PdfImporter validates PDF signatures and finds embedded PDF stream in AI bytes', () => {
    const validPdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    const invalidPdf = new Uint8Array([0x3c, 0x73, 0x76, 0x67, 0x3e]);
    expect(PdfImporter.validatePdfSignature(validPdf)).toBe(true);
    expect(PdfImporter.validatePdfSignature(invalidPdf)).toBe(false);

    const prefixedAi = new Uint8Array([0x00, 0x01, 0x02, 0x25, 0x50, 0x44, 0x46, 0x2d]);
    expect(PdfImporter.findPdfSignatureOffset(prefixedAi)).toBe(3);
  });

  it('DxfParser extracts CAD units, layers, and dashed linetypes', () => {
    const dxf = `0\nSECTION\n2\nHEADER\n9\n$INSUNITS\n70\n5\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\nCUT_BORDER\n62\n5\n10\n0\n20\n0\n11\n20\n21\n0\n0\nLINE\n8\nFOLD_LINE\n62\n1\n6\nDASHED\n10\n10\n20\n0\n11\n10\n21\n15\n0\nENDSEC\n0\nEOF`;
    const res = DxfParser.parse(dxf, 'box-cm.dxf', dxf.length);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.document.scaleToMmApplied).toBe(10); // cm -> mm
    expect(res.document.detectedLayers).toEqual(expect.arrayContaining(['CUT_BORDER', 'FOLD_LINE']));
    expect(res.document.primitives.some((p) => p.isDashed)).toBe(true);
  });

  it('RasterImporter validates PNG and JPG magic bytes accurately', () => {
    expect(
      RasterImporter.validateSignature(
        new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        'png'
      )
    ).toBe(true);
    expect(RasterImporter.validateSignature(new Uint8Array([0xff, 0xd8, 0xff, 0xe1]), 'jpg')).toBe(
      true
    );
    expect(RasterImporter.validateSignature(new Uint8Array([0x00, 0x00, 0x00]), 'jpg')).toBe(false);
  });

  it('PanelDetector preserves calibrated manualPanels and applies boundary overrides, additions, and removals', () => {
    const manualDoc: RawImportedDocument = {
      id: 'photo-manual-test',
      fileName: 'photo-scan.png',
      fileSizeBytes: 1024,
      format: 'png',
      unitDetected: 'Estimasi Foto · Skala Ref 200 mm',
      scaleToMmApplied: 0.5,
      widthMm: 260,
      heightMm: 180,
      primitives: [
        {
          id: 'p1',
          kind: 'polyline',
          points: [
            { x: 12, y: 12 },
            { x: 248, y: 12 },
            { x: 248, y: 168 },
            { x: 12, y: 168 },
          ],
          closed: true,
          strokeColor: '#1d4ed8',
          strokeWidthMm: 0.5,
          isDashed: false,
          layerName: 'Photo_Cut_Estimate',
        },
      ],
      detectedColors: ['#1d4ed8'],
      detectedLayers: ['Photo_Cut_Estimate'],
      isPhotoEstimate: true,
      manualPanels: [
        { id: 'mp-1', name: 'Bottom Base', role: 'bottom', x: 60, y: 20, width: 120, height: 100 },
        { id: 'mp-2', name: 'Right Wall', role: 'right', x: 180, y: 20, width: 50, height: 100 },
      ],
      warnings: ['Estimasi foto'],
    };

    const rules = DielineClassifier.buildDefaultRecognitionRules(manualDoc);
    const recognized = recognizeDieline(manualDoc, rules, 'mm');

    expect(recognized.geometry.panels).toHaveLength(2);
    expect(recognized.geometry.panels[0].id).toBe('mp-1');
    expect(recognized.confirmationReasons.length).toBeGreaterThanOrEqual(1);

    const dims = DimensionExtractor.extract(manualDoc, recognized.geometry.panels, 'mm');
    expect(dims.inferredDimensionsMm.length).toBe(120);
    expect(dims.callouts).toHaveLength(2);

    // Now test manual panel boundary overrides, additions, and removals in PanelDetector & PanelMappingEngine
    const baseGeom = buildParametricDieline(createDefaultPackagingConfig('mailer_box'));
    const corrected = PanelDetector.applyPanelBoundaryCorrections(baseGeom.panels, {
      anchorPanelId: null,
      overrides: {},
      boundaryOverrides: {
        bottom: { width: 340, height: 225 },
      },
      addedPanels: [
        { id: 'extra-tab', name: 'Custom Tab', role: 'flap', x: 10, y: 10, width: 45, height: 30 },
      ],
      removedPanelIds: ['front'],
    });

    expect(corrected.find((p) => p.id === 'front')).toBeUndefined();
    expect(corrected.find((p) => p.id === 'bottom')?.width).toBe(340);
    expect(corrected.find((p) => p.id === 'extra-tab')?.name).toBe('Custom Tab');

    const mapping = buildPanelMapping(baseGeom, {
      anchorPanelId: null,
      overrides: {},
      boundaryOverrides: { bottom: { width: 340 } },
      removedPanelIds: ['front'],
    });
    expect(mapping.nodes.find((n) => n.id === 'front')).toBeUndefined();
    expect(mapping.nodes.find((n) => n.id === 'bottom')?.width).toBe(340);
  });
});
