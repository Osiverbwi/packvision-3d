import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ArrowRight,
  Box,
  Clock,
  Copy,
  Database,
  FolderOpen,
  MoreVertical,
  Pencil,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { MATERIAL_SPECS, TEMPLATE_PRESETS, buildParametricDieline } from '../lib/dielineEngine';
import type { PersistenceMode } from '../lib/projectRepository';
import type { PackVisionProject, TemplateId } from '../types/packaging';

interface ProjectDashboardProps {
  projects: PackVisionProject[];
  storageMode: PersistenceMode;
  activeProjectId: string | null;
  onOpenProject: (project: PackVisionProject, startWithImport?: boolean) => void;
  onCreateProject: (name: string, templateId: TemplateId, startWithImport?: boolean) => void;
  onRenameProject: (id: string, name: string) => void;
  onDuplicateProject: (id: string) => void;
  onDeleteProject: (id: string) => void;
}

function ProjectThumbnail({ project }: { project: PackVisionProject }) {
  const geometry = useMemo(() => buildParametricDieline(project.config), [project.config]);
  const w = Math.max(10, geometry.sheetWidthMm);
  const h = Math.max(10, geometry.sheetHeightMm);
  const styles = project.lineStyles;

  return (
    <div className="h-36 w-full bg-[#F8FAFC] border-b border-slate-200 flex items-center justify-center p-3 overflow-hidden">
      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="w-full h-full max-h-28"
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        {geometry.bleedPaths.map((p) => (
          <path
            key={p.id}
            d={p.d}
            fill="none"
            stroke={styles.bleed.color}
            strokeWidth={Math.max(1.2, w * 0.004)}
          />
        ))}
        {geometry.cutPaths.map((p) => (
          <path
            key={p.id}
            d={p.d}
            fill="#FFFFFF"
            fillOpacity={0.9}
            stroke={styles.cut.color}
            strokeWidth={Math.max(1.5, w * 0.006)}
          />
        ))}
        {geometry.creaseLines.map((l) => (
          <line
            key={l.id}
            x1={l.x1}
            y1={l.y1}
            x2={l.x2}
            y2={l.y2}
            stroke={styles.crease.color}
            strokeWidth={Math.max(1.1, w * 0.0045)}
            strokeDasharray={`${w * 0.02} ${w * 0.015}`}
          />
        ))}
      </svg>
    </div>
  );
}

function formatRelativeDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Baru saja';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ProjectDashboard({
  projects,
  storageMode,
  activeProjectId,
  onOpenProject,
  onCreateProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
}: ProjectDashboardProps) {
  const [search, setSearch] = useState('');
  const [templateFilter, setTemplateFilter] = useState<'all' | TemplateId>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('Kemasan Baru');
  const [newTemplate, setNewTemplate] = useState<TemplateId>('mailer_box');

  const [renameTarget, setRenameTarget] = useState<PackVisionProject | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PackVisionProject | null>(null);

  const recentProjects = useMemo(() => {
    return [...projects]
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
      .slice(0, 3);
  }, [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return projects.filter((p) => {
      if (templateFilter !== 'all' && p.config.templateId !== templateFilter) return false;
      if (!q) return true;
      const presetName = TEMPLATE_PRESETS[p.config.templateId]?.name.toLowerCase() ?? '';
      const importedName = p.importedDoc?.fileName.toLowerCase() ?? '';
      return (
        p.name.toLowerCase().includes(q) ||
        presetName.includes(q) ||
        importedName.includes(q)
      );
    });
  }, [projects, search, templateFilter]);

  const handleConfirmCreate = (startWithImport = false) => {
    onCreateProject(
      newName.trim() || TEMPLATE_PRESETS[newTemplate].name,
      newTemplate,
      startWithImport
    );
    setCreateOpen(false);
    setNewName('Kemasan Baru');
  };

  return (
    <div className="flex-1 h-full flex flex-col bg-[#F8FAFC] text-slate-900 overflow-y-auto">
      <div className="max-w-6xl w-full mx-auto px-6 py-7 flex flex-col gap-7">
        {/* Dashboard Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
              <Database className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
              <span>{storageMode === 'supabase' ? 'Supabase Connected' : 'Local Demo Mode'}</span>
              <span aria-hidden="true">·</span>
              <span>{projects.length} proyek tersimpan</span>
            </div>
            <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-slate-900">
              Project Dashboard
            </h1>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap">
            {activeProjectId && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  const curr = projects.find((p) => p.id === activeProjectId);
                  if (curr) onOpenProject(curr);
                }}
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Lanjutkan Proyek</span>
              </Button>
            )}
            <Button
              size="sm"
              className="bg-blue-600 hover:bg-blue-700 text-white"
              onClick={() => {
                setNewName(`Proyek Kemasan ${projects.length + 1}`);
                setCreateOpen(true);
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Buat Proyek Baru</span>
            </Button>
          </div>
        </div>

        {/* Recent Projects Strip */}
        {recentProjects.length > 0 && (
          <section className="space-y-3" aria-label="Proyek terbaru">
            <div className="flex items-center justify-between">
              <h2 className="font-[family-name:var(--font-display)] text-sm font-semibold text-slate-900 flex items-center gap-2">
                <Clock className="w-4 h-4 text-blue-600" aria-hidden="true" />
                <span>Recent Projects</span>
              </h2>
              <span className="text-xs text-slate-500">Terakhir dibuka atau diedit</span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {recentProjects.map((project) => {
                const preset = TEMPLATE_PRESETS[project.config.templateId];
                const dims = project.config.dimensionsMm;
                const isCurrent = project.id === activeProjectId;
                return (
                  <button
                    key={`recent-${project.id}`}
                    type="button"
                    onClick={() => onOpenProject(project)}
                    className={`bg-white border rounded-xl p-3.5 text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                      isCurrent
                        ? 'border-blue-600 ring-1 ring-blue-600/20'
                        : 'border-slate-200 hover:border-blue-400'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="text-sm font-semibold text-slate-900 truncate">
                        {project.name}
                      </div>
                      <div className="text-xs text-slate-500 truncate">
                        {preset.name} ·{' '}
                        <span className="font-[family-name:var(--font-mono)] tabular-nums">
                          {Math.round(dims.length)}×{Math.round(dims.width)}×{Math.round(dims.height)} mm
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 tabular-nums">
                        {formatRelativeDate(project.updatedAt)}
                      </div>
                    </div>
                    <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* Filter & Search Bar */}
        <section className="space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All Projects' },
                  { id: 'mailer_box', label: 'Mailer Box' },
                  { id: 'tuck_end_box', label: 'Folding Carton' },
                  { id: 'gift_bag', label: 'Paper Bag' },
                  { id: 'sleeve_box', label: 'Sleeve Box' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setTemplateFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    templateFilter === tab.id
                      ? 'bg-white text-blue-600 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-68 shrink-0">
              <Search
                className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari proyek atau template..."
                className="pl-9 bg-white h-9"
              />
            </div>
          </div>

          {/* Project Grid */}
          {filtered.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-12 text-center flex flex-col items-center gap-3">
              <Box className="w-8 h-8 text-slate-400" aria-hidden="true" />
              <div className="text-sm font-semibold text-slate-900">
                {projects.length === 0
                  ? 'Belum ada proyek kemasan'
                  : 'Tidak ada proyek yang cocok dengan filter'}
              </div>
              <p className="text-xs text-slate-500 max-w-md">
                Buat proyek baru dari template parametrik atau impor file SVG, PDF, AI, DXF, atau foto dieline.
              </p>
              <Button
                size="sm"
                className="mt-2"
                onClick={() => {
                  setSearch('');
                  setTemplateFilter('all');
                  setCreateOpen(true);
                }}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Buat Proyek Baru</span>
              </Button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {filtered.map((project) => {
                const preset = TEMPLATE_PRESETS[project.config.templateId];
                const material = MATERIAL_SPECS[project.config.materialId];
                const dims = project.config.dimensionsMm;

                return (
                  <Card
                    key={project.id}
                    className="bg-white border border-slate-200 hover:border-blue-400 transition-colors flex flex-col justify-between p-0 ring-0"
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenProject(project)}
                        className="w-full text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                      >
                        <ProjectThumbnail project={project} />
                      </button>
                      <CardHeader className="pt-4 pb-2 px-4">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <CardTitle className="text-base font-semibold text-slate-900 truncate">
                              {project.name}
                            </CardTitle>
                            <p className="text-xs text-slate-500 mt-0.5 truncate">
                              {project.config.sourceMode === 'imported' && project.importedDoc
                                ? `Imported: ${project.importedDoc.fileName}`
                                : `${preset.name} · ${preset.code}`}
                            </p>
                          </div>

                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Aksi proyek ${project.name}`}
                                />
                              }
                            >
                              <MoreVertical className="w-4 h-4 text-slate-500" />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="w-44">
                              <DropdownMenuItem onClick={() => onOpenProject(project)}>
                                <FolderOpen className="w-3.5 h-3.5" />
                                <span>Buka Workspace</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => {
                                  setRenameTarget(project);
                                  setRenameValue(project.name);
                                }}
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Ganti Nama</span>
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => onDuplicateProject(project.id)}>
                                <Copy className="w-3.5 h-3.5" />
                                <span>Duplikasi</span>
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => setDeleteTarget(project)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Hapus</span>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </CardHeader>

                      <CardContent className="px-4 pb-3 space-y-1 text-xs text-slate-600">
                        <div className="font-[family-name:var(--font-mono)] tabular-nums text-slate-700">
                          {Math.round(dims.length)} × {Math.round(dims.width)} ×{' '}
                          {Math.round(dims.height)} mm
                        </div>
                        <div className="text-slate-500">
                          {material.name} ({project.config.thicknessMm.toFixed(1)} mm)
                        </div>
                      </CardContent>
                    </div>

                    <CardFooter className="px-4 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between">
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formatRelativeDate(project.updatedAt)}
                      </span>
                      <Button
                        size="xs"
                        variant="outline"
                        onClick={() => onOpenProject(project)}
                        className="border-slate-200 hover:border-blue-600 hover:text-blue-600"
                      >
                        <span>Buka</span>
                        <ArrowRight className="w-3 h-3" aria-hidden="true" />
                      </Button>
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Create Project Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle>Buat Proyek Kemasan Baru</DialogTitle>
            <DialogDescription>
              Pilih struktur kemasan parametrik awal atau langsung mulai dengan mengimpor file dieline.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="new-project-name" className="text-xs font-medium text-slate-700">
                Nama Proyek
              </Label>
              <Input
                id="new-project-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Misal: Kotak Serum Vitamin C 30ml"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-medium text-slate-700">Template Awal</Label>
              <div className="grid grid-cols-2 gap-2.5">
                {(Object.keys(TEMPLATE_PRESETS) as TemplateId[]).map((tid) => {
                  const preset = TEMPLATE_PRESETS[tid];
                  const active = newTemplate === tid;
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => setNewTemplate(tid)}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-blue-600 bg-blue-50/60'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-slate-900">
                          {preset.name}
                        </span>
                        <span className="text-[10px] font-[family-name:var(--font-mono)] text-slate-500">
                          {preset.code}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1 line-clamp-2">
                        {preset.description}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <DialogFooter className="sm:justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleConfirmCreate(true)}
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Impor File Dieline</span>
            </Button>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => setCreateOpen(false)}>
                Batal
              </Button>
              <Button type="button" onClick={() => handleConfirmCreate(false)}>
                Buat Proyek
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Rename Project Dialog */}
      <Dialog
        open={Boolean(renameTarget)}
        onOpenChange={(open) => {
          if (!open) setRenameTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-sm bg-white">
          <DialogHeader>
            <DialogTitle>Ganti Nama Proyek</DialogTitle>
            <DialogDescription>Masukkan nama baru untuk proyek dieline ini.</DialogDescription>
          </DialogHeader>
          <div className="py-1">
            <Input
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && renameTarget && renameValue.trim()) {
                  onRenameProject(renameTarget.id, renameValue.trim());
                  setRenameTarget(null);
                }
              }}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setRenameTarget(null)}>
              Batal
            </Button>
            <Button
              type="button"
              disabled={!renameValue.trim()}
              onClick={() => {
                if (renameTarget && renameValue.trim()) {
                  onRenameProject(renameTarget.id, renameValue.trim());
                  setRenameTarget(null);
                }
              }}
            >
              Simpan
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-sm bg-white">
          <DialogHeader>
            <DialogTitle>Hapus Proyek?</DialogTitle>
            <DialogDescription>
              Proyek "{deleteTarget?.name}" beserta pengaturan dieline dan artwork-nya akan dihapus permanen.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => setDeleteTarget(null)}>
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  onDeleteProject(deleteTarget.id);
                  setDeleteTarget(null);
                }
              }}
            >
              Hapus Proyek
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
