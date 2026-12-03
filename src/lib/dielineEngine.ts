import type {
  DielineGeometry,
  DielineLine,
  DielinePolygon,
  DimensionCallout,
  MaterialId,
  MaterialSpec,
  PackagingConfig,
  PanelRegion,
  TemplateId,
  TemplatePreset,
  UnitSystem,
} from '../types/packaging';

export const MATERIAL_SPECS: Record<MaterialId, MaterialSpec> = {
  kraft_250: {
    id: 'kraft_250',
    name: 'Kraft Paper',
    shortDesc: 'Kertas kraft natural berserat untuk paper bag & kotak ramah lingkungan',
    defaultThicknessMm: 0.35,
    minThicknessMm: 0.2,
    maxThicknessMm: 0.7,
    stepMm: 0.05,
    baseColor: '#C5A47E',
    innerColor: '#BA9870',
    edgeColor: '#9E7D57',
    roughness: 0.88,
    metalness: 0.01,
    isCorrugated: false,
  },
  coated_paper: {
    id: 'coated_paper',
    name: 'Coated Paper',
    shortDesc: 'Kertas karton berlapis halus untuk cetakan warna tajam',
    defaultThicknessMm: 0.4,
    minThicknessMm: 0.25,
    maxThicknessMm: 0.75,
    stepMm: 0.05,
    baseColor: '#F6F7F9',
    innerColor: '#EDEFF3',
    edgeColor: '#D6DBE3',
    roughness: 0.34,
    metalness: 0.04,
    isCorrugated: false,
  },
  matte_paper: {
    id: 'matte_paper',
    name: 'Matte Paper',
    shortDesc: 'Kertas doff halus anti-silau untuk kemasan premium',
    defaultThicknessMm: 0.4,
    minThicknessMm: 0.25,
    maxThicknessMm: 0.75,
    stepMm: 0.05,
    baseColor: '#F3F2EE',
    innerColor: '#E9E7E1',
    edgeColor: '#CFCBC2',
    roughness: 0.76,
    metalness: 0.02,
    isCorrugated: false,
  },
  glossy_paper: {
    id: 'glossy_paper',
    name: 'Glossy Paper',
    shortDesc: 'Kertas laminasi kilap reflektif untuk kemasan ritel & gift bag',
    defaultThicknessMm: 0.38,
    minThicknessMm: 0.25,
    maxThicknessMm: 0.7,
    stepMm: 0.05,
    baseColor: '#FFFFFF',
    innerColor: '#F1F5F9',
    edgeColor: '#CBD5E1',
    roughness: 0.16,
    metalness: 0.06,
    isCorrugated: false,
  },
  e_flute: {
    id: 'e_flute',
    name: 'E-flute Corrugated Board',
    shortDesc: 'Gelombang halus E-flute untuk mailer box & karton kokoh',
    defaultThicknessMm: 1.5,
    minThicknessMm: 1.0,
    maxThicknessMm: 2.2,
    stepMm: 0.1,
    baseColor: '#C8A984',
    innerColor: '#B8946B',
    edgeColor: '#8F6C46',
    roughness: 0.86,
    metalness: 0.02,
    isCorrugated: true,
  },
  b_flute: {
    id: 'b_flute',
    name: 'B-flute Corrugated',
    shortDesc: 'Karton bergelombang tebal untuk pengiriman berat',
    defaultThicknessMm: 3.0,
    minThicknessMm: 2.2,
    maxThicknessMm: 3.5,
    stepMm: 0.1,
    baseColor: '#BE9B72',
    innerColor: '#AC8860',
    edgeColor: '#7D5C38',
    roughness: 0.9,
    metalness: 0.02,
    isCorrugated: true,
  },
  art_carton_350: {
    id: 'art_carton_350',
    name: 'Art Carton 350gsm',
    shortDesc: 'Karton putih halus berlapis untuk folding box',
    defaultThicknessMm: 0.45,
    minThicknessMm: 0.3,
    maxThicknessMm: 0.7,
    stepMm: 0.05,
    baseColor: '#F5F6F8',
    innerColor: '#ECEEF2',
    edgeColor: '#D4D8E0',
    roughness: 0.42,
    metalness: 0.04,
    isCorrugated: false,
  },
  rigid_board: {
    id: 'rigid_board',
    name: 'Rigid Greyboard',
    shortDesc: 'Karton keras premium untuk kemasan kotak kaku',
    defaultThicknessMm: 2.0,
    minThicknessMm: 1.5,
    maxThicknessMm: 3.0,
    stepMm: 0.1,
    baseColor: '#E8E6E1',
    innerColor: '#D8D4CC',
    edgeColor: '#A9A398',
    roughness: 0.7,
    metalness: 0.03,
    isCorrugated: false,
  },
};

export const TEMPLATE_PRESETS: Record<TemplateId, TemplatePreset> = {
  mailer_box: {
    id: 'mailer_box',
    name: 'Mailer Box',
    code: 'FEFCO 0427',
    description: 'Kotak lipat E-flute dengan lidah pengunci depan dan sayap debu samping.',
    defaultDimensionsMm: { length: 240, width: 170, height: 62 },
    defaultMaterial: 'e_flute',
  },
  tuck_end_box: {
    id: 'tuck_end_box',
    name: 'Rectangular Folding Carton',
    code: 'ECMA A20.20',
    description: 'Kemasan karton lipat persegi dengan tutup atas-bawah, dust flap, dan seam perekat.',
    defaultDimensionsMm: { length: 110, width: 70, height: 165 },
    defaultMaterial: 'coated_paper',
  },
  gift_bag: {
    id: 'gift_bag',
    name: 'Paper Gift Bag',
    code: 'BAG-101',
    description: 'Tas kertas dengan lipatan gusset samping, turnover cuff atas, dan tali pegangan.',
    defaultDimensionsMm: { length: 140, width: 80, height: 260 },
    defaultMaterial: 'kraft_250',
  },
  sleeve_box: {
    id: 'sleeve_box',
    name: 'Sleeve Box',
    code: 'SLV-204',
    description: 'Kemasan selongsong geser dengan sabuk pengunci luar dan baki penampung dalam.',
    defaultDimensionsMm: { length: 180, width: 110, height: 42 },
    defaultMaterial: 'coated_paper',
  },
};

