export type UnitSystem = 'mm' | 'cm' | 'in';

export type SizeMode = 'manufacture' | 'inner';

export type TemplateId = 'mailer_box' | 'tuck_end_box' | 'gift_bag' | 'sleeve_box';

// Main Workspace Navigation Sections
export type WorkspaceSection = 'dielines' | 'artwork' | 'studio' | 'export';

// Halaman A Left Rail Tabs
export type SidebarTab = 'dielines' | 'import' | 'basic' | 'mapping' | 'info';

export type DielineSourceMode = 'parametric' | 'imported';

export type StructureVerificationStatus =
  | 'parametric_auto'
  | 'needs_confirmation'
  | 'photo_estimate'
  | 'verified';

export type MaterialId =
  | 'kraft_250'
  | 'coated_paper'
  | 'matte_paper'
  | 'glossy_paper'
  | 'e_flute'
  | 'b_flute'
  | 'art_carton_350'
  | 'rigid_board';

export interface MaterialSpec {
  id: MaterialId;
  name: string;
  shortDesc: string;
  defaultThicknessMm: number;
  minThicknessMm: number;
  maxThicknessMm: number;
  stepMm: number;
  baseColor: string;
  innerColor: string;
  edgeColor: string;
  roughness: number;
  metalness: number;
  isCorrugated: boolean;
}

export interface TemplatePreset {
  id: TemplateId;
  name: string;
  code: string;
  description: string;
  defaultDimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
  defaultMaterial: MaterialId;
}

export type DielineRole = 'cut' | 'crease' | 'bleed' | 'glue_flap' | 'dimension' | 'ignore';

export interface DielineLine {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  layer: 'cut' | 'crease' | 'bleed' | 'glue_flap';
}

export interface DielinePolygon {
  id: string;
  d: string;
  layer: 'cut' | 'crease' | 'bleed' | 'glue_flap';
  primitiveId?: string;
}

export interface DimensionCallout {
  id: string;
  axis: 'L' | 'W' | 'H';
  label: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  textX: number;
  textY: number;
  vertical?: boolean;
}

export type PanelSemanticRole =
  | 'bottom'
  | 'front'
  | 'back'
  | 'left'
  | 'right'
  | 'top'
  | 'flap'
  | 'gusset'
  | 'glue_flap';

export type HingeEdge = 'top' | 'bottom' | 'left' | 'right';

export type FoldDirection = 'valley' | 'mountain';

export interface PanelRegion {
  id: string;
  name: string;
  role: PanelSemanticRole;
  x: number;
  y: number;
  width: number;
  height: number;
  parentId?: string | null;
  hingeEdge?: HingeEdge | null;
  foldDirection?: FoldDirection;
  defaultFoldAngleDeg?: number;
  polygonMm?: Array<[number, number]>;
  isInternal?: boolean;
}

export interface DielineGeometry {
  templateId: TemplateId | 'imported';
  sheetWidthMm: number;
  sheetHeightMm: number;
  effectiveLengthMm: number;
  effectiveWidthMm: number;
  effectiveHeightMm: number;
  bleedOffsetMm: number;
  cutPaths: DielinePolygon[];
  creaseLines: DielineLine[];
  bleedPaths: DielinePolygon[];
  glueFlapPaths?: DielinePolygon[];
  holes: Array<{ cx: number; cy: number; r: number }>;
  dimensions: DimensionCallout[];
  panels: PanelRegion[];
  sheetAreaCm2: number;
}

export type LineLayerKey = 'bleed' | 'cut' | 'crease' | 'glueFlap';

export interface LineStyleSetting {
  color: string;
  strokeWidthMm: number;
  dashPattern: 'solid' | 'dashed';
}

export type LineStyleConfig = Record<LineLayerKey, LineStyleSetting>;

export const DEFAULT_LINE_STYLES: LineStyleConfig = {
  bleed: { color: '#16A34A', strokeWidthMm: 0.35, dashPattern: 'solid' },
  cut: { color: '#1D4ED8', strokeWidthMm: 0.45, dashPattern: 'solid' },
  crease: { color: '#DC2626', strokeWidthMm: 0.35, dashPattern: 'dashed' },
  glueFlap: { color: '#D97706', strokeWidthMm: 0.4, dashPattern: 'solid' },
};

