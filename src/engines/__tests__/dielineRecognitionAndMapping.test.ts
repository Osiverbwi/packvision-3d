import { describe, expect, it } from 'vitest';
import { buildParametricDieline } from '../../lib/dielineEngine';
import { createDefaultPackagingConfig } from '../../lib/projectRepository';
import { buildDefaultRecognitionRules, recognizeDieline } from '../dielineRecognitionEngine';
import { parseSvgContent } from '../fileImportEngine';
import { buildPanelMapping } from '../panelMappingEngine';

describe('Dieline Recognition & Panel Mapping Engines', () => {
  it('classifies lines by layer name, dash pattern, and manual override without relying solely on color', () => {
    // Monochrome black SVG using only layer names & dashed stroke attributes
    const monoSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="320mm" height="220mm" viewBox="0 0 320 220">
      <g id="Margin_Layer" data-name="Bleed_Layer">
        <rect x="10" y="10" width="300" height="200" fill="none" stroke="#000000" stroke-width="0.4" />
      </g>
      <g id="Outer_Trim" data-name="Die_Cut">
        <rect x="20" y="20" width="280" height="180" fill="none" stroke="#000000" stroke-width="0.5" />
      </g>
      <g id="Generic_Group" data-name="Score_Lines">
        <line x1="90" y1="20" x2="90" y2="200" stroke="#000000" stroke-width="0.4" stroke-dasharray="4 2" />
        <line x1="210" y1="20" x2="210" y2="200" stroke="#000000" stroke-width="0.4" stroke-dasharray="4 2" />
        <line x1="20" y1="70" x2="300" y2="70" stroke="#000000" stroke-width="0.4" stroke-dasharray="4 2" />
        <line x1="20" y1="150" x2="300" y2="150" stroke="#000000" stroke-width="0.4" stroke-dasharray="4 2" />
      </g>
    </svg>`;

    const parsed = parseSvgContent(monoSvg, 'mono.svg', monoSvg.length);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;

    const rules = buildDefaultRecognitionRules(parsed.document);
    const recognized = recognizeDieline(parsed.document, rules, 'mm');

    expect(recognized.stats.bleedCount).toBe(1);
    expect(recognized.stats.cutCount).toBe(1);
    expect(recognized.stats.creaseCount).toBe(4);
    expect(recognized.stats.panelBoundaryCount).toBeGreaterThanOrEqual(4);

    // Test manual primitive override
    const firstId = parsed.document.primitives[0].id;
    const overridden = recognizeDieline(
      parsed.document,
      { ...rules, manualOverrides: { [firstId]: 'glue_flap' } },
      'mm'
    );
    const matched = overridden.classified.find((c) => c.primitive.id === firstId);
    expect(matched?.role).toBe('glue_flap');
    expect(matched?.matchedBy).toBe('manual');
    expect(matched?.confidence).toBe(1);
  });

  it('builds a connected BFS hinge tree from parametric and imported panels', () => {
    const config = createDefaultPackagingConfig('mailer_box');
    const dieline = buildParametricDieline(config);
    const mapping = buildPanelMapping(dieline, { anchorPanelId: null, overrides: {} });

    expect(mapping.anchorPanelId).toBe('bottom');
    expect(mapping.unconnectedPanelIds).toEqual([]);
    expect(mapping.nodes.length).toBe(dieline.panels.length);

    const frontNode = mapping.nodes.find((n) => n.id === 'front');
    expect(frontNode?.parentId).toBe('bottom');
    expect(frontNode?.hingeEdge).toBe('bottom');
  });

  it('respects user anchor reassignment and panel angle overrides', () => {
    const config = createDefaultPackagingConfig('tuck_end_box');
    const dieline = buildParametricDieline(config);
    const mapping = buildPanelMapping(dieline, {
      anchorPanelId: 'front',
      overrides: {
        right: { foldAngleDeg: 75, name: 'Custom Right Flap' },
      },
    });

    expect(mapping.anchorPanelId).toBe('front');
    const right = mapping.nodes.find((n) => n.id === 'right');
    expect(right?.foldAngleDeg).toBe(75);
    expect(right?.name).toBe('Custom Right Flap');
  });
});
