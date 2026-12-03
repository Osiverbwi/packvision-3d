import {
  AlertTriangle,
  CheckCircle2,
  Grid3X3,
  Hand,
  Maximize2,
  MousePointer,
  Ruler,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formatDim } from '../lib/dielineEngine';
import {
  DEFAULT_LINE_STYLES,
  type ClassifiedPrimitive,
  type DielineGeometry,
  type LineStyleConfig,
  type MappedPanelNode,
  type PackagingConfig,
  type PanelRegion,
  type StructureVerificationStatus,
} from '../types/packaging';

interface DielineCanvas2DProps {
  config: PackagingConfig;
  lineStyles?: LineStyleConfig;
  geometry: DielineGeometry;
  activeTool?: ToolMode;
  onChangeTool?: (tool: ToolMode) => void;
  zoomCommand?: { id: number; type: 'in' | 'out' | 'fit' } | null;
  onToggleLayer: (layer: keyof PackagingConfig['showLayers']) => void;
  classifiedPrimitives?: ClassifiedPrimitive[];
  selectedPrimitiveId?: string | null;
  onSelectPrimitive?: (primitiveId: string | null) => void;
  mappedNodes?: MappedPanelNode[];
  selectedPanelId?: string | null;
  onSelectPanel?: (panelId: string | null) => void;
  showPanelLabels?: boolean;
  rasterUnderlayUrl?: string;
  verificationStatus?: StructureVerificationStatus;
  onVerifyStructure?: () => void;
  onOpenPhotoCalibration?: () => void;
}

type ToolMode = 'select' | 'pan';