const MM_PER_INCH = 25.4;

export function mmToUnit(mm: number, unit: UnitSystem): number {
  if (unit === 'in') {
    return Number((mm / MM_PER_INCH).toFixed(2));
  }
  if (unit === 'cm') {
    return Number((mm / 10).toFixed(2));
  }
  return Number(mm.toFixed(1));
}

export function unitToMm(value: number, unit: UnitSystem): number {
  if (unit === 'in') {
    return value * MM_PER_INCH;
  }
  if (unit === 'cm') {
    return value * 10;
  }
  return value;
}

export function formatDim(mm: number, unit: UnitSystem): string {
  if (unit === 'in') {
    return `${(mm / MM_PER_INCH).toFixed(2)} in`;
  }
  if (unit === 'cm') {
    const cm = mm / 10;
    const roundedCm = Math.abs(cm - Math.round(cm)) < 0.05 ? Math.round(cm) : Number(cm.toFixed(1));
    return `${roundedCm} cm`;
  }
  const rounded = Math.abs(mm - Math.round(mm)) < 0.05 ? Math.round(mm) : Number(mm.toFixed(1));
  return `${rounded} mm`;
}

function ptsToPath(points: Array<[number, number]>, close = true): string {
  if (points.length === 0) return '';
  const commands = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`);
  if (close) commands.push('Z');
  return commands.join(' ');
}

/**
 * Generates clean, production-oriented parametric dieline paths in millimeters.
 */
export function buildParametricDieline(config: PackagingConfig): DielineGeometry {
  const { templateId, dimensionsMm, sizeMode, thicknessMm, unit } = config;
  const bleed = 3;

  // Inner dimensions add material allowance to crease-to-crease manufacture sizing
  const allowance = sizeMode === 'inner' ? thicknessMm * 2 : 0;
  const L = Math.max(30, dimensionsMm.length + allowance);
  const W = Math.max(25, dimensionsMm.width + allowance);
  const H = Math.max(20, dimensionsMm.height + (sizeMode === 'inner' ? thicknessMm : 0));

  if (templateId === 'mailer_box') {
    return buildMailerBoxDieline(L, W, H, bleed, unit);
  }
  if (templateId === 'tuck_end_box') {
    return buildTuckEndBoxDieline(L, W, H, bleed, unit);
  }
  if (templateId === 'sleeve_box') {
    return buildSleeveBoxDieline(L, W, H, bleed, unit);
  }
  return buildGiftBagDieline(L, W, H, bleed, unit);
}

function buildMailerBoxDieline(
  L: number,
  W: number,
  H: number,
  bleed: number,
  unit: UnitSystem
): DielineGeometry {
  const pad = 16;
  const dustH = Math.min(H * 0.82, W * 0.34);
  const earW = Math.min(H * 0.68, 34);
  const frontTuck = Math.min(H * 0.85, 42);
  const rollWall = H * 0.92;
  const sideInner = H * 0.92;

  // Layout origin for Bottom panel
  const bx = pad + sideInner + H;
  const by = pad + frontTuck + W + H;

  const sheetWidthMm = bx + L + H + sideInner + pad;
  const sheetHeightMm = by + W + H + rollWall + pad;

  const xL = bx;
  const xR = bx + L;
  const yT = by;
  const yB = by + W;

  const tabNotch = Math.min(10, L * 0.08);
  const chamfer = Math.min(8, H * 0.2);

  // Continuous outer cut contour (clockwise starting top-left of front tuck)
  const outerPts: Array<[number, number]> = [
    // Top Tuck Flap
    [xL + chamfer, pad + chamfer],
    [xL + chamfer + 6, pad],
    [xR - chamfer - 6, pad],
    [xR - chamfer, pad + chamfer],
    [xR, pad + frontTuck],
    // Right Top Lid Ear
    [xR + earW, pad + frontTuck + chamfer],
    [xR + earW, pad + frontTuck + W - chamfer],
    [xR, pad + frontTuck + W],
    // Back Wall right edge down to Back-Right dust flap
    [xR, yT - dustH],
    [xR + H - 2, yT - dustH + chamfer],
    [xR + H, yT],
    // Right Wall + Side Inner roll-over
    [xR + H + sideInner, yT + 4],
    [xR + H + sideInner, yB - 4],
    [xR + H, yB],
    // Front-Right dust flap
    [xR + H - 2, yB + dustH - chamfer],
    [xR, yB + dustH],
    // Front Wall + Roll-over inner front wall
    [xR, yB + H],
    [xR - 4, yB + H + rollWall],
    [xR - L * 0.25, yB + H + rollWall],
    [xR - L * 0.25 - 4, yB + H + rollWall - tabNotch],
    [xL + L * 0.25 + 4, yB + H + rollWall - tabNotch],
    [xL + L * 0.25, yB + H + rollWall],
    [xL + 4, yB + H + rollWall],
    [xL, yB + H],
    // Front-Left dust flap
    [xL, yB + dustH],
    [xL - H + 2, yB + dustH - chamfer],
    [xL - H, yB],
    // Left Wall + Side Inner roll-over
    [xL - H - sideInner, yB - 4],
    [xL - H - sideInner, yT + 4],
    [xL - H, yT],
    // Back-Left dust flap
    [xL - H + 2, yT - dustH + chamfer],
    [xL, yT - dustH],
    // Left Top Lid Ear
    [xL, pad + frontTuck + W],
    [xL - earW, pad + frontTuck + W - chamfer],
    [xL - earW, pad + frontTuck + chamfer],
    [xL, pad + frontTuck],
  ];

  // Offset bleed approximation around bounding silhouette
  const bleedPts = offsetPolygonOutward(outerPts, bleed);

  const cutPaths: DielinePolygon[] = [{ id: 'mailer-cut', d: ptsToPath(outerPts), layer: 'cut' }];
  const bleedPaths: DielinePolygon[] = [{ id: 'mailer-bleed', d: ptsToPath(bleedPts), layer: 'bleed' }];

  const creaseLines: DielineLine[] = [
    // Bottom box rectangle
    { id: 'c-bot-top', x1: xL, y1: yT, x2: xR, y2: yT, layer: 'crease' },
    { id: 'c-bot-bot', x1: xL, y1: yB, x2: xR, y2: yB, layer: 'crease' },
    { id: 'c-bot-left', x1: xL, y1: yT, x2: xL, y2: yB, layer: 'crease' },
    { id: 'c-bot-right', x1: xR, y1: yT, x2: xR, y2: yB, layer: 'crease' },
    // Back wall -> Top lid -> Tuck flap
    { id: 'c-back-top', x1: xL, y1: yT - H, x2: xR, y2: yT - H, layer: 'crease' },
    { id: 'c-lid-top', x1: xL, y1: pad + frontTuck, x2: xR, y2: pad + frontTuck, layer: 'crease' },
    // Lid ears
    { id: 'c-ear-left', x1: xL, y1: pad + frontTuck, x2: xL, y2: yT - H, layer: 'crease' },
    { id: 'c-ear-right', x1: xR, y1: pad + frontTuck, x2: xR, y2: yT - H, layer: 'crease' },
    // Front wall -> Roll-over
    { id: 'c-front-roll', x1: xL, y1: yB + H, x2: xR, y2: yB + H, layer: 'crease' },
    // Left & Right inner roll-overs
    { id: 'c-left-inner', x1: xL - H, y1: yT, x2: xL - H, y2: yB, layer: 'crease' },
    { id: 'c-right-inner', x1: xR + H, y1: yT, x2: xR + H, y2: yB, layer: 'crease' },
  ];

  const panels: PanelRegion[] = [
    {
      id: 'bottom',
      name: 'Bottom Base',
      role: 'bottom',
      x: xL,
      y: yT,
      width: L,
      height: W,
      parentId: null,
      hingeEdge: null,
      foldDirection: 'valley',
      defaultFoldAngleDeg: 0,
    },
    {
      id: 'back',
      name: 'Back Wall',
      role: 'back',
      x: xL,
      y: yT - H,
      width: L,
      height: H,
      parentId: 'bottom',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'top',
      name: 'Top Lid',
      role: 'top',
      x: xL,
      y: pad + frontTuck,
      width: L,
      height: W,
      parentId: 'back',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'top_tuck',
      name: 'Front Tuck Flap',
      role: 'flap',
      x: xL,
      y: pad,
      width: L,
      height: frontTuck,
      parentId: 'top',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 93,
      isInternal: true,
      polygonMm: [
        [xL, pad + frontTuck],
        [xL + chamfer, pad + chamfer],
        [xL + chamfer + 6, pad],
        [xR - chamfer - 6, pad],
        [xR - chamfer, pad + chamfer],
        [xR, pad + frontTuck],
      ],
    },
    {
      id: 'ear_left',
      name: 'Top Ear Left',
      role: 'flap',
      x: xL - earW,
      y: pad + frontTuck,
      width: earW,
      height: W,
      parentId: 'top',
      hingeEdge: 'left',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 92,
      isInternal: true,
      polygonMm: [
        [xL, pad + frontTuck],
        [xL, pad + frontTuck + W],
        [xL - earW, pad + frontTuck + W - chamfer],
        [xL - earW, pad + frontTuck + chamfer],
      ],
    },
    {
      id: 'ear_right',
      name: 'Top Ear Right',
      role: 'flap',
      x: xR,
      y: pad + frontTuck,
      width: earW,
      height: W,
      parentId: 'top',
      hingeEdge: 'right',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 92,
      isInternal: true,
      polygonMm: [
        [xR, pad + frontTuck],
        [xR + earW, pad + frontTuck + chamfer],
        [xR + earW, pad + frontTuck + W - chamfer],
        [xR, pad + frontTuck + W],
      ],
    },
    {
      id: 'front',
      name: 'Front Wall',
      role: 'front',
      x: xL,
      y: yB,
      width: L,
      height: H,
      parentId: 'bottom',
      hingeEdge: 'bottom',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'front_roll',
      name: 'Front Inner Roll',
      role: 'flap',
      x: xL,
      y: yB + H,
      width: L,
      height: rollWall,
      parentId: 'front',
      hingeEdge: 'bottom',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 179,
      isInternal: true,
      polygonMm: [
        [xL, yB + H],
        [xR, yB + H],
        [xR - 4, yB + H + rollWall],
        [xR - L * 0.25, yB + H + rollWall],
        [xR - L * 0.25 - 4, yB + H + rollWall - tabNotch],
        [xL + L * 0.25 + 4, yB + H + rollWall - tabNotch],
        [xL + L * 0.25, yB + H + rollWall],
        [xL + 4, yB + H + rollWall],
      ],
    },
    {
      id: 'left',
      name: 'Left Wall',
      role: 'left',
      x: xL - H,
      y: yT,
      width: H,
      height: W,
      parentId: 'bottom',
      hingeEdge: 'left',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'left_inner',
      name: 'Left Inner Roll',
      role: 'flap',
      x: xL - H - sideInner,
      y: yT,
      width: sideInner,
      height: W,
      parentId: 'left',
      hingeEdge: 'left',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 179,
      isInternal: true,
      polygonMm: [
        [xL - H, yT],
        [xL - H, yB],
        [xL - H - sideInner, yB - 4],
        [xL - H - sideInner, yT + 4],
      ],
    },
    {
      id: 'dust_left_back',
      name: 'Left Back Dust Flap',
      role: 'flap',
      x: xL - H,
      y: yT - dustH,
      width: H,
      height: dustH,
      parentId: 'left',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xL - H, yT],
        [xL - H + 2, yT - dustH + chamfer],
        [xL, yT - dustH],
        [xL, yT],
      ],
    },
    {
      id: 'dust_left_front',
      name: 'Left Front Dust Flap',
      role: 'flap',
      x: xL - H,
      y: yB,
      width: H,
      height: dustH,
      parentId: 'left',
      hingeEdge: 'bottom',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xL - H, yB],
        [xL, yB],
        [xL, yB + dustH],
        [xL - H + 2, yB + dustH - chamfer],
      ],
    },
    {
      id: 'right',
      name: 'Right Wall',
      role: 'right',
      x: xR,
      y: yT,
      width: H,
      height: W,
      parentId: 'bottom',
      hingeEdge: 'right',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'right_inner',
      name: 'Right Inner Roll',
      role: 'flap',
      x: xR + H,
      y: yT,
      width: sideInner,
      height: W,
      parentId: 'right',
      hingeEdge: 'right',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 179,
      isInternal: true,
      polygonMm: [
        [xR + H, yT],
        [xR + H + sideInner, yT + 4],
        [xR + H + sideInner, yB - 4],
        [xR + H, yB],
      ],
    },
    {
      id: 'dust_right_back',
      name: 'Right Back Dust Flap',
      role: 'flap',
      x: xR,
      y: yT - dustH,
      width: H,
      height: dustH,
      parentId: 'right',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xR, yT],
        [xR, yT - dustH],
        [xR + H - 2, yT - dustH + chamfer],
        [xR + H, yT],
      ],
    },
    {
      id: 'dust_right_front',
      name: 'Right Front Dust Flap',
      role: 'flap',
      x: xR,
      y: yB,
      width: H,
      height: dustH,
      parentId: 'right',
      hingeEdge: 'bottom',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xR, yB],
        [xR + H, yB],
        [xR + H - 2, yB + dustH - chamfer],
        [xR, yB + dustH],
      ],
    },
  ];

  const dimensions: DimensionCallout[] = [
    {
      id: 'dim-L',
      axis: 'L',
      label: formatDim(L, unit),
      x1: xL,
      y1: yT + W * 0.65,
      x2: xR,
      y2: yT + W * 0.65,
      textX: xL + L / 2,
      textY: yT + W * 0.65 - 6,
    },
    {
      id: 'dim-W',
      axis: 'W',
      label: formatDim(W, unit),
      x1: xL + L * 0.45,
      y1: yT,
      x2: xL + L * 0.45,
      y2: yB,
      textX: xL + L * 0.45 + 6,
      textY: yT + W / 2,
      vertical: true,
    },
    {
      id: 'dim-H',
      axis: 'H',
      label: formatDim(H, unit),
      x1: xR,
      y1: yT + W * 0.35,
      x2: xR + H,
      y2: yT + W * 0.35,
      textX: xR + H / 2,
      textY: yT + W * 0.35 - 6,
    },
  ];

  return {
    templateId: 'mailer_box',
    sheetWidthMm,
    sheetHeightMm,
    effectiveLengthMm: L,
    effectiveWidthMm: W,
    effectiveHeightMm: H,
    bleedOffsetMm: bleed,
    cutPaths,
    creaseLines,
    bleedPaths,
    holes: [],
    dimensions,
    panels,
    sheetAreaCm2: Number(((sheetWidthMm * sheetHeightMm) / 100).toFixed(1)),
  };
}

function buildTuckEndBoxDieline(
  L: number,
  W: number,
  H: number,
  bleed: number,
  unit: UnitSystem
): DielineGeometry {
  const pad = 16;
  const glueW = Math.min(18, Math.max(12, W * 0.25));
  const tuckH = Math.min(26, Math.max(15, W * 0.32));
  const dustH = Math.min(W * 0.68, L * 0.45);
  const topSpace = W + tuckH;

  const xGlue = pad;
  const xFront = xGlue + glueW;
  const xRight = xFront + L;
  const xBack = xRight + W;
  const xLeft = xBack + L;
  const xEnd = xLeft + W;

  const yTop = pad + topSpace;
  const yBot = yTop + H;

  const sheetWidthMm = xEnd + pad;
  const sheetHeightMm = yBot + topSpace + pad;
  const r = 6;

  const outerPts: Array<[number, number]> = [
    // Glue flap left
    [xGlue, yTop + 6],
    [xFront, yTop],
    // Top Lid + Tuck over Front
    [xFront, pad + tuckH],
    [xFront + r, pad],
    [xRight - r, pad],
    [xRight, pad + tuckH],
    [xRight, yTop],
    // Top Dust Flap over Right Side
    [xRight + 3, yTop - dustH],
    [xBack - 5, yTop - dustH],
    [xBack, yTop],
    // Across Back top edge
    [xLeft, yTop],
    // Top Dust Flap over Left Side
    [xLeft + 3, yTop - dustH],
    [xEnd - 5, yTop - dustH],
    [xEnd, yTop],
    // Rightmost edge down
    [xEnd, yBot],
    // Bottom Dust Flap under Left Side
    [xEnd - 5, yBot + dustH],
    [xLeft + 3, yBot + dustH],
    [xLeft, yBot],
    // Bottom Lid + Tuck under Back
    [xLeft, yBot + W],
    [xLeft - r, yBot + W + tuckH],
    [xBack + r, yBot + W + tuckH],
    [xBack, yBot + W],
    [xBack, yBot],
    // Bottom Dust Flap under Right Side
    [xBack - 5, yBot + dustH],
    [xRight + 3, yBot + dustH],
    [xRight, yBot],
    // Across Front bottom edge
    [xFront, yBot],
    [xGlue, yBot - 6],
  ];

  const bleedPts = offsetPolygonOutward(outerPts, bleed);

  const creaseLines: DielineLine[] = [
    // Vertical body folds
    { id: 'c-glue', x1: xFront, y1: yTop, x2: xFront, y2: yBot, layer: 'crease' },
    { id: 'c-fr', x1: xRight, y1: yTop, x2: xRight, y2: yBot, layer: 'crease' },
    { id: 'c-rb', x1: xBack, y1: yTop, x2: xBack, y2: yBot, layer: 'crease' },
    { id: 'c-bl', x1: xLeft, y1: yTop, x2: xLeft, y2: yBot, layer: 'crease' },
    // Horizontal top creases
    { id: 'c-top-front', x1: xFront, y1: yTop, x2: xEnd, y2: yTop, layer: 'crease' },
    { id: 'c-top-tuck', x1: xFront, y1: pad + tuckH, x2: xRight, y2: pad + tuckH, layer: 'crease' },
    // Horizontal bottom creases
    { id: 'c-bot-all', x1: xFront, y1: yBot, x2: xEnd, y2: yBot, layer: 'crease' },
    { id: 'c-bot-tuck', x1: xBack, y1: yBot + W, x2: xLeft, y2: yBot + W, layer: 'crease' },
  ];

  const panels: PanelRegion[] = [
    {
      id: 'bottom_lid',
      name: 'Bottom Lid',
      role: 'bottom',
      x: xBack,
      y: yBot,
      width: L,
      height: W,
      parentId: null,
      hingeEdge: null,
      foldDirection: 'valley',
      defaultFoldAngleDeg: 0,
    },
    {
      id: 'bottom_tuck',
      name: 'Bottom Tuck Flap',
      role: 'flap',
      x: xBack,
      y: yBot + W,
      width: L,
      height: tuckH,
      parentId: 'bottom_lid',
      hingeEdge: 'bottom',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 93,
      isInternal: true,
      polygonMm: [
        [xBack, yBot + W],
        [xLeft, yBot + W],
        [xLeft - r, yBot + W + tuckH],
        [xBack + r, yBot + W + tuckH],
      ],
    },
    {
      id: 'back',
      name: 'Back Panel',
      role: 'back',
      x: xBack,
      y: yTop,
      width: L,
      height: H,
      parentId: 'bottom_lid',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'right',
      name: 'Right Side',
      role: 'right',
      x: xRight,
      y: yTop,
      width: W,
      height: H,
      parentId: 'back',
      hingeEdge: 'left',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'left',
      name: 'Left Side',
      role: 'left',
      x: xLeft,
      y: yTop,
      width: W,
      height: H,
      parentId: 'back',
      hingeEdge: 'right',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'front',
      name: 'Front Panel',
      role: 'front',
      x: xFront,
      y: yTop,
      width: L,
      height: H,
      parentId: 'right',
      hingeEdge: 'left',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'glue',
      name: 'Glue Flap',
      role: 'glue_flap',
      x: xGlue,
      y: yTop,
      width: glueW,
      height: H,
      parentId: 'front',
      hingeEdge: 'left',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 92,
      isInternal: true,
      polygonMm: [
        [xGlue, yTop + 6],
        [xFront, yTop],
        [xFront, yBot],
        [xGlue, yBot - 6],
      ],
    },
    {
      id: 'top_lid',
      name: 'Top Lid',
      role: 'top',
      x: xFront,
      y: pad + tuckH,
      width: L,
      height: W,
      parentId: 'front',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 90,
    },
    {
      id: 'top_tuck',
      name: 'Top Tuck Flap',
      role: 'flap',
      x: xFront,
      y: pad,
      width: L,
      height: tuckH,
      parentId: 'top_lid',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 93,
      isInternal: true,
      polygonMm: [
        [xFront, pad + tuckH],
        [xFront + r, pad],
        [xRight - r, pad],
        [xRight, pad + tuckH],
      ],
    },
    {
      id: 'top_dust_right',
      name: 'Top Dust Flap (R)',
      role: 'flap',
      x: xRight,
      y: yTop - dustH,
      width: W,
      height: dustH,
      parentId: 'right',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xRight, yTop],
        [xRight + 3, yTop - dustH],
        [xBack - 5, yTop - dustH],
        [xBack, yTop],
      ],
    },
    {
      id: 'bottom_dust_right',
      name: 'Bottom Dust Flap (R)',
      role: 'flap',
      x: xRight,
      y: yBot,
      width: W,
      height: dustH,
      parentId: 'right',
      hingeEdge: 'bottom',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xRight, yBot],
        [xBack, yBot],
        [xBack - 5, yBot + dustH],
        [xRight + 3, yBot + dustH],
      ],
    },
    {
      id: 'top_dust_left',
      name: 'Top Dust Flap (L)',
      role: 'flap',
      x: xLeft,
      y: yTop - dustH,
      width: W,
      height: dustH,
      parentId: 'left',
      hingeEdge: 'top',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xLeft, yTop],
        [xLeft + 3, yTop - dustH],
        [xEnd - 5, yTop - dustH],
        [xEnd, yTop],
      ],
    },
    {
      id: 'bottom_dust_left',
      name: 'Bottom Dust Flap (L)',
      role: 'flap',
      x: xLeft,
      y: yBot,
      width: W,
      height: dustH,
      parentId: 'left',
      hingeEdge: 'bottom',
      foldDirection: 'valley',
      defaultFoldAngleDeg: 91,
      isInternal: true,
      polygonMm: [
        [xLeft, yBot],
        [xEnd, yBot],
        [xEnd - 5, yBot + dustH],
        [xLeft + 3, yBot + dustH],
      ],
    },
  ];

  const dimensions: DimensionCallout[] = [
    {
      id: 'dim-L',
      axis: 'L',
      label: formatDim(L, unit),
      x1: xFront,
      y1: yTop + H * 0.52,
      x2: xRight,
      y2: yTop + H * 0.52,
      textX: xFront + L / 2,
      textY: yTop + H * 0.52 - 6,
    },
    {
      id: 'dim-W',
      axis: 'W',
      label: formatDim(W, unit),
      x1: xRight,
      y1: yTop + H * 0.52,
      x2: xBack,
      y2: yTop + H * 0.52,
      textX: xRight + W / 2,
      textY: yTop + H * 0.52 - 6,
    },
    {
      id: 'dim-H',
      axis: 'H',
      label: formatDim(H, unit),
      x1: xBack + L * 0.5,
      y1: yTop,
      x2: xBack + L * 0.5,
      y2: yBot,
      textX: xBack + L * 0.5 + 6,
      textY: yTop + H / 2,
      vertical: true,
    },
  ];

  return {
    templateId: 'tuck_end_box',
    sheetWidthMm,
    sheetHeightMm,
    effectiveLengthMm: L,
    effectiveWidthMm: W,
    effectiveHeightMm: H,
    bleedOffsetMm: bleed,
    cutPaths: [{ id: 'tuck-cut', d: ptsToPath(outerPts), layer: 'cut' }],
    creaseLines,
    bleedPaths: [{ id: 'tuck-bleed', d: ptsToPath(bleedPts), layer: 'bleed' }],
    holes: [],
    dimensions,
    panels,
    sheetAreaCm2: Number(((sheetWidthMm * sheetHeightMm) / 100).toFixed(1)),
  };
}

function buildGiftBagDieline(
  L: number,
  W: number,
  H: number,
  bleed: number,
  unit: UnitSystem
): DielineGeometry {
  const pad = 16;
  const glueW = Math.min(20, Math.max(14, W * 0.25));
  const cuffH = Math.min(36, Math.max(22, H * 0.14));
  const bottomH = W * 0.72;

  const xGlue = pad;
  const xFront = xGlue + glueW;
  const xRight = xFront + L;
  const xBack = xRight + W;
  const xLeft = xBack + L;
  const xEnd = xLeft + W;

  const yTop = pad + cuffH;
  const yBot = yTop + H;

  const sheetWidthMm = xEnd + pad;
  const sheetHeightMm = yBot + bottomH + pad;

  const outerPts: Array<[number, number]> = [
    [xGlue, pad + 6],
    [xFront, pad],
    [xEnd, pad],
    [xEnd, yBot + bottomH],
    [xFront, yBot + bottomH],
    [xGlue, yBot + bottomH - 6],
  ];

  const bleedPts = offsetPolygonOutward(outerPts, bleed);

  const rGussetMid = xRight + W / 2;
  const lGussetMid = xLeft + W / 2;
  const gussetDiag = W / 2;

  const creaseLines: DielineLine[] = [
    // Vertical body folds
    { id: 'g-glue', x1: xFront, y1: pad, x2: xFront, y2: yBot + bottomH, layer: 'crease' },
    { id: 'g-fr', x1: xRight, y1: pad, x2: xRight, y2: yBot + bottomH, layer: 'crease' },
    { id: 'g-r-mid', x1: rGussetMid, y1: pad, x2: rGussetMid, y2: yBot, layer: 'crease' },
    { id: 'g-rb', x1: xBack, y1: pad, x2: xBack, y2: yBot + bottomH, layer: 'crease' },
    { id: 'g-bl', x1: xLeft, y1: pad, x2: xLeft, y2: yBot + bottomH, layer: 'crease' },
    { id: 'g-l-mid', x1: lGussetMid, y1: pad, x2: lGussetMid, y2: yBot, layer: 'crease' },
    // Horizontal cuff & bottom folds
    { id: 'g-cuff', x1: xGlue, y1: yTop, x2: xEnd, y2: yTop, layer: 'crease' },
    { id: 'g-bot', x1: xGlue, y1: yBot, x2: xEnd, y2: yBot, layer: 'crease' },
    { id: 'g-bot-mid', x1: xFront, y1: yBot + bottomH * 0.5, x2: xEnd, y2: yBot + bottomH * 0.5, layer: 'crease' },
    // Gusset bottom V-fold diagonals
    { id: 'g-diag-r1', x1: xRight, y1: yBot, x2: rGussetMid, y2: yBot - gussetDiag, layer: 'crease' },
    { id: 'g-diag-r2', x1: xBack, y1: yBot, x2: rGussetMid, y2: yBot - gussetDiag, layer: 'crease' },
    { id: 'g-diag-l1', x1: xLeft, y1: yBot, x2: lGussetMid, y2: yBot - gussetDiag, layer: 'crease' },
    { id: 'g-diag-l2', x1: xEnd, y1: yBot, x2: lGussetMid, y2: yBot - gussetDiag, layer: 'crease' },
  ];

  const holeY = yTop + 18;
  const holeInset = Math.min(L * 0.28, 36);
  const holes = [
    { cx: xFront + holeInset, cy: holeY, r: 2.8 },
    { cx: xRight - holeInset, cy: holeY, r: 2.8 },
    { cx: xBack + holeInset, cy: holeY, r: 2.8 },
    { cx: xLeft - holeInset, cy: holeY, r: 2.8 },
  ];

  const panels: PanelRegion[] = [
    { id: 'glue', name: 'Glue Seam', role: 'flap', x: xGlue, y: yTop, width: glueW, height: H },
    { id: 'front', name: 'Front Face', role: 'front', x: xFront, y: yTop, width: L, height: H },
    { id: 'right_gusset', name: 'Right Gusset', role: 'gusset', x: xRight, y: yTop, width: W, height: H },
    { id: 'back', name: 'Back Face', role: 'back', x: xBack, y: yTop, width: L, height: H },
    { id: 'left_gusset', name: 'Left Gusset', role: 'gusset', x: xLeft, y: yTop, width: W, height: H },
    { id: 'cuff', name: 'Top Turnover Cuff', role: 'top', x: xFront, y: pad, width: L * 2 + W * 2, height: cuffH },
    { id: 'bottom', name: 'Bottom Fold', role: 'bottom', x: xFront, y: yBot, width: L * 2 + W * 2, height: bottomH },
  ];

  const dimensions: DimensionCallout[] = [
    {
      id: 'dim-L',
      axis: 'L',
      label: formatDim(L, unit),
      x1: xFront,
      y1: yTop + H * 0.5,
      x2: xRight,
      y2: yTop + H * 0.5,
      textX: xFront + L / 2,
      textY: yTop + H * 0.5 - 6,
    },
    {
      id: 'dim-W',
      axis: 'W',
      label: formatDim(W, unit),
      x1: xRight,
      y1: yTop + H * 0.5,
      x2: xBack,
      y2: yTop + H * 0.5,
      textX: xRight + W / 2,
      textY: yTop + H * 0.5 - 6,
    },
    {
      id: 'dim-H',
      axis: 'H',
      label: formatDim(H, unit),
      x1: xBack + L * 0.5,
      y1: yTop,
      x2: xBack + L * 0.5,
      y2: yBot,
      textX: xBack + L * 0.5 + 6,
      textY: yTop + H / 2,
      vertical: true,
    },
  ];

  return {
    templateId: 'gift_bag',
    sheetWidthMm,
    sheetHeightMm,
    effectiveLengthMm: L,
    effectiveWidthMm: W,
    effectiveHeightMm: H,
    bleedOffsetMm: bleed,
    cutPaths: [{ id: 'bag-cut', d: ptsToPath(outerPts), layer: 'cut' }],
    creaseLines,
    bleedPaths: [{ id: 'bag-bleed', d: ptsToPath(bleedPts), layer: 'bleed' }],
    holes,
    dimensions,
    panels,
    sheetAreaCm2: Number(((sheetWidthMm * sheetHeightMm) / 100).toFixed(1)),
  };
}

function buildSleeveBoxDieline(
  L: number,
  W: number,
  H: number,
  bleed: number,
  unit: UnitSystem
): DielineGeometry {
  const pad = 16;
  const glueW = Math.min(18, Math.max(12, H * 0.42));

  // Part 1: Outer Sleeve Wrap (top strip)
  const xGlue = pad;
  const xTop = xGlue + glueW;
  const xRight = xTop + L;
  const xBottom = xRight + H;
  const xLeft = xBottom + L;
  const xEnd = xLeft + H;

  const ySleeveT = pad;
  const ySleeveB = ySleeveT + W;

  const sleevePts: Array<[number, number]> = [
    [xGlue, ySleeveT + 5],
    [xTop, ySleeveT],
    [xEnd, ySleeveT],
    [xEnd, ySleeveB],
    [xTop, ySleeveB],
    [xGlue, ySleeveB - 5],
  ];
  const sleeveBleedPts = offsetPolygonOutward(sleevePts, bleed);

  // Part 2: Inner Sliding Tray (below outer sleeve)
  const gap = 20;
  const trayL = Math.max(24, L - 3);
  const trayW = Math.max(20, W - 3);
  const trayH = Math.max(16, H - 3);
  const tabW = Math.min(16, trayH * 0.72);

  const txL = pad + tabW + trayH + (L - trayL) * 0.5;
  const txR = txL + trayL;
  const tyT = ySleeveB + gap + trayH;
  const tyB = tyT + trayW;

  const trayPts: Array<[number, number]> = [
    [txL, tyT - trayH],
    [txR, tyT - trayH],
    [txR, tyT],
    [txR + trayH, tyT - tabW * 0.4],
    [txR + trayH, tyT],
    [txR + trayH, tyB],
    [txR + trayH, tyB + tabW * 0.4],
    [txR, tyB],
    [txR, tyB + trayH],
    [txL, tyB + trayH],
    [txL, tyB],
    [txL - trayH, tyB + tabW * 0.4],
    [txL - trayH, tyB],
    [txL - trayH, tyT],
    [txL - trayH, tyT - tabW * 0.4],
    [txL, tyT],
  ];
  const trayBleedPts = offsetPolygonOutward(trayPts, bleed);

  const sheetWidthMm = Math.max(xEnd, txR + trayH) + pad;
  const sheetHeightMm = tyB + trayH + pad;

  const creaseLines: DielineLine[] = [
    // Outer sleeve creases
    { id: 's-glue', x1: xTop, y1: ySleeveT, x2: xTop, y2: ySleeveB, layer: 'crease' },
    { id: 's-tr', x1: xRight, y1: ySleeveT, x2: xRight, y2: ySleeveB, layer: 'crease' },
    { id: 's-rb', x1: xBottom, y1: ySleeveT, x2: xBottom, y2: ySleeveB, layer: 'crease' },
    { id: 's-bl', x1: xLeft, y1: ySleeveT, x2: xLeft, y2: ySleeveB, layer: 'crease' },
    // Inner tray creases
    { id: 't-top', x1: txL, y1: tyT, x2: txR, y2: tyT, layer: 'crease' },
    { id: 't-bot', x1: txL, y1: tyB, x2: txR, y2: tyB, layer: 'crease' },
    { id: 't-left', x1: txL, y1: tyT, x2: txL, y2: tyB, layer: 'crease' },
    { id: 't-right', x1: txR, y1: tyT, x2: txR, y2: tyB, layer: 'crease' },
  ];

  const panels: PanelRegion[] = [
    { id: 'glue', name: 'Sleeve Glue Flap', role: 'glue_flap', x: xGlue, y: ySleeveT, width: glueW, height: W },
    { id: 'top', name: 'Sleeve Top', role: 'top', x: xTop, y: ySleeveT, width: L, height: W },
    { id: 'right', name: 'Sleeve Right Wall', role: 'right', x: xRight, y: ySleeveT, width: H, height: W },
    { id: 'bottom', name: 'Sleeve Bottom', role: 'bottom', x: xBottom, y: ySleeveT, width: L, height: W },
    { id: 'left', name: 'Sleeve Left Wall', role: 'left', x: xLeft, y: ySleeveT, width: H, height: W },
    { id: 'tray_base', name: 'Inner Tray Base', role: 'front', x: txL, y: tyT, width: trayL, height: trayW },
  ];

  const dimensions: DimensionCallout[] = [
    {
      id: 'dim-L',
      axis: 'L',
      label: formatDim(L, unit),
      x1: xBottom,
      y1: ySleeveT + W * 0.55,
      x2: xLeft,
      y2: ySleeveT + W * 0.55,
      textX: xBottom + L / 2,
      textY: ySleeveT + W * 0.55 - 6,
    },
    {
      id: 'dim-W',
      axis: 'W',
      label: formatDim(W, unit),
      x1: xBottom + L * 0.5,
      y1: ySleeveT,
      x2: xBottom + L * 0.5,
      y2: ySleeveB,
      textX: xBottom + L * 0.5 + 6,
      textY: ySleeveT + W / 2,
      vertical: true,
    },
    {
      id: 'dim-H',
      axis: 'H',
      label: formatDim(H, unit),
      x1: xRight,
      y1: ySleeveT + W * 0.45,
      x2: xBottom,
      y2: ySleeveT + W * 0.45,
      textX: xRight + H / 2,
      textY: ySleeveT + W * 0.45 - 6,
    },
  ];

  return {
    templateId: 'sleeve_box',
    sheetWidthMm,
    sheetHeightMm,
    effectiveLengthMm: L,
    effectiveWidthMm: W,
    effectiveHeightMm: H,
    bleedOffsetMm: bleed,
    cutPaths: [
      { id: 'sleeve-wrap-cut', d: ptsToPath(sleevePts), layer: 'cut' },
      { id: 'sleeve-tray-cut', d: ptsToPath(trayPts), layer: 'cut' },
    ],
    creaseLines,
    bleedPaths: [
      { id: 'sleeve-wrap-bleed', d: ptsToPath(sleeveBleedPts), layer: 'bleed' },
      { id: 'sleeve-tray-bleed', d: ptsToPath(trayBleedPts), layer: 'bleed' },
    ],
    glueFlapPaths: [
      {
        id: 'sleeve-glue-flap',
        d: ptsToPath([
          [xGlue, ySleeveT + 5],
          [xTop, ySleeveT],
          [xTop, ySleeveB],
          [xGlue, ySleeveB - 5],
        ]),
        layer: 'glue_flap',
      },
    ],
    holes: [],
    dimensions,
    panels,
    sheetAreaCm2: Number(((sheetWidthMm * sheetHeightMm) / 100).toFixed(1)),
  };
}

/**
 * Simple outward miter/normal polygon offset for Bleed outline visualization.
 */
function offsetPolygonOutward(pts: Array<[number, number]>, offset: number): Array<[number, number]> {
  const n = pts.length;
  if (n < 3) return pts;

  // Compute signed area to ensure clockwise orientation
  let signedArea = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % n];
    signedArea += x1 * y2 - x2 * y1;
  }
  const sign = signedArea >= 0 ? 1 : -1;

  const result: Array<[number, number]> = [];
  for (let i = 0; i < n; i++) {
    const prev = pts[(i - 1 + n) % n];
    const curr = pts[i];
    const next = pts[(i + 1) % n];

    const dx1 = curr[0] - prev[0];
    const dy1 = curr[1] - prev[1];
    const len1 = Math.hypot(dx1, dy1) || 1;
    // Outward normal for clockwise in SVG (y down) is (dy, -dx) * -sign -> let's test:
    // Moving right (+x, 0) in y-down clockwise means interior is down (+y), outward is up (-y)
    // (dy, -dx) = (0, -1) -> up! So outward normal is (dy/len * sign, -dx/len * sign).
    const nx1 = (dy1 / len1) * sign;
    const ny1 = (-dx1 / len1) * sign;

    const dx2 = next[0] - curr[0];
    const dy2 = next[1] - curr[1];
    const len2 = Math.hypot(dx2, dy2) || 1;
    const nx2 = (dy2 / len2) * sign;
    const ny2 = (-dx2 / len2) * sign;

    let mx = nx1 + nx2;
    let my = ny1 + ny2;
    const mLen = Math.hypot(mx, my);
    if (mLen < 0.001) {
      result.push([curr[0] + nx1 * offset, curr[1] + ny1 * offset]);
    } else {
      mx /= mLen;
      my /= mLen;
      const dot = Math.max(0.45, mx * nx1 + my * ny1);
      const scale = Math.min(offset * 1.8, offset / dot);
      result.push([curr[0] + mx * scale, curr[1] + my * scale]);
    }
  }
  return result;
}

/**
 * Generates an Adobe Illustrator compatible SVG string with separated Bleed, Cut, and Crease layers.
 */
export function generateExportSvg(geometry: DielineGeometry): string {
  const w = geometry.sheetWidthMm.toFixed(2);
  const h = geometry.sheetHeightMm.toFixed(2);

  const bleedSvg = geometry.bleedPaths
    .map(
      (p) =>
        `    <path id="${p.id}" d="${p.d}" fill="none" stroke="#16A34A" stroke-width="0.35" />`
    )
    .join('\n');

  const glueSvg = (geometry.glueFlapPaths || [])
    .map(
      (p) =>
        `    <path id="${p.id}" d="${p.d}" fill="none" stroke="#D97706" stroke-width="0.4" />`
    )
    .join('\n');

  const cutSvg = geometry.cutPaths
    .map(
      (p) =>
        `    <path id="${p.id}" d="${p.d}" fill="none" stroke="#1D4ED8" stroke-width="0.45" />`
    )
    .join('\n');

  const holesSvg = geometry.holes
    .map(
      (hole, idx) =>
        `    <circle id="cut-hole-${idx + 1}" cx="${hole.cx.toFixed(2)}" cy="${hole.cy.toFixed(2)}" r="${hole.r.toFixed(2)}" fill="none" stroke="#1D4ED8" stroke-width="0.4" />`
    )
    .join('\n');

  const creaseSvg = geometry.creaseLines
    .map(
      (l) =>
        `    <line id="${l.id}" x1="${l.x1.toFixed(2)}" y1="${l.y1.toFixed(2)}" x2="${l.x2.toFixed(2)}" y2="${l.y2.toFixed(2)}" stroke="#DC2626" stroke-width="0.35" stroke-dasharray="2.5 1.8" />`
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
