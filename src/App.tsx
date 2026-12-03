import { ArrowLeft } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArtworkStudio } from './components/ArtworkStudio';
import { DielineCanvas2D } from './components/DielineCanvas2D';
import { DielineImportWorkspace } from './components/DielineImportWorkspace';
import { ExportCenter } from './components/ExportCenter';
import { LeftNavSidebar, type NavDestination } from './components/LeftNavSidebar';
import { PhotoCalibrationModal } from './components/PhotoCalibrationModal';
import { ProjectDashboard } from './components/ProjectDashboard';
import { RightPanel } from './components/RightPanel';
import { TopBar } from './components/TopBar';
import { Viewport3D, type Viewport3DHandle } from './components/Viewport3D';
import {
  applyPanelBoundaryCorrections,
  buildDefaultRecognitionRules,
  recognizeDieline,
} from './engines/dielineRecognitionEngine';
import {
  exportCanvasRender,
  exportDielineDxf,
  exportDielinePdf,
  exportDielineSvg,
  exportModelGlb,
} from './engines/exportEngine';
import { importDielineFile } from './engines/fileImportEngine';
import { buildPanelMapping } from './engines/panelMappingEngine';
import {
  MATERIAL_SPECS,
  TEMPLATE_PRESETS,
  buildParametricDieline,
} from './lib/dielineEngine';
import {
  buildNewProject,
  createDefaultArtworkState,
  createDefaultPackagingConfig,
  createDefaultStudioEnvironment,
  projectRepository,
  type PersistenceMode,
} from './lib/projectRepository';
import {
  DEFAULT_LINE_STYLES,
  type ArtworkState,
  type FileImportFailure,
  type LineLayerKey,
  type LineStyleConfig,
  type LineStyleSetting,
  type MaterialId,
  type PackVisionProject,
  type PackagingConfig,
  type PanelArtworkConfig,
  type PanelMappingConfig,
  type RawImportedDocument,
  type RecognitionRuleConfig,
  type SidebarTab,
  type SizeMode,
  type StructureVerificationStatus,
  type StudioEnvironmentConfig,
  type TemplateId,
  type UnitSystem,
  type WorkspaceSection,
} from './types/packaging';

const EMPTY_MAPPING_CONFIG: PanelMappingConfig = {
  anchorPanelId: null,
  overrides: {},
};

interface PendingPhotoCalibration {
  dataUrl: string;
  fileName: string;
  fileSizeBytes: number;
  format: 'png' | 'jpg';
}

interface WorkspaceSnapshot {
  config: PackagingConfig;
  lineStyles: LineStyleConfig;
  mappingConfig: PanelMappingConfig;
  artwork: ArtworkState;
  studio: StudioEnvironmentConfig;
}