export interface PackagingConfig {
  sourceMode: DielineSourceMode;
  templateId: TemplateId;
  unit: UnitSystem;
  dimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
  sizeMode: SizeMode;
  materialId: MaterialId;
  thicknessMm: number;
  foldProgress: number; // 0 = flat open sheet, 1 = fully closed 3D package
  showLayers: {
    bleed: boolean;
    cut: boolean;
    crease: boolean;
    glueFlap: boolean;
    dimensions: boolean;
    grid: boolean;
  };
}

// ---------- ENGINE 1: File Import Engine Types ----------

export type ImportFileFormat = 'svg' | 'pdf' | 'ai' | 'dxf' | 'png' | 'jpg';

export interface RawPoint2D {
  x: number;
  y: number;
}

export interface RawVectorPrimitive {
  id: string;
  kind: 'polyline' | 'circle';
  points: RawPoint2D[]; // Normalized in millimeters (mm) relative to origin
  closed: boolean;
  center?: RawPoint2D;
  radius?: number;
  strokeColor: string;
  strokeWidthMm: number;
  isDashed: boolean;
  layerName: string;
  groupPath?: string[];
  elementId?: string;
  rawStyleAttr?: string;
}

export interface SourceDocumentGeometry {
  sourceUnit: string;
  viewBox?: [number, number, number, number];
  declaredWidth?: string | null;
  declaredHeight?: string | null;
  groups: string[];
  rawPrimitives: RawVectorPrimitive[]; // In original document coordinates before mm origin normalization
}

export interface NormalizedDielineGeometry {
  originShiftMm: { x: number; y: number };
  scaleToMm: number;
  widthMm: number;
  heightMm: number;
  primitives: RawVectorPrimitive[]; // Normalized to mm at top-left pad origin
}

export interface PhotoCalibrationMeta {
  referenceLengthMm: number;
  mmPerPixel: number;
  perspectiveCorrected: boolean;
  edgeSensitivity: number;
}

export interface RawImportedDocument {
  id: string;
  fileName: string;
  fileSizeBytes: number;
  format: ImportFileFormat;
  unitDetected: string;
  scaleToMmApplied: number;
  widthMm: number;
  heightMm: number;
  primitives: RawVectorPrimitive[];
  sourceGeometry?: SourceDocumentGeometry;
  normalizedGeometry?: NormalizedDielineGeometry;
  detectedColors: string[];
  detectedLayers: string[];
  rasterPreviewDataUrl?: string;
  originalPhotoDataUrl?: string;
  aiPdfCompatible?: boolean;
  isPhotoEstimate?: boolean;
  photoCalibration?: PhotoCalibrationMeta;
  manualPanels?: PanelRegion[];
  pdfVectorStats?: {
    extractedVectors: number;
    hasRasterPreview: boolean;
  };
  warnings: string[];
}

export interface FileImportFailure {
  ok: false;
  code:
    | 'ai_incompatible'
    | 'unsupported_format'
    | 'invalid_content'
    | 'empty_geometry'
    | 'parse_error';
  fileName: string;
  fileSizeBytes: number;
  title: string;
  message: string;
  actionSteps?: string[];
}

export interface FileImportSuccess {
  ok: true;
  document: RawImportedDocument;
}

export type FileImportResult = FileImportSuccess | FileImportFailure;

// ---------- ENGINE 2: Dieline Recognition Engine Types ----------

export interface RecognitionRuleConfig {
  colorMappings: Record<string, DielineRole>;
  layerMappings: Record<string, DielineRole>;
  treatDashedAsCrease: boolean;
  autoDetectGlueFlap: boolean;
  autoDetectBleedOuter: boolean;
  manualOverrides: Record<string, DielineRole>;
}

export interface ClassifiedPrimitive {
  primitive: RawVectorPrimitive;
  role: DielineRole;
  matchedBy: 'manual' | 'layer' | 'color' | 'stroke_style' | 'geometry_heuristic' | 'default';
  confidence: number;
}