export function DielineCanvas2D({
  config,
  lineStyles = DEFAULT_LINE_STYLES,
  geometry,
  activeTool,
  onChangeTool,
  zoomCommand,
  onToggleLayer,
  classifiedPrimitives,
  selectedPrimitiveId,
  onSelectPrimitive,
  mappedNodes,
  selectedPanelId,
  onSelectPanel,
  showPanelLabels = false,
  rasterUnderlayUrl,
  verificationStatus,
  onVerifyStructure,
  onOpenPhotoCalibration,
}: DielineCanvas2DProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [internalTool, setInternalTool] = useState<ToolMode>(
    classifiedPrimitives || onSelectPanel ? 'select' : 'pan'
  );
  const tool = activeTool ?? internalTool;
  const setTool = (next: ToolMode) => {
    setInternalTool(next);
    onChangeTool?.(next);
  };
  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [hoveredPanel, setHoveredPanel] = useState<PanelRegion | null>(null);
  const [showRasterUnderlay, setShowRasterUnderlay] = useState(true);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const fitToContainer = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pad = 72;
    const availW = Math.max(200, rect.width - pad * 2);
    const availH = Math.max(200, rect.height - pad * 2);
    const scale = Math.min(availW / geometry.sheetWidthMm, availH / geometry.sheetHeightMm);
    const clampedZoom = Math.max(0.25, Math.min(4, scale));
    setZoom(clampedZoom);
    setPan({
      x: (rect.width - geometry.sheetWidthMm * clampedZoom) / 2,
      y: (rect.height - geometry.sheetHeightMm * clampedZoom) / 2,
    });
  }, [geometry.sheetWidthMm, geometry.sheetHeightMm]);

  useEffect(() => {
    fitToContainer();
  }, [fitToContainer]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      fitToContainer();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitToContainer]);

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const pointerX = e.clientX - rect.left;
    const pointerY = e.clientY - rect.top;

    const factor = e.deltaY < 0 ? 1.12 : 0.89;
    const nextZoom = Math.max(0.2, Math.min(6, zoom * factor));
    const scaleRatio = nextZoom / zoom;

    setPan({
      x: pointerX - (pointerX - pan.x) * scaleRatio,
      y: pointerY - (pointerY - pan.y) * scaleRatio,
    });
    setZoom(nextZoom);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (tool !== 'pan' && e.button !== 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const stepZoom = useCallback(
    (factor: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.width / 2;
      const cy = rect.height / 2;
      setZoom((prevZoom) => {
        const nextZoom = Math.max(0.2, Math.min(6, prevZoom * factor));
        const ratio = nextZoom / prevZoom;
        setPan((prevPan) => ({
          x: cx - (cx - prevPan.x) * ratio,
          y: cy - (cy - prevPan.y) * ratio,
        }));
        return nextZoom;
      });
    },
    []
  );

  useEffect(() => {
    if (!zoomCommand) return;
    if (zoomCommand.type === 'in') stepZoom(1.18);
    else if (zoomCommand.type === 'out') stepZoom(0.84);
    else if (zoomCommand.type === 'fit') fitToContainer();
  }, [zoomCommand, stepZoom, fitToContainer]);

  const zoomPercent = Math.round(zoom * 100);
  const hasGlueFlap = (geometry.glueFlapPaths?.length ?? 0) > 0;

  return (
    <div className="relative flex-1 h-full bg-[#F8FAFC] overflow-hidden select-none">
      {/* Top-Left Layer Legend */}
      <div className="absolute top-4 left-4 z-10 flex flex-col gap-1.5 bg-white/95 border border-slate-200 rounded-xl px-3.5 py-2.5">
        <button
          type="button"
          onClick={() => onToggleLayer('bleed')}
          className={`flex items-center gap-2.5 text-xs cursor-pointer transition-opacity ${
            config.showLayers.bleed ? 'opacity-100 text-slate-700' : 'opacity-40 text-slate-400'
          }`}
        >
          <span
            className="w-5 block"
            style={{
              borderTop: `2px ${lineStyles.bleed.dashPattern === 'dashed' ? 'dashed' : 'solid'} ${lineStyles.bleed.color}`,
            }}
            aria-hidden="true"
          />
          <span>Bleed ({geometry.bleedOffsetMm} mm)</span>
        </button>
        <button
          type="button"
          onClick={() => onToggleLayer('cut')}
          className={`flex items-center gap-2.5 text-xs cursor-pointer transition-opacity ${
            config.showLayers.cut ? 'opacity-100 text-slate-700' : 'opacity-40 text-slate-400'
          }`}
        >
          <span
            className="w-5 block"
            style={{
              borderTop: `2px ${lineStyles.cut.dashPattern === 'dashed' ? 'dashed' : 'solid'} ${lineStyles.cut.color}`,
            }}
            aria-hidden="true"
          />
          <span>Cut</span>
        </button>
        <button
          type="button"
          onClick={() => onToggleLayer('crease')}
          className={`flex items-center gap-2.5 text-xs cursor-pointer transition-opacity ${
            config.showLayers.crease ? 'opacity-100 text-slate-700' : 'opacity-40 text-slate-400'
          }`}
        >
          <span
            className="w-5 block"
            style={{
              borderTop: `2px ${lineStyles.crease.dashPattern === 'dashed' ? 'dashed' : 'solid'} ${lineStyles.crease.color}`,
            }}
            aria-hidden="true"
          />
          <span>Crease</span>
        </button>
        {hasGlueFlap && (
          <button
            type="button"
            onClick={() => onToggleLayer('glueFlap')}
            className={`flex items-center gap-2.5 text-xs cursor-pointer transition-opacity ${
              config.showLayers.glueFlap
                ? 'opacity-100 text-slate-700'
                : 'opacity-40 text-slate-400'
            }`}
          >
            <span
              className="w-5 block"
              style={{
                borderTop: `2px ${lineStyles.glueFlap.dashPattern === 'dashed' ? 'dashed' : 'solid'} ${lineStyles.glueFlap.color}`,
              }}
              aria-hidden="true"
            />
            <span>Glue flap</span>
          </button>
        )}
        {rasterUnderlayUrl && (
          <button
            type="button"
            onClick={() => setShowRasterUnderlay((v) => !v)}
            className={`flex items-center gap-2.5 text-xs cursor-pointer pt-1 border-t border-slate-100 transition-opacity ${
              showRasterUnderlay ? 'opacity-100 text-slate-700' : 'opacity-45 text-slate-400'
            }`}
          >
            <span className="w-5 h-2.5 rounded-xs bg-slate-200 border border-slate-300 block" />
            <span>Preview dokumen</span>
          </button>
        )}
      </div>

      {/* Hybrid Structure Verification Bar (Estimasi / Perlu Konfirmasi) */}
      {(verificationStatus === 'photo_estimate' ||
        verificationStatus === 'needs_confirmation') && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 flex items-center gap-3 bg-white border border-amber-300 rounded-xl px-3.5 py-2 shadow-xs max-w-[92%]">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
          <div className="text-xs text-slate-700 leading-snug">
            <span className="font-semibold text-slate-900">
              {verificationStatus === 'photo_estimate'
                ? 'Estimasi Foto (Belum Terverifikasi)'
                : 'Struktur Custom Perlu Konfirmasi'}
            </span>
            <span className="hidden sm:inline text-slate-500">
              {' '}
              · Periksa dimensi & panel sebelum diproduksi.
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {verificationStatus === 'photo_estimate' && onOpenPhotoCalibration && (
              <button
                type="button"
                onClick={onOpenPhotoCalibration}
                className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
              >
                Kalibrasi Foto
              </button>
            )}
            {onVerifyStructure && (
              <button
                type="button"
                onClick={onVerifyStructure}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Konfirmasi & Verifikasi</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Top-Right Hovered Panel Info */}
      {hoveredPanel && (
        <div className="absolute top-4 right-4 z-10 bg-white border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-700 flex items-center gap-2">
          <span className="font-semibold text-slate-900">{hoveredPanel.name}</span>
          <span aria-hidden="true" className="text-slate-300">
            ·
          </span>
          <span className="font-[family-name:var(--font-mono)] tabular-nums text-slate-600">
            {formatDim(hoveredPanel.width, config.unit)} ×{' '}
            {formatDim(hoveredPanel.height, config.unit)}
          </span>
        </div>
      )}

      {/* Interactive SVG CAD Viewport */}
      <div
        ref={containerRef}
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`w-full h-full ${
          tool === 'pan' ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
        }`}
      >
        {config.showLayers.grid && (
          <div
            aria-hidden="true"
            className="absolute inset-0 pointer-events-none"
            style={{
              backgroundImage: 'radial-gradient(#cbd5e1 1px, transparent 1px)',
              backgroundSize: `${Math.max(14, 20 * zoom)}px ${Math.max(14, 20 * zoom)}px`,
              backgroundPosition: `${pan.x}px ${pan.y}px`,
            }}
          />
        )}

        <svg className="w-full h-full overflow-visible pointer-events-auto">
          <defs>
            <marker
              id="dim-arrow-start"
              viewBox="0 0 8 8"
              refX="1"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 7 1 L 1 4 L 7 7 z" fill="#0284C7" />
            </marker>
            <marker
              id="dim-arrow-end"
              viewBox="0 0 8 8"
              refX="7"
              refY="4"
              markerWidth="6"
              markerHeight="6"
              orient="auto"
            >
              <path d="M 1 1 L 7 4 L 1 7 z" fill="#0284C7" />
            </marker>
          </defs>

          <g transform={`translate(${pan.x}, ${pan.y}) scale(${zoom})`}>
            {/* Optional Raster Preview Underlay for PDF/AI/PNG/JPG */}
            {rasterUnderlayUrl && showRasterUnderlay && (
              <image
                href={rasterUnderlayUrl}
                x={12}
                y={12}
                width={Math.max(10, geometry.sheetWidthMm - 24)}
                height={Math.max(10, geometry.sheetHeightMm - 24)}
                opacity={0.28}
                preserveAspectRatio="xMidYMid meet"
                pointerEvents="none"
              />
            )}

            {/* Subtle paper silhouette inside Cut path (parametric or closed imported cut) */}
            {!rasterUnderlayUrl &&
              geometry.cutPaths.map((p) => (
                <path
                  key={`${p.id}-fill`}
                  d={p.d}
                  fill="#FFFFFF"
                  fillOpacity={0.85}
                  stroke="none"
                />
              ))}

            {/* Interactive Panel Regions & Selection */}
            {geometry.panels.map((panel) => {
              const isHovered = hoveredPanel?.id === panel.id;
              const isSelected = selectedPanelId === panel.id;
              const mappedNode = mappedNodes?.find((n) => n.id === panel.id);
              const isAnchor = mappedNode?.isAnchor ?? false;
              const displayRole = mappedNode?.role ?? panel.role;
              const fill = isSelected
                ? '#2563EB'
                : isAnchor && showPanelLabels
                  ? '#0EA5E9'
                  : displayRole === 'glue_flap'
                    ? '#F59E0B'
                    : isHovered
                      ? '#3B82F6'
                      : 'transparent';
              const fillOpacity = isSelected
                ? 0.16
                : isAnchor && showPanelLabels
                  ? 0.08
                  : displayRole === 'glue_flap'
                    ? 0.08
                    : isHovered
                      ? 0.08
                      : 0;
              const stroke = isSelected
                ? '#1D4ED8'
                : isAnchor && showPanelLabels
                  ? '#0284C7'
                  : 'none';
              const strokeWidth = isSelected ? 1.8 / zoom : 1.1 / zoom;
              const commonHandlers = {
                fill,
                fillOpacity,
                stroke,
                strokeWidth,
                onMouseEnter: () => setHoveredPanel(panel),
                onMouseLeave: () => setHoveredPanel(null),
                onClick: (e: React.MouseEvent<SVGElement>) => {
                  if (tool !== 'select' || !onSelectPanel) return;
                  e.stopPropagation();
                  onSelectPanel(panel.id);
                },
                className: tool === 'select' && onSelectPanel ? 'cursor-pointer' : '',
              };

              if (panel.polygonMm && panel.polygonMm.length >= 3) {
                return (
                  <polygon
                    key={panel.id}
                    points={panel.polygonMm.map(([px, py]) => `${px},${py}`).join(' ')}
                    {...commonHandlers}
                  />
                );
              }

              return (
                <rect
                  key={panel.id}
                  x={panel.x}
                  y={panel.y}
                  width={panel.width}
                  height={panel.height}
                  {...commonHandlers}
                />
              );
            })}

            {/* Bleed Paths */}
            {config.showLayers.bleed &&
              geometry.bleedPaths.map((p) => (
                <path
                  key={p.id}
                  d={p.d}
                  fill="none"
                  stroke={lineStyles.bleed.color}
                  strokeWidth={(lineStyles.bleed.strokeWidthMm * 3) / zoom}
                  strokeDasharray={
                    lineStyles.bleed.dashPattern === 'dashed'
                      ? `${5 / zoom} ${3.5 / zoom}`
                      : undefined
                  }
                  pointerEvents="none"
                />
              ))}

            {/* Glue Flap Paths */}
            {config.showLayers.glueFlap &&
              (geometry.glueFlapPaths || []).map((p) => (
                <path
                  key={p.id}
                  d={p.d}
                  fill={lineStyles.glueFlap.color}
                  fillOpacity={0.14}
                  stroke={lineStyles.glueFlap.color}
                  strokeWidth={(lineStyles.glueFlap.strokeWidthMm * 3.4) / zoom}
                  strokeDasharray={
                    lineStyles.glueFlap.dashPattern === 'dashed'
                      ? `${5 / zoom} ${3.5 / zoom}`
                      : undefined
                  }
                  pointerEvents="none"
                />
              ))}

            {/* Cut Paths & Punch Holes */}
            {config.showLayers.cut && (
              <g pointerEvents="none">
                {geometry.cutPaths.map((p) => (
                  <path
                    key={p.id}
                    d={p.d}
                    fill="none"
                    stroke={lineStyles.cut.color}
                    strokeWidth={(lineStyles.cut.strokeWidthMm * 3.4) / zoom}
                    strokeDasharray={
                      lineStyles.cut.dashPattern === 'dashed'
                        ? `${5 / zoom} ${3.5 / zoom}`
                        : undefined
                    }
                    strokeLinejoin="round"
                  />
                ))}
                {geometry.holes.map((hole, i) => (
                  <circle
                    key={`hole-${i}`}
                    cx={hole.cx}
                    cy={hole.cy}
                    r={hole.r}
                    fill="#F8FAFC"
                    stroke={lineStyles.cut.color}
                    strokeWidth={(lineStyles.cut.strokeWidthMm * 3) / zoom}
                  />
                ))}
              </g>
            )}

            {/* Crease Lines */}
            {config.showLayers.crease &&
              geometry.creaseLines.map((l) => (
                <line
                  key={l.id}
                  x1={l.x1}
                  y1={l.y1}
                  x2={l.x2}
                  y2={l.y2}
                  stroke={lineStyles.crease.color}
                  strokeWidth={(lineStyles.crease.strokeWidthMm * 3.3) / zoom}
                  strokeDasharray={
                    lineStyles.crease.dashPattern === 'dashed'
                      ? `${5 / zoom} ${3.5 / zoom}`
                      : undefined
                  }
                  pointerEvents="none"
                />
              ))}

            {/* Panel Mapping Labels (shown when Panel Mapping tab is active) */}
            {showPanelLabels &&
              geometry.panels.map((panel) => {
                const mappedNode = mappedNodes?.find((n) => n.id === panel.id);
                const label = mappedNode?.name || panel.name;
                const isAnchor = mappedNode?.isAnchor ?? false;
                const isSelected = selectedPanelId === panel.id;
                const cx = panel.x + panel.width / 2;
                const cy = panel.y + panel.height / 2;
                const minSide = Math.min(panel.width, panel.height);
                const fontSize = Math.min(11 / zoom, Math.max(5.5 / zoom, minSide * 0.22));
                return (
                  <g key={`label-${panel.id}`} pointerEvents="none">
                    <text
                      x={cx}
                      y={isAnchor ? cy - fontSize * 0.55 : cy}
                      fill={isSelected ? '#1D4ED8' : '#0F172A'}
                      fontSize={fontSize}
                      fontWeight={isSelected || isAnchor ? 700 : 600}
                      textAnchor="middle"
                      dominantBaseline="middle"
                    >
                      {label}
                    </text>
                    {isAnchor && (
                      <text
                        x={cx}
                        y={cy + fontSize * 0.7}
                        fill="#0284C7"
                        fontSize={fontSize * 0.82}
                        fontWeight={600}
                        textAnchor="middle"
                        dominantBaseline="middle"
                      >
                        Anchor (Base)
                      </text>
                    )}
                  </g>
                );
              })}

            {/* Interactive Clickable Hit-Targets for Imported Primitives (Manual Override) */}
            {!showPanelLabels &&
              classifiedPrimitives &&
              onSelectPrimitive &&
              tool === 'select' &&
              classifiedPrimitives.map((item) => {
                const p = item.primitive;
                const isSelected = selectedPrimitiveId === p.id;
                if (p.kind === 'circle' && p.center && p.radius !== undefined) {
                  return (
                    <circle
                      key={`hit-${p.id}`}
                      cx={p.center.x}
                      cy={p.center.y}
                      r={p.radius}
                      fill="none"
                      stroke={isSelected ? '#0F172A' : 'transparent'}
                      strokeWidth={Math.max(4, 8 / zoom)}
                      strokeOpacity={isSelected ? 0.55 : 0}
                      className="cursor-pointer"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectPrimitive(p.id);
                      }}
                    />
                  );
                }
                const d = p.points
                  .map((pt, i) => `${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(2)} ${pt.y.toFixed(2)}`)
                  .join(' ');
                return (
                  <path
                    key={`hit-${p.id}`}
                    d={p.closed ? `${d} Z` : d}
                    fill="none"
                    stroke={isSelected ? '#0F172A' : 'transparent'}
                    strokeWidth={Math.max(4, 8 / zoom)}
                    strokeOpacity={isSelected ? 0.45 : 0}
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectPrimitive(p.id);
                    }}
                  />
                );
              })}

            {/* Technical Dimension Callouts */}
            {config.showLayers.dimensions &&
              geometry.dimensions.map((dim) => (
                <g key={dim.id} pointerEvents="none">
                  <line
                    x1={dim.x1}
                    y1={dim.y1}
                    x2={dim.x2}
                    y2={dim.y2}
                    stroke="#0284C7"
                    strokeWidth={1.2 / zoom}
                    markerStart="url(#dim-arrow-start)"
                    markerEnd="url(#dim-arrow-end)"
                  />
                  <text
                    x={dim.textX}
                    y={dim.textY}
                    fill="#0284C7"
                    fontSize={12 / zoom}
                    fontFamily="var(--font-mono)"
                    fontWeight={600}
                    textAnchor={dim.vertical ? 'start' : 'middle'}
                    dominantBaseline="middle"
                  >
                    {dim.label}
                  </text>
                </g>
              ))}
          </g>
        </svg>
      </div>

      {/* Bottom Floating CAD Toolbar */}
      <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1 bg-white border border-slate-200 rounded-xl px-2 py-1.5 shadow-sm">
        <button
          type="button"
          onClick={() => setTool('select')}
          title="Pilih & inspeksi panel atau garis"
          aria-label="Pilih dan inspeksi panel atau garis"
          className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            tool === 'select'
              ? 'bg-blue-50 text-blue-600'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <MousePointer className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => setTool('pan')}
          title="Geser kanvas (Pan)"
          aria-label="Geser kanvas"
          className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            tool === 'pan'
              ? 'bg-blue-50 text-blue-600'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Hand className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="w-px h-4 bg-slate-200 mx-1" aria-hidden="true" />

        <button
          type="button"
          onClick={() => stepZoom(1.18)}
          title="Perbesar"
          aria-label="Perbesar"
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <ZoomIn className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => stepZoom(0.84)}
          title="Perkecil"
          aria-label="Perkecil"
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <ZoomOut className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={fitToContainer}
          title="Sesuaikan ke layar"
          aria-label="Sesuaikan ke layar"
          className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 hover:text-slate-900 cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="w-px h-4 bg-slate-200 mx-1" aria-hidden="true" />

        <button
          type="button"
          onClick={() => onToggleLayer('dimensions')}
          title="Tampilkan dimensi"
          aria-label="Tampilkan dimensi"
          className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            config.showLayers.dimensions
              ? 'bg-blue-50 text-blue-600'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Ruler className="w-4 h-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onToggleLayer('grid')}
          title="Tampilkan grid kanvas"
          aria-label="Tampilkan grid kanvas"
          className={`w-8 h-8 flex items-center justify-center rounded-lg transition-colors cursor-pointer ${
            config.showLayers.grid
              ? 'bg-blue-50 text-blue-600'
              : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
          }`}
        >
          <Grid3X3 className="w-4 h-4" aria-hidden="true" />
        </button>

        <span className="pl-1.5 pr-2 text-xs font-[family-name:var(--font-mono)] tabular-nums text-slate-500">
          {zoomPercent}%
        </span>
      </div>
    </div>
  );
}