export default function App() {
  // Project Dashboard & Persistence State
  const [viewMode, setViewMode] = useState<'dashboard' | 'workspace'>('workspace');
  const [projects, setProjects] = useState<PackVisionProject[]>(() => [
    buildNewProject('Skincare Mailer Box 0427', 'mailer_box'),
  ]);
  const [storageMode, setStorageMode] = useState<PersistenceMode>('local-demo');
  const [activeProjectId, setActiveProjectId] = useState<string>('demo-mailer-0427');
  const [activeProjectName, setActiveProjectName] = useState<string>('Skincare Mailer Box 0427');
  const [activeCreatedAt, setActiveCreatedAt] = useState<string>(new Date().toISOString());
  const [isSaving, setIsSaving] = useState(false);

  // Responsive Drawers
  const [mobileLeftNavOpen, setMobileLeftNavOpen] = useState(false);
  const [mobileRightPanelOpen, setMobileRightPanelOpen] = useState(false);

  // Active Workspace State
  const [config, setConfig] = useState<PackagingConfig>(() =>
    createDefaultPackagingConfig('mailer_box')
  );
  const [lineStyles, setLineStyles] = useState<LineStyleConfig>(() =>
    structuredClone(DEFAULT_LINE_STYLES)
  );
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('dielines');
  const [sidebarTab, setSidebarTab] = useState<SidebarTab>('dielines');
  const [canvasTool, setCanvasTool] = useState<'select' | 'pan'>('select');
  const [zoomCommand, setZoomCommand] = useState<{
    id: number;
    type: 'in' | 'out' | 'fit';
  } | null>(null);
  const [showImportInspector, setShowImportInspector] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // Engine 1 & Engine 2 State
  const [importedDoc, setImportedDoc] = useState<RawImportedDocument | null>(null);
  const [importError, setImportError] = useState<FileImportFailure | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [recognitionRules, setRecognitionRules] = useState<RecognitionRuleConfig | null>(null);
  const [selectedPrimitiveId, setSelectedPrimitiveId] = useState<string | null>(null);

  // Engine 3 & Hybrid Verification State
  const [mappingConfig, setMappingConfig] = useState<PanelMappingConfig>(EMPTY_MAPPING_CONFIG);
  const [selectedPanelId, setSelectedPanelId] = useState<string | null>(null);
  const [isStructureVerified, setIsStructureVerified] = useState(false);
  const [pendingPhotoCalibration, setPendingPhotoCalibration] =
    useState<PendingPhotoCalibration | null>(null);

  // Engine 4 & 5: Artwork & Studio Environment State
  const [artwork, setArtwork] = useState<ArtworkState>(() =>
    createDefaultArtworkState('mailer_box')
  );
  const [studio, setStudio] = useState<StudioEnvironmentConfig>(() =>
    createDefaultStudioEnvironment()
  );

  // Undo / Redo Stacks
  const [undoStack, setUndoStack] = useState<WorkspaceSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<WorkspaceSnapshot[]>([]);

  const miniViewportRef = useRef<Viewport3DHandle | null>(null);
  const studioViewportRef = useRef<Viewport3DHandle | null>(null);
  const hydratedRef = useRef(false);
  const lastArtworkCheckpointRef = useRef<{ panelId: string; ts: number }>({
    panelId: '',
    ts: 0,
  });

  const captureSnapshot = useCallback((): WorkspaceSnapshot => {
    return {
      config: structuredClone(config),
      lineStyles: structuredClone(lineStyles),
      mappingConfig: structuredClone(mappingConfig),
      artwork: structuredClone(artwork),
      studio: structuredClone(studio),
    };
  }, [config, lineStyles, mappingConfig, artwork, studio]);

  const recordUndoCheckpoint = useCallback(() => {
    const snap = captureSnapshot();
    setUndoStack((prev) => [...prev.slice(-24), snap]);
    setRedoStack([]);
  }, [captureSnapshot]);

  const applySnapshot = useCallback((snap: WorkspaceSnapshot) => {
    setConfig(snap.config);
    setLineStyles(snap.lineStyles);
    setMappingConfig(snap.mappingConfig);
    setArtwork(snap.artwork);
    setStudio(snap.studio);
  }, []);

  const handleUndo = useCallback(() => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const previous = prev[prev.length - 1];
      const current = captureSnapshot();
      setRedoStack((r) => [...r.slice(-24), current]);
      applySnapshot(previous);
      return prev.slice(0, -1);
    });
  }, [applySnapshot, captureSnapshot]);

  const handleRedo = useCallback(() => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      const current = captureSnapshot();
      setUndoStack((u) => [...u.slice(-24), current]);
      applySnapshot(next);
      return prev.slice(0, -1);
    });
  }, [applySnapshot, captureSnapshot]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const loadProjectIntoWorkspace = useCallback((project: PackVisionProject, startWithImport = false) => {
    setActiveProjectId(project.id);
    setActiveProjectName(project.name);
    setActiveCreatedAt(project.createdAt);
    setConfig(project.config);
    setLineStyles(project.lineStyles ?? structuredClone(DEFAULT_LINE_STYLES));
    setImportedDoc(project.importedDoc ?? null);
    setRecognitionRules(project.recognitionRules ?? null);
    setMappingConfig(project.mappingConfig ?? EMPTY_MAPPING_CONFIG);
    setArtwork(project.artwork ?? createDefaultArtworkState(project.config.templateId));
    setStudio(project.studio ?? createDefaultStudioEnvironment());
    setIsStructureVerified(Boolean(project.isStructureVerified));
    setImportError(null);
    setSelectedPrimitiveId(null);
    setSelectedPanelId(null);
    setShowImportInspector(false);
    setUndoStack([]);
    setRedoStack([]);
    setActiveSection('dielines');
    setSidebarTab(startWithImport ? 'import' : 'dielines');
    setViewMode('workspace');
  }, []);

  // Load saved projects on startup
  useEffect(() => {
    let active = true;
    projectRepository.listProjects().then(({ projects: loaded, mode }) => {
      if (!active) return;
      setStorageMode(mode);
      setProjects(loaded);
      if (loaded.length > 0) {
        loadProjectIntoWorkspace(loaded[0]);
      }
      hydratedRef.current = true;
    });
    return () => {
      active = false;
    };
  }, [loadProjectIntoWorkspace]);

  const buildCurrentProjectSnapshot = useCallback((): PackVisionProject => {
    return {
      id: activeProjectId,
      name: activeProjectName,
      createdAt: activeCreatedAt,
      updatedAt: new Date().toISOString(),
      config,
      lineStyles,
      importedDoc,
      recognitionRules,
      mappingConfig,
      artwork,
      studio,
      isStructureVerified,
    };
  }, [
    activeProjectId,
    activeProjectName,
    activeCreatedAt,
    config,
    lineStyles,
    importedDoc,
    recognitionRules,
    mappingConfig,
    artwork,
    studio,
    isStructureVerified,
  ]);

  // Debounced auto-save whenever workspace state updates
  useEffect(() => {
    if (!hydratedRef.current || viewMode !== 'workspace') return;
    const timer = window.setTimeout(async () => {
      const saved = await projectRepository.saveProject(buildCurrentProjectSnapshot());
      setProjects((prev) =>
        prev.some((p) => p.id === saved.id)
          ? prev.map((p) => (p.id === saved.id ? saved : p))
          : [saved, ...prev]
      );
    }, 650);
    return () => window.clearTimeout(timer);
  }, [buildCurrentProjectSnapshot, viewMode]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((curr) => (curr === msg ? null : curr));
    }, 4500);
  };

  const handleSaveNow = async () => {
    setIsSaving(true);
    const saved = await projectRepository.saveProject(buildCurrentProjectSnapshot());
    setProjects((prev) =>
      prev.some((p) => p.id === saved.id)
        ? prev.map((p) => (p.id === saved.id ? saved : p))
        : [saved, ...prev]
    );
    setIsSaving(false);
    showNotice(`Proyek "${saved.name}" tersimpan (${storageMode === 'supabase' ? 'Supabase' : 'Local Demo'}).`);
  };

  const handleCreateProject = async (
    name: string,
    templateId: TemplateId,
    startWithImport = false
  ) => {
    const created = await projectRepository.createProject(name, templateId);
    setProjects((prev) => [created, ...prev]);
    loadProjectIntoWorkspace(created, startWithImport);
    showNotice(`Proyek "${created.name}" dibuat.`);
  };

  const handleRenameProject = async (id: string, name: string) => {
    const updated = await projectRepository.renameProject(id, name);
    if (!updated) return;
    setProjects((prev) => prev.map((p) => (p.id === id ? updated : p)));
    if (id === activeProjectId) setActiveProjectName(updated.name);
    showNotice(`Proyek diganti nama menjadi "${updated.name}".`);
  };

  const handleDuplicateProject = async (id: string) => {
    const copy = await projectRepository.duplicateProject(id);
    if (!copy) return;
    setProjects((prev) => [copy, ...prev]);
    showNotice(`Duplikat "${copy.name}" dibuat.`);
  };

  const handleDeleteProject = async (id: string) => {
    await projectRepository.deleteProject(id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
    if (id === activeProjectId) {
      const remaining = projects.filter((p) => p.id !== id);
      if (remaining.length > 0) {
        loadProjectIntoWorkspace(remaining[0]);
        setViewMode('dashboard');
      } else {
        const fresh = await projectRepository.createProject('Proyek Kemasan Baru', 'mailer_box');
        setProjects([fresh]);
        loadProjectIntoWorkspace(fresh);
        setViewMode('dashboard');
      }
    }
    showNotice('Proyek dihapus.');
  };

  const handleNavigate = async (dest: NavDestination) => {
    if (dest === 'dashboard') {
      if (viewMode === 'workspace') {
        const saved = await projectRepository.saveProject(buildCurrentProjectSnapshot());
        setProjects((prev) =>
          prev.some((p) => p.id === saved.id)
            ? prev.map((p) => (p.id === saved.id ? saved : p))
            : [saved, ...prev]
        );
      }
      setViewMode('dashboard');
      return;
    }

    setViewMode('workspace');
    setActiveSection(dest);
    if (dest !== 'dielines') setShowImportInspector(false);
  };

  const parametricGeometry = useMemo(() => buildParametricDieline(config), [config]);

  const recognizedResult = useMemo(() => {
    if (!importedDoc || !recognitionRules) return null;
    return recognizeDieline(importedDoc, recognitionRules, config.unit);
  }, [importedDoc, recognitionRules, config.unit]);

  const rawActiveGeometry =
    config.sourceMode === 'imported' && recognizedResult
      ? recognizedResult.geometry
      : parametricGeometry;

  const activeGeometry = useMemo(() => {
    const correctedPanels = applyPanelBoundaryCorrections(
      rawActiveGeometry.panels,
      mappingConfig
    );
    if (correctedPanels === rawActiveGeometry.panels) return rawActiveGeometry;
    return {
      ...rawActiveGeometry,
      panels: correctedPanels,
    };
  }, [rawActiveGeometry, mappingConfig]);

  const mappingResult = useMemo(
    () => buildPanelMapping(activeGeometry, mappingConfig),
    [activeGeometry, mappingConfig]
  );

  const verificationStatus: StructureVerificationStatus = useMemo(() => {
    if (config.sourceMode === 'parametric') return 'parametric_auto';
    if (isStructureVerified) return 'verified';
    if (importedDoc?.isPhotoEstimate) return 'photo_estimate';
    const hasLowConfidence =
      (recognizedResult?.confidenceLevel !== 'high' &&
        recognizedResult?.confirmationReasons.length !== 0) ||
      (recognizedResult?.classified.some((c) => c.confidence < 0.78) ?? false);
    if (mappingResult.unconnectedPanelIds.length > 0 || hasLowConfidence) {
      return 'needs_confirmation';
    }
    return 'verified';
  }, [
    config.sourceMode,
    isStructureVerified,
    importedDoc?.isPhotoEstimate,
    recognizedResult,
    mappingResult.unconnectedPanelIds.length,
  ]);

  const exportBaseName = useMemo(() => {
    const raw =
      config.sourceMode === 'imported' && importedDoc
        ? importedDoc.fileName.replace(/\.[^.]+$/, '')
        : config.templateId;
    return `packvision-${raw}-${Math.round(activeGeometry.effectiveLengthMm)}x${Math.round(
      activeGeometry.effectiveWidthMm
    )}x${Math.round(activeGeometry.effectiveHeightMm)}mm`;
  }, [
    config.sourceMode,
    config.templateId,
    importedDoc,
    activeGeometry.effectiveLengthMm,
    activeGeometry.effectiveWidthMm,
    activeGeometry.effectiveHeightMm,
  ]);

  const applyImportedDocument = (doc: RawImportedDocument, notifyText: string) => {
    const defaultRules = buildDefaultRecognitionRules(doc);
    const recognized = recognizeDieline(doc, defaultRules, config.unit);

    recordUndoCheckpoint();
    setImportedDoc(doc);
    setRecognitionRules(defaultRules);
    setMappingConfig(EMPTY_MAPPING_CONFIG);
    setSelectedPanelId(null);
    setIsStructureVerified(false);
    setConfig((prev) => ({
      ...prev,
      sourceMode: 'imported',
      dimensionsMm: { ...recognized.inferredDimensionsMm },
    }));
    setViewMode('workspace');
    setActiveSection('dielines');
    setSidebarTab('mapping');
    showNotice(notifyText);
  };

  const handleUploadFile = async (file: File) => {
    setIsImporting(true);
    setImportError(null);
    setSelectedPrimitiveId(null);

    const result = await importDielineFile(file);
    setIsImporting(false);

    if (!result.ok) {
      setImportedDoc(null);
      setRecognitionRules(null);
      setImportError(result);
      setViewMode('workspace');
      setActiveSection('dielines');
      setShowImportInspector(true);
      return;
    }

    const doc = result.document;
    applyImportedDocument(doc, `File "${doc.fileName}" dianalisis & dipetakan ke 3D.`);

    if (
      (doc.format === 'png' || doc.format === 'jpg') &&
      doc.originalPhotoDataUrl
    ) {
      setPendingPhotoCalibration({
        dataUrl: doc.originalPhotoDataUrl,
        fileName: doc.fileName,
        fileSizeBytes: doc.fileSizeBytes,
        format: doc.format,
      });
    }
  };

  const handleCompletePhotoCalibration = (calibratedDoc: RawImportedDocument) => {
    setPendingPhotoCalibration(null);
    setShowImportInspector(false);
    setActiveSection('dielines');
    applyImportedDocument(
      calibratedDoc,
      'Estimasi foto dikalibrasi. Verifikasi dimensi & panel sebelum produksi.'
    );
  };

  const handleOpenPhotoCalibration = () => {
    if (!importedDoc?.originalPhotoDataUrl) return;
    const fmt = importedDoc.format === 'jpg' ? 'jpg' : 'png';
    setPendingPhotoCalibration({
      dataUrl: importedDoc.originalPhotoDataUrl,
      fileName: importedDoc.fileName,
      fileSizeBytes: importedDoc.fileSizeBytes,
      format: fmt,
    });
  };

  const handleResetImport = () => {
    recordUndoCheckpoint();
    setImportedDoc(null);
    setImportError(null);
    setRecognitionRules(null);
    setSelectedPrimitiveId(null);
    setMappingConfig(EMPTY_MAPPING_CONFIG);
    setSelectedPanelId(null);
    setIsStructureVerified(false);
    setShowImportInspector(false);
    setConfig((prev) => ({ ...prev, sourceMode: 'parametric' }));
  };

  const handleApplyImportToEditor = () => {
    if (!recognizedResult) return;
    recordUndoCheckpoint();
    setConfig((prev) => ({
      ...prev,
      sourceMode: 'imported',
      dimensionsMm: { ...recognizedResult.inferredDimensionsMm },
    }));
    setShowImportInspector(false);
    setActiveSection('dielines');
    setSidebarTab('mapping');
    showNotice('Dieline hasil pengenalan aktif di 2D CAD Editor & 3D Studio.');
  };

  const handleSelectTemplate = (templateId: TemplateId) => {
    recordUndoCheckpoint();
    const preset = TEMPLATE_PRESETS[templateId];
    const mat = MATERIAL_SPECS[preset.defaultMaterial];
    setMappingConfig(EMPTY_MAPPING_CONFIG);
    setSelectedPanelId(null);
    setIsStructureVerified(false);
    setConfig((prev) => ({
      ...prev,
      sourceMode: 'parametric',
      templateId,
      dimensionsMm: { ...preset.defaultDimensionsMm },
      materialId: preset.defaultMaterial,
      thicknessMm: mat.defaultThicknessMm,
    }));
    setArtwork((prev) => ({
      ...prev,
      insideColor: mat.innerColor,
      paperFinish: mat.isCorrugated
        ? 'corrugated'
        : templateId === 'gift_bag'
          ? 'kraft'
          : 'matte',
    }));
  };

  const handleChangeUnit = (unit: UnitSystem) => {
    recordUndoCheckpoint();
    setConfig((prev) => ({ ...prev, unit }));
  };

  const handleChangeDimension = (axis: 'length' | 'width' | 'height', mmValue: number) => {
    recordUndoCheckpoint();
    setConfig((prev) => ({
      ...prev,
      dimensionsMm: { ...prev.dimensionsMm, [axis]: mmValue },
    }));
  };

  const handleChangeMaterial = (materialId: MaterialId) => {
    recordUndoCheckpoint();
    const mat = MATERIAL_SPECS[materialId];
    const nextFinish = mat.isCorrugated
      ? 'corrugated'
      : materialId === 'kraft_250'
        ? 'kraft'
        : materialId === 'glossy_paper'
          ? 'glossy'
          : materialId === 'coated_paper' || materialId === 'art_carton_350'
            ? 'glossy'
            : 'matte';
    setConfig((prev) => ({
      ...prev,
      materialId,
      thicknessMm: mat.defaultThicknessMm,
    }));
    setArtwork((prev) => ({
      ...prev,
      insideColor: mat.innerColor,
      paperFinish: nextFinish,
    }));
  };

  const handleChangeThickness = (thicknessMm: number) => {
    recordUndoCheckpoint();
    setConfig((prev) => ({ ...prev, thicknessMm }));
  };

  const handleChangeSizeMode = (sizeMode: SizeMode) => {
    recordUndoCheckpoint();
    setConfig((prev) => ({ ...prev, sizeMode }));
  };

  const handleChangeFold = (foldProgress: number) => {
    setConfig((prev) => ({ ...prev, foldProgress }));
  };

  const handleToggleLayer = (layer: keyof PackagingConfig['showLayers']) => {
    setConfig((prev) => ({
      ...prev,
      showLayers: {
        ...prev.showLayers,
        [layer]: !prev.showLayers[layer],
      },
    }));
  };

  const handleUpdateLineStyle = (layer: LineLayerKey, patch: Partial<LineStyleSetting>) => {
    recordUndoCheckpoint();
    setLineStyles((prev) => ({
      ...prev,
      [layer]: { ...prev[layer], ...patch },
    }));
  };

  const handleResetLineStyles = () => {
    recordUndoCheckpoint();
    setLineStyles(structuredClone(DEFAULT_LINE_STYLES));
    showNotice('Gaya garis dikembalikan ke standar (Bleed Hijau, Cut Biru, Crease Merah).');
  };

  const handleVerifyStructure = () => {
    setIsStructureVerified(true);
    showNotice('Dimensi dan struktur dieline terverifikasi siap untuk Artwork & Mockup 3D.');
  };

  const handleUpdatePanelArtwork = (panelId: string, next: PanelArtworkConfig) => {
    const now = Date.now();
    const last = lastArtworkCheckpointRef.current;
    if (last.panelId !== `outside:${panelId}` || now - last.ts > 650) {
      recordUndoCheckpoint();
      lastArtworkCheckpointRef.current = { panelId: `outside:${panelId}`, ts: now };
    } else {
      lastArtworkCheckpointRef.current.ts = now;
    }
    setArtwork((prev) => ({
      ...prev,
      panels: { ...prev.panels, [panelId]: next },
    }));
  };

  const handleUpdateInsidePanelArtwork = (panelId: string, next: PanelArtworkConfig) => {
    const now = Date.now();
    const last = lastArtworkCheckpointRef.current;
    if (last.panelId !== `inside:${panelId}` || now - last.ts > 650) {
      recordUndoCheckpoint();
      lastArtworkCheckpointRef.current = { panelId: `inside:${panelId}`, ts: now };
    } else {
      lastArtworkCheckpointRef.current.ts = now;
    }
    setArtwork((prev) => ({
      ...prev,
      insidePanels: { ...(prev.insidePanels ?? {}), [panelId]: next },
    }));
  };

  const handleUpdateArtworkMeta = (patch: Partial<Omit<ArtworkState, 'panels'>>) => {
    recordUndoCheckpoint();
    setArtwork((prev) => ({ ...prev, ...patch }));
  };

  const handleUpdateStudio = (patch: Partial<StudioEnvironmentConfig>) => {
    setStudio((prev) => ({ ...prev, ...patch }));
  };

  // Export Handlers
  const handleExportSvg = () => {
    exportDielineSvg(activeGeometry, lineStyles, exportBaseName);
    showNotice('File SVG dieline (Bleed, Cut, Crease) berhasil diunduh.');
  };

  const handleExportPdf = () => {
    exportDielinePdf(activeGeometry, lineStyles, exportBaseName);
    showNotice('File vektor PDF dieline berhasil diunduh.');
  };

  const handleExportDxf = () => {
    exportDielineDxf(activeGeometry, exportBaseName);
    showNotice('File CAD DXF (BLEED, CUT, CREASE) berhasil diunduh.');
  };

  const getActiveViewport = (): Viewport3DHandle | null => {
    if (activeSection === 'studio') return studioViewportRef.current;
    return miniViewportRef.current;
  };

  const handleExportRender = async (format: 'png' | 'jpg', scale = 2) => {
    const vp = getActiveViewport();
    if (!vp) {
      setViewMode('workspace');
      setActiveSection('studio');
      showNotice('Membuka 3D Mockup Studio—klik tombol Render lagi untuk mengunduh gambar.');
      return;
    }
    try {
      const canvas = await vp.captureRender(format, scale);
      await exportCanvasRender(canvas, format, `${exportBaseName}-mockup`);
      showNotice(`Render 3D ${format.toUpperCase()} (${scale}×) berhasil diunduh.`);
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Gagal merender gambar 3D.');
    }
  };

  const handleExportGlb = async () => {
    const vp = getActiveViewport();
    const root = vp?.getModelRoot();
    if (!root) {
      setViewMode('workspace');
      setActiveSection('studio');
      showNotice('Membuka 3D Mockup Studio—klik Export GLB setelah model 3D dimuat.');
      return;
    }
    try {
      await exportModelGlb(root, exportBaseName);
      showNotice('Model 3D biner (.glb) berhasil diunduh.');
    } catch (err) {
      showNotice(err instanceof Error ? err.message : 'Gagal mengekspor model GLB.');
    }
  };

  const activeNav: NavDestination = viewMode === 'dashboard' ? 'dashboard' : activeSection;

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#F8FAFC] text-slate-900">
      <TopBar
        viewMode={viewMode}
        projectName={activeProjectName}
        storageMode={storageMode}
        activeSection={activeSection}
        isSaving={isSaving}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onToggleMobileLeftNav={() => setMobileLeftNavOpen((v) => !v)}
        onToggleMobileRightPanel={() => setMobileRightPanelOpen((v) => !v)}
        onSelectSection={(sec) => {
          setViewMode('workspace');
          setActiveSection(sec);
          if (sec !== 'dielines') setShowImportInspector(false);
        }}
        onUploadFile={handleUploadFile}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSaveNow={handleSaveNow}
        onExportSvg={handleExportSvg}
        onExportPdf={handleExportPdf}
        onExportDxf={handleExportDxf}
        onExportRender={handleExportRender}
        onExportGlb={handleExportGlb}
      />

      {notice && (
        <div
          role="status"
          className="fixed top-14 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2 rounded-lg shadow-md"
        >
          {notice}
        </div>
      )}

      {pendingPhotoCalibration && (
        <PhotoCalibrationModal
          photoDataUrl={pendingPhotoCalibration.dataUrl}
          fileName={pendingPhotoCalibration.fileName}
          fileSizeBytes={pendingPhotoCalibration.fileSizeBytes}
          format={pendingPhotoCalibration.format}
          unit={config.unit}
          onCancel={() => setPendingPhotoCalibration(null)}
          onComplete={handleCompletePhotoCalibration}
        />
      )}

      <main className="flex-1 min-h-0 flex overflow-hidden">
        {/* Persistent Left Navigation & Design Tool Panel */}
        <LeftNavSidebar
          activeNav={activeNav}
          activeToolTab={sidebarTab}
          canvasTool={canvasTool}
          config={config}
          geometry={activeGeometry}
          importedDoc={importedDoc}
          importError={importError}
          isImporting={isImporting}
          recognizedResult={recognizedResult}
          mappingResult={mappingResult}
          mappingConfig={mappingConfig}
          selectedPanelId={selectedPanelId}
          mobileOpen={mobileLeftNavOpen}
          onCloseMobile={() => setMobileLeftNavOpen(false)}
          onNavigate={handleNavigate}
          onChangeToolTab={setSidebarTab}
          onChangeCanvasTool={setCanvasTool}
          onCanvasZoomAction={(type) => setZoomCommand({ id: Date.now(), type })}
          onSelectTemplate={handleSelectTemplate}
          onUploadFile={handleUploadFile}
          onOpenImportRules={() => setShowImportInspector(true)}
          onOpenPhotoCalibration={
            importedDoc?.originalPhotoDataUrl ? handleOpenPhotoCalibration : undefined
          }
          onApplyImportedDieline={handleApplyImportToEditor}
          onResetImport={handleResetImport}
          onSelectPanel={setSelectedPanelId}
          onUpdateMappingConfig={(updater) => {
            recordUndoCheckpoint();
            setIsStructureVerified(false);
            setMappingConfig(updater);
          }}
          onResetMapping={() => {
            recordUndoCheckpoint();
            setMappingConfig(EMPTY_MAPPING_CONFIG);
            setSelectedPanelId(null);
            setIsStructureVerified(false);
            showNotice('Pemetaan panel dikembalikan ke deteksi otomatis.');
          }}
        />

        {/* Dashboard View */}
        {viewMode === 'dashboard' && (
          <ProjectDashboard
            projects={projects}
            storageMode={storageMode}
            activeProjectId={activeProjectId}
            onOpenProject={loadProjectIntoWorkspace}
            onCreateProject={handleCreateProject}
            onRenameProject={handleRenameProject}
            onDuplicateProject={handleDuplicateProject}
            onDeleteProject={handleDeleteProject}
          />
        )}

        {/* Workspace: Dieline Generator (2D Dieline Canvas + Right Properties) */}
        {viewMode === 'workspace' && activeSection === 'dielines' && !showImportInspector && (
          <>
            <DielineCanvas2D
              config={config}
              lineStyles={lineStyles}
              geometry={activeGeometry}
              activeTool={canvasTool}
              onChangeTool={setCanvasTool}
              zoomCommand={zoomCommand}
              onToggleLayer={handleToggleLayer}
              classifiedPrimitives={
                config.sourceMode === 'imported' ? recognizedResult?.classified : undefined
              }
              selectedPrimitiveId={selectedPrimitiveId}
              onSelectPrimitive={setSelectedPrimitiveId}
              mappedNodes={mappingResult.nodes}
              selectedPanelId={selectedPanelId}
              onSelectPanel={(pid) => {
                setSelectedPanelId(pid);
                if (pid) setSidebarTab('mapping');
              }}
              showPanelLabels={sidebarTab === 'mapping'}
              rasterUnderlayUrl={
                config.sourceMode === 'imported' ? importedDoc?.rasterPreviewDataUrl : undefined
              }
              verificationStatus={verificationStatus}
              onVerifyStructure={handleVerifyStructure}
              onOpenPhotoCalibration={
                importedDoc?.originalPhotoDataUrl ? handleOpenPhotoCalibration : undefined
              }
            />
            <RightPanel
              config={config}
              lineStyles={lineStyles}
              geometry={activeGeometry}
              mappingResult={mappingResult}
              artwork={artwork}
              studio={studio}
              viewportRef={miniViewportRef}
              importedFileName={importedDoc?.fileName}
              verificationStatus={verificationStatus}
              mobileOpen={mobileRightPanelOpen}
              onCloseMobile={() => setMobileRightPanelOpen(false)}
              onChangeUnit={handleChangeUnit}
              onChangeDimension={handleChangeDimension}
              onChangeMaterial={handleChangeMaterial}
              onChangeThickness={handleChangeThickness}
              onChangeSizeMode={handleChangeSizeMode}
              onUpdateLineStyle={handleUpdateLineStyle}
              onResetLineStyles={handleResetLineStyles}
              onChangeFold={handleChangeFold}
              onExpand3D={() => setActiveSection('studio')}
              onExportSvg={handleExportSvg}
              onExportPdf={handleExportPdf}
              onExportDxf={handleExportDxf}
              onExportRender={handleExportRender}
              onExportGlb={handleExportGlb}
            />
          </>
        )}

        {/* Workspace Sub-View: Import Recognition Inspector */}
        {viewMode === 'workspace' && activeSection === 'dielines' && showImportInspector && (
          <div className="flex-1 flex flex-col min-w-0 h-full">
            <div className="bg-white border-b border-slate-200 px-4 py-2 flex items-center justify-between shrink-0">
              <button
                type="button"
                onClick={() => setShowImportInspector(false)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 hover:text-slate-900 px-2.5 py-1.5 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kembali ke 2D Dieline</span>
              </button>
              <span className="text-xs text-slate-500">
                File Import & Recognition Inspector
              </span>
            </div>
            <div className="flex-1 min-h-0 flex">
              <DielineImportWorkspace
                config={config}
                importedDoc={importedDoc}
                importError={importError}
                isImporting={isImporting}
                rules={recognitionRules}
                recognized={recognizedResult}
                selectedPrimitiveId={selectedPrimitiveId}
                onUploadFile={handleUploadFile}
                onUpdateRules={(updater) => {
                  setIsStructureVerified(false);
                  setRecognitionRules((prev) => (prev ? updater(prev) : prev));
                }}
                onSelectPrimitive={setSelectedPrimitiveId}
                onToggleLayer={handleToggleLayer}
                onApplyToEditor={handleApplyImportToEditor}
                onResetImport={handleResetImport}
              />
            </div>
          </div>
        )}

        {/* Workspace: Artwork Mapping Studio */}
        {viewMode === 'workspace' && activeSection === 'artwork' && (
          <ArtworkStudio
            config={config}
            lineStyles={lineStyles}
            geometry={activeGeometry}
            mappingResult={mappingResult}
            artwork={artwork}
            studio={studio}
            selectedPanelId={selectedPanelId}
            onSelectPanel={(pid) => setSelectedPanelId(pid)}
            onUpdatePanelArtwork={handleUpdatePanelArtwork}
            onUpdateInsidePanelArtwork={handleUpdateInsidePanelArtwork}
            onUpdateArtworkMeta={handleUpdateArtworkMeta}
            onChangeFold={handleChangeFold}
            onOpen3DStudio={() => setActiveSection('studio')}
          />
        )}

        {/* Workspace: 3D Mockup Studio */}
        {viewMode === 'workspace' && activeSection === 'studio' && (
          <div className="flex-1 relative min-w-0 h-full">
            <Viewport3D
              ref={studioViewportRef}
              config={config}
              geometry={activeGeometry}
              mappingResult={mappingResult}
              artwork={artwork}
              studio={studio}
              expanded={true}
              selectedPanelId={selectedPanelId}
              onSelectPanel={(pid) => setSelectedPanelId(pid)}
              onToggleExpand={() => setActiveSection('dielines')}
              onChangeFold={handleChangeFold}
              onChangeMaterial={handleChangeMaterial}
              onChangeThickness={handleChangeThickness}
              onUpdatePanelAngle={(panelId, foldAngleDeg) => {
                recordUndoCheckpoint();
                setMappingConfig((prev) => ({
                  ...prev,
                  overrides: {
                    ...prev.overrides,
                    [panelId]: {
                      ...prev.overrides[panelId],
                      foldAngleDeg,
                    },
                  },
                }));
              }}
              onUpdateStudio={handleUpdateStudio}
              onRequestRenderDownload={handleExportRender}
              onRequestGlbDownload={handleExportGlb}
            />
          </div>
        )}

        {/* Workspace: Export Center */}
        {viewMode === 'workspace' && activeSection === 'export' && (
          <ExportCenter
            projectName={activeProjectName}
            config={config}
            geometry={activeGeometry}
            mappingResult={mappingResult}
            importedFileName={importedDoc?.fileName}
            verificationStatus={verificationStatus}
            onExportSvg={handleExportSvg}
            onExportPdf={handleExportPdf}
            onExportDxf={handleExportDxf}
            onExportRender={handleExportRender}
            onExportGlb={handleExportGlb}
            onSwitchSection={(sec) => setActiveSection(sec)}
          />
        )}
      </main>
    </div>
  );
}
