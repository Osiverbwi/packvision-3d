import { MATERIAL_SPECS, TEMPLATE_PRESETS } from './dielineEngine';
import {
  DEFAULT_LINE_STYLES,
  type ArtworkState,
  type PackVisionProject,
  type PackagingConfig,
  type PanelArtworkConfig,
  type StudioEnvironmentConfig,
  type TemplateId,
} from '../types/packaging';

const STORAGE_KEY = 'packvision_projects_v1';

export type PersistenceMode = 'local-demo' | 'supabase';

export function createDefaultPanelArtwork(baseColor = '#FFFFFF'): PanelArtworkConfig {
  return {
    mode: 'color',
    color: baseColor,
    offsetX: 0,
    offsetY: 0,
    scale: 1,
    rotationDeg: 0,
    fitMode: 'contain',
    cropRect: { x: 0, y: 0, width: 1, height: 1 },
  };
}

export function createDefaultArtworkState(templateId: TemplateId): ArtworkState {
  const mat = MATERIAL_SPECS[TEMPLATE_PRESETS[templateId].defaultMaterial];
  return {
    panels: {},
    insidePanels: {},
    insideColor: mat.innerColor,
    cordColor: '#1D4ED8',
    paperFinish: mat.isCorrugated ? 'corrugated' : templateId === 'gift_bag' ? 'kraft' : 'matte',
  };
}

export function createDefaultStudioEnvironment(): StudioEnvironmentConfig {
  return {
    lightingPreset: 'studio_soft',
    lightIntensity: 1.05,
    shadowOpacity: 0.65,
    backgroundPreset: 'light_gray',
    cameraPreset: 'iso_hero',
  };
}

export function createDefaultPackagingConfig(templateId: TemplateId = 'mailer_box'): PackagingConfig {
  const preset = TEMPLATE_PRESETS[templateId];
  const mat = MATERIAL_SPECS[preset.defaultMaterial];
  return {
    sourceMode: 'parametric',
    templateId,
    unit: 'mm',
    dimensionsMm: { ...preset.defaultDimensionsMm },
    sizeMode: 'manufacture',
    materialId: preset.defaultMaterial,
    thicknessMm: mat.defaultThicknessMm,
    foldProgress: 1,
    showLayers: {
      bleed: true,
      cut: true,
      crease: true,
      glueFlap: true,
      dimensions: true,
      grid: true,
    },
  };
}

export function buildNewProject(
  name: string,
  templateId: TemplateId = 'mailer_box'
): PackVisionProject {
  const now = new Date().toISOString();
  return {
    id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || TEMPLATE_PRESETS[templateId].name,
    createdAt: now,
    updatedAt: now,
    config: createDefaultPackagingConfig(templateId),
    lineStyles: structuredClone(DEFAULT_LINE_STYLES),
    importedDoc: null,
    recognitionRules: null,
    mappingConfig: { anchorPanelId: null, overrides: {} },
    artwork: createDefaultArtworkState(templateId),
    studio: createDefaultStudioEnvironment(),
    isStructureVerified: false,
  };
}

function seedStarterProjects(): PackVisionProject[] {
  const baseTime = Date.now();
  const mailer = buildNewProject('Skincare Mailer Box 0427', 'mailer_box');
  mailer.id = 'demo-mailer-0427';
  mailer.createdAt = new Date(baseTime - 1000 * 60 * 180).toISOString();
  mailer.updatedAt = new Date(baseTime - 1000 * 60 * 18).toISOString();
  mailer.config.dimensionsMm = { length: 240, width: 170, height: 62 };

  const bag = buildNewProject('Boutique Tall Paper Bag', 'gift_bag');
  bag.id = 'demo-bag-101';
  bag.createdAt = new Date(baseTime - 1000 * 60 * 420).toISOString();
  bag.updatedAt = new Date(baseTime - 1000 * 60 * 95).toISOString();
  bag.artwork.panels = {
    front: {
      ...createDefaultPanelArtwork('#F5EFE6'),
      color: '#F5EFE6',
    },
  };

  const carton = buildNewProject('Serum Tuck End Carton', 'tuck_end_box');
  carton.id = 'demo-tuck-a20';
  carton.createdAt = new Date(baseTime - 1000 * 60 * 1440).toISOString();
  carton.updatedAt = new Date(baseTime - 1000 * 60 * 600).toISOString();

  const sleeve = buildNewProject('Matcha Tin Sleeve Pack', 'sleeve_box');
  sleeve.id = 'demo-sleeve-305';
  sleeve.createdAt = new Date(baseTime - 1000 * 60 * 2880).toISOString();
  sleeve.updatedAt = new Date(baseTime - 1000 * 60 * 1200).toISOString();
  sleeve.config.dimensionsMm = { length: 180, width: 92, height: 68 };

  return [mailer, bag, carton, sleeve];
}

