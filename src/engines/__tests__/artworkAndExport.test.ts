import { describe, expect, it } from 'vitest';
import { buildParametricDieline, mmToUnit, unitToMm } from '../../lib/dielineEngine';
import {
  createDefaultPackagingConfig,
  createDefaultPanelArtwork,
  projectRepository,
} from '../../lib/projectRepository';
import { DEFAULT_LINE_STYLES } from '../../types/packaging';
import { clampCropRect, computeArtworkPlacement } from '../artworkCompositor';
import {
  buildDielineDxfString,
  buildDielinePdfBytes,
  buildLayeredSvgString,
} from '../exportEngine';

describe('Parametric Dieline, Artwork Math, Export Engine & Project Repository', () => {
  it('converts dimensions accurately across mm, cm, and in and applies inner allowance', () => {
    expect(mmToUnit(25.4, 'in')).toBeCloseTo(1, 2);
    expect(unitToMm(10, 'cm')).toBeCloseTo(100, 2);

    const cfg = createDefaultPackagingConfig('mailer_box');
    cfg.dimensionsMm = { length: 200, width: 150, height: 50 };
    cfg.materialId = 'e_flute';
    cfg.thicknessMm = 1.5;

    cfg.sizeMode = 'manufacture';
    const mfg = buildParametricDieline(cfg);
    expect(mfg.effectiveLengthMm).toBe(200);

    cfg.sizeMode = 'inner';
    const inner = buildParametricDieline(cfg);
    expect(inner.effectiveLengthMm).toBe(203);
    expect(inner.effectiveWidthMm).toBe(153);
  });

  it('computes cropped and scaled artwork coordinates deterministically', () => {
    const art = createDefaultPanelArtwork('#FFFFFF');
    art.mode = 'image';
    art.fitMode = 'contain';
    art.scale = 1.5;
    art.rotationDeg = 90;
    art.cropRect = clampCropRect({ x: 0.1, y: 0.2, width: 0.5, height: 0.5 });

    const draw = computeArtworkPlacement(400, 200, 1000, 1000, art);
    expect(draw.srcX).toBe(100);
    expect(draw.srcY).toBe(200);
    expect(draw.srcW).toBe(500);
    expect(draw.srcH).toBe(500);
    expect(draw.destW).toBe(300); // contain in 400x200 => 200x200 * 1.5 scale
    expect(draw.destH).toBe(300);
    expect(draw.rotationRad).toBeCloseTo(Math.PI / 2, 4);
  });

  it('generates valid layered SVG, PDF 1.4, and ASCII DXF exports', () => {
    const cfg = createDefaultPackagingConfig('gift_bag');
    const dieline = buildParametricDieline(cfg);

    const customStyles = {
      ...DEFAULT_LINE_STYLES,
      cut: { color: '#EC4899', strokeWidthMm: 0.5, dashPattern: 'solid' as const },
    };

    const svg = buildLayeredSvgString(dieline, customStyles);
    expect(svg).toContain('<g id="Bleed">');
    expect(svg).toContain('<g id="Cut">');
    expect(svg).toContain('<g id="Crease">');
    expect(svg).toContain('stroke="#EC4899"');

    const pdfBytes = buildDielinePdfBytes(dieline, customStyles);
    const pdfText = new TextDecoder().decode(pdfBytes);
    expect(pdfText.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfText).toContain('xref');
    expect(pdfText).toContain('%%EOF');

    const dxf = buildDielineDxfString(dieline);
    expect(dxf).toContain('SECTION');
    expect(dxf).toContain('$INSUNITS');
    expect(dxf).toContain('BLEED');
    expect(dxf).toContain('CUT');
    expect(dxf).toContain('CREASE');
    expect(dxf).toContain('LWPOLYLINE');
  });

  it('supports create, rename, duplicate, and delete project lifecycle in Local Demo Mode', async () => {
    const created = await projectRepository.createProject('Test Box Alpha', 'tuck_end_box');
    expect(created.name).toBe('Test Box Alpha');

    const renamed = await projectRepository.renameProject(created.id, 'Test Box Renamed');
    expect(renamed?.name).toBe('Test Box Renamed');

    const dup = await projectRepository.duplicateProject(created.id);
    expect(dup?.name).toBe('Test Box Renamed (Copy)');
    expect(dup?.id).not.toBe(created.id);

    await projectRepository.deleteProject(created.id);
    if (dup) await projectRepository.deleteProject(dup.id);

    const { projects } = await projectRepository.listProjects();
    expect(projects.some((p) => p.id === created.id)).toBe(false);
  });
});