export interface RecognizedDielineResult {
  documentId: string;
  classified: ClassifiedPrimitive[];
  geometry: DielineGeometry;
  overallConfidence: number; // 0..1
  confidenceLevel: 'high' | 'medium' | 'low';
  confirmationReasons: string[];
  stats: {
    cutCount: number;
    creaseCount: number;
    bleedCount: number;
    glueFlapCount: number;
    panelBoundaryCount: number;
    ignoredCount: number;
  };
  inferredDimensionsMm: {
    length: number;
    width: number;
    height: number;
  };
}

// ---------- ENGINE 3: Panel Mapping Engine Types ----------

export interface PanelMappingOverride {
  name?: string;
  role?: PanelSemanticRole;
  foldAngleDeg?: number;
  hingeEdge?: HingeEdge;
  parentId?: string | null;
}

export interface PanelBoundaryCorrection {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

export interface PanelMappingConfig {
  anchorPanelId: string | null;
  overrides: Record<string, PanelMappingOverride>;
  boundaryOverrides?: Record<string, PanelBoundaryCorrection>;
  addedPanels?: PanelRegion[];
  removedPanelIds?: string[];
}

export interface MappedPanelNode {
  id: string;
  name: string;
  role: PanelSemanticRole;
  x: number;
  y: number;
  width: number;
  height: number;
  isAnchor: boolean;
  parentId: string | null;
  hingeEdge: HingeEdge | null;
  foldDirection?: FoldDirection;
  foldAngleDeg: number; // Positive = fold inward/up (+Y from flat sheet)
  startPhase: number;
  endPhase: number;
  depth: number;
  polygonMm?: Array<[number, number]>;
  isInternal?: boolean;
}

export interface PanelMappingResult {
  anchorPanelId: string | null;
  nodes: MappedPanelNode[];
  unconnectedPanelIds: string[];
}

// ---------- ENGINE 4 & 5: Artwork Mapping, 3D Studio & Export ----------

export type PaperFinish = 'matte' | 'glossy' | 'uncoated' | 'kraft' | 'corrugated';

export interface ArtworkCropRect {
  x: number; // 0..1 normalized from left
  y: number; // 0..1 normalized from top
  width: number; // 0.05..1
  height: number; // 0.05..1
}

export interface PanelArtworkConfig {
  mode: 'image' | 'color';
  imageDataUrl?: string;
  imageFileName?: string;
  imageNaturalWidth?: number;
  imageNaturalHeight?: number;
  color: string;
  offsetX: number; // Normalized to panel width (-1..1)
  offsetY: number; // Normalized to panel height (-1..1)
  scale: number; // 0.2..3.0
  rotationDeg: number; // -180..180
  fitMode: 'contain' | 'cover' | 'custom';
  cropRect: ArtworkCropRect;
}

export type PanelSurfaceSide = 'outside' | 'inside';

export interface ArtworkState {
  panels: Record<string, PanelArtworkConfig>;
  insidePanels?: Record<string, PanelArtworkConfig>;
  insideColor: string;
  cordColor: string;
  paperFinish: PaperFinish;
}

export type StudioLightingPreset =
  | 'studio_soft'
  | 'studio_crisp'
  | 'warm_editorial'
  | 'overhead_packshot';

export type StudioBackgroundPreset = 'light_gray' | 'pure_white' | 'warm_ivory' | 'slate_dark';

export type CameraPreset = 'iso_hero' | 'front' | 'top' | 'side_45';

export interface StudioEnvironmentConfig {
  lightingPreset: StudioLightingPreset;
  lightIntensity: number;
  shadowOpacity: number;
  backgroundPreset: StudioBackgroundPreset;
  cameraPreset: CameraPreset;
}

export interface PackVisionProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  config: PackagingConfig;
  lineStyles: LineStyleConfig;
  importedDoc: RawImportedDocument | null;
  recognitionRules: RecognitionRuleConfig | null;
  mappingConfig: PanelMappingConfig;
  artwork: ArtworkState;
  studio: StudioEnvironmentConfig;
  isStructureVerified: boolean;
}