function readLocalProjects(): PackVisionProject[] {
  if (typeof window === 'undefined' || !window.localStorage) {
    return seedStarterProjects();
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seeded = seedStarterProjects();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
      return seeded;
    }
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed;
    }
  } catch {
    // Corrupted localStorage falls back cleanly
  }
  const seeded = seedStarterProjects();
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // Ignore storage quota errors
  }
  return seeded;
}

function writeLocalProjects(projects: PackVisionProject[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(projects));
  } catch {
    // Ignore storage quota errors (e.g. oversized embedded image)
  }
}

async function fetchBackendMode(): Promise<PersistenceMode> {
  if (typeof fetch === 'undefined') return 'local-demo';
  try {
    const res = await fetch('/api/health');
    if (!res.ok) return 'local-demo';
    const data = (await res.json()) as { persistenceMode?: string };
    return data.persistenceMode === 'supabase' ? 'supabase' : 'local-demo';
  } catch {
    return 'local-demo';
  }
}

export const projectRepository = {
  async getMode(): Promise<PersistenceMode> {
    return fetchBackendMode();
  },

  async listProjects(): Promise<{ projects: PackVisionProject[]; mode: PersistenceMode }> {
    const mode = await fetchBackendMode();
    if (mode === 'supabase') {
      try {
        const res = await fetch('/api/projects');
        if (res.ok) {
          const data = (await res.json()) as { projects: PackVisionProject[] };
          if (Array.isArray(data.projects)) {
            writeLocalProjects(data.projects);
            return { projects: data.projects, mode };
          }
        }
      } catch {
        // Fall back to local demo list
      }
    }
    const local = readLocalProjects().sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
    );
    return { projects: local, mode: 'local-demo' };
  },

  async createProject(
    name: string,
    templateId: TemplateId = 'mailer_box'
  ): Promise<PackVisionProject> {
    const project = buildNewProject(name, templateId);
    const current = readLocalProjects();
    writeLocalProjects([project, ...current]);

    const mode = await fetchBackendMode();
    if (mode === 'supabase') {
      try {
        await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(project),
        });
      } catch {
        // Keep local copy safely
      }
    }
    return project;
  },

  async saveProject(project: PackVisionProject): Promise<PackVisionProject> {
    const updated: PackVisionProject = {
      ...project,
      updatedAt: new Date().toISOString(),
    };
    const current = readLocalProjects();
    const exists = current.some((p) => p.id === updated.id);
    const next = exists
      ? current.map((p) => (p.id === updated.id ? updated : p))
      : [updated, ...current];
    writeLocalProjects(next);

    const mode = await fetchBackendMode();
    if (mode === 'supabase') {
      try {
        await fetch(`/api/projects/${encodeURIComponent(updated.id)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(updated),
        });
      } catch {
        // Ignore network errors while local copy is persisted
      }
    }
    return updated;
  },

  async renameProject(id: string, nextName: string): Promise<PackVisionProject | null> {
    const trimmed = nextName.trim();
    if (!trimmed) return null;
    const current = readLocalProjects();
    const target = current.find((p) => p.id === id);
    if (!target) return null;
    return this.saveProject({ ...target, name: trimmed });
  },

  async duplicateProject(id: string): Promise<PackVisionProject | null> {
    const current = readLocalProjects();
    const target = current.find((p) => p.id === id);
    if (!target) return null;
    const now = new Date().toISOString();
    const copy: PackVisionProject = {
      ...structuredClone(target),
      id: `proj-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: `${target.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    writeLocalProjects([copy, ...current]);

    const mode = await fetchBackendMode();
    if (mode === 'supabase') {
      try {
        await fetch('/api/projects', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(copy),
        });
      } catch {
        // Keep local copy
      }
    }
    return copy;
  },

  async deleteProject(id: string): Promise<void> {
    const current = readLocalProjects();
    const next = current.filter((p) => p.id !== id);
    writeLocalProjects(next);

    const mode = await fetchBackendMode();
    if (mode === 'supabase') {
      try {
        await fetch(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' });
      } catch {
        // Ignore remote failure
      }
    }
  },
};
