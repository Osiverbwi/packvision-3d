import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Box,
  ChevronDown,
  Download,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  Layers,
  Menu,
  Redo2,
  Save,
  SlidersHorizontal,
  Undo2,
  Upload,
} from 'lucide-react';
import { useRef } from 'react';
import type { PersistenceMode } from '../lib/projectRepository';
import type { WorkspaceSection } from '../types/packaging';

interface TopBarProps {
  viewMode: 'dashboard' | 'workspace';
  projectName: string;
  storageMode: PersistenceMode;
  activeSection: WorkspaceSection;
  isSaving?: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onToggleMobileLeftNav: () => void;
  onToggleMobileRightPanel?: () => void;
  onSelectSection: (section: WorkspaceSection) => void;
  onUploadFile: (file: File) => void;
  onUndo: () => void;
  onRedo: () => void;
  onSaveNow: () => void;
  onExportSvg: () => void;
  onExportPdf: () => void;
  onExportDxf: () => void;
  onExportRender: (format: 'png' | 'jpg', scale?: number) => void;
  onExportGlb: () => void;
}

export function TopBar({
  viewMode,
  projectName,
  storageMode,
  activeSection,
  isSaving = false,
  canUndo,
  canRedo,
  onToggleMobileLeftNav,
  onToggleMobileRightPanel,
  onSelectSection,
  onUploadFile,
  onUndo,
  onRedo,
  onSaveNow,
  onExportSvg,
  onExportPdf,
  onExportDxf,
  onExportRender,
  onExportGlb,
}: TopBarProps) {
  const uploadInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="h-12 shrink-0 bg-white border-b border-slate-200 px-3 lg:px-4 flex items-center justify-between gap-4 shadow-2xs z-20">
      {/* Zone 1: Brand + Active Project */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileLeftNav}
          aria-label="Buka navigasi dan alat"
          className="lg:hidden w-8 h-8 flex items-center justify-center rounded-md text-slate-600 hover:bg-slate-100 cursor-pointer"
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="font-[family-name:var(--font-display)] text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
          PackVision 3D
        </span>

        {viewMode === 'workspace' && (
          <>
            <span className="hidden sm:inline text-slate-300">/</span>
            <span
              className="hidden sm:inline text-xs font-medium text-slate-700 truncate max-w-[180px]"
              title={projectName}
            >
              {projectName}
            </span>
          </>
        )}

        <span className="hidden xl:inline text-slate-300">·</span>
        <span className="hidden xl:inline text-[11px] text-slate-500 whitespace-nowrap">
          {storageMode === 'supabase' ? 'Supabase' : 'Local Demo'}
        </span>
      </div>

      {/* Zone 2: Workspace Tabs (2D Dieline & 3D Mockup) */}
      {viewMode === 'workspace' ? (
        <div
          className="flex items-center p-0.5 bg-slate-100 rounded-lg border border-slate-200/70 shrink-0"
          role="tablist"
          aria-label="Mode kanvas utama"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'dielines'}
            onClick={() => onSelectSection('dielines')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === 'dielines'
                ? 'bg-white text-blue-600 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5" aria-hidden="true" />
            <span>2D Dieline</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeSection === 'studio'}
            onClick={() => onSelectSection('studio')}
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
              activeSection === 'studio'
                ? 'bg-white text-blue-600 shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Box className="w-3.5 h-3.5" aria-hidden="true" />
            <span>3D Mockup</span>
          </button>
        </div>
      ) : (
        <div className="hidden md:block text-xs text-slate-500">
          Project Overview & Recent Mockups
        </div>
      )}

      {/* Zone 3: Upload, Undo, Redo, Save & Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        <input
          ref={uploadInputRef}
          type="file"
          accept=".svg,.pdf,.ai,.dxf,.png,.jpg,.jpeg"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onUploadFile(file);
            e.target.value = '';
          }}
        />

        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={() => uploadInputRef.current?.click()}
          title="Upload SVG, PDF, AI, DXF, atau PNG/JPG"
          className="h-8 px-2.5 gap-1.5 text-xs"
        >
          <Upload className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
          <span className="hidden sm:inline">Upload</span>
        </Button>

        <div className="hidden sm:flex items-center border border-slate-200 rounded-md bg-white overflow-hidden">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            className="h-8 w-8 flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer border-r border-slate-200"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            className="h-8 w-8 flex items-center justify-center text-slate-600 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <Button
          type="button"
          variant="outline"
          size="xs"
          onClick={onSaveNow}
          disabled={isSaving}
          title="Simpan proyek"
          className="h-8 px-2.5 gap-1.5 text-xs"
        >
          <Save className="w-3.5 h-3.5 text-slate-600" aria-hidden="true" />
          <span className="hidden sm:inline">{isSaving ? 'Saving...' : 'Save'}</span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button size="xs" className="h-8 px-2.5 gap-1.5 text-xs bg-blue-600 hover:bg-blue-700 text-white">
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Export</span>
                <ChevronDown className="w-3 h-3 opacity-80" aria-hidden="true" />
              </Button>
            }
          />
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Dieline CAD (2D Vector)</DropdownMenuLabel>
              <DropdownMenuItem onClick={onExportSvg}>
                <FileCode2 className="w-3.5 h-3.5 text-blue-600" />
                <span>SVG Dieline (.svg)</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportPdf}>
                <FileText className="w-3.5 h-3.5 text-red-600" />
                <span>PDF Dieline (.pdf)</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportDxf}>
                <FileSpreadsheet className="w-3.5 h-3.5 text-amber-600" />
                <span>DXF CAD (.dxf)</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>3D Mockup & Render</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => onExportRender('png', 2)}>
                <FileImage className="w-3.5 h-3.5 text-emerald-600" />
                <span>Render PNG HD (.png)</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onExportRender('jpg', 2)}>
                <FileImage className="w-3.5 h-3.5 text-slate-600" />
                <span>Render JPG (.jpg)</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onExportGlb}>
                <Box className="w-3.5 h-3.5 text-blue-600" />
                <span>Model 3D (.glb)</span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {viewMode === 'workspace' && activeSection === 'dielines' && onToggleMobileRightPanel && (
          <button
            type="button"
            onClick={onToggleMobileRightPanel}
            aria-label="Buka panel properti"
            title="Properties"
            className="xl:hidden w-8 h-8 flex items-center justify-center rounded-md border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </header>
  );
}
