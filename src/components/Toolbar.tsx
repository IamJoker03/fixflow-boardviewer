import React, { useState } from 'react';
import {
  Columns2,
  Download,
  FileCode2,
  FileText,
  FlipHorizontal2,
  FolderOpen,
  Layers,
  Maximize2,
  Palette,
  PanelLeft,
  PanelRight,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  SplitSquareHorizontal,
} from 'lucide-react';
import { BoardTheme, LayerVisibility } from '../types/board';

interface ToolbarProps {
  boardName: string;
  boardFormat: string;
  theme: BoardTheme;
  flipped: boolean;
  butterflyMode: boolean;
  schematicOpen: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  airGappedMode: boolean;
  layers: LayerVisibility;
  onQuickSearch: (query: string) => void;
  onOpenBoard: () => void;
  onOpenPdf: () => void;
  onLoadDemo: () => void;
  onExportBundle: () => void;
  onFlipBoard: () => void;
  onResetZoom: () => void;
  onToggleButterfly: () => void;
  onToggleSchematic: () => void;
  onToggleLeft: () => void;
  onToggleRight: () => void;
  onToggleTheme: () => void;
  onToggleLayer: (key: keyof LayerVisibility) => void;
  onOpenLibrary: () => void;
  onOpenSettings: () => void;
}

const LAYER_LABELS: Array<{ key: keyof LayerVisibility; label: string }> = [
  { key: 'outline', label: 'Board Outline' },
  { key: 'topParts', label: 'Top Components' },
  { key: 'bottomParts', label: 'Bottom Components' },
  { key: 'pins', label: 'Pins & Pads' },
  { key: 'partLabels', label: 'RefDes Silkscreen' },
  { key: 'pinNumbers', label: 'Pin Numbers' },
  { key: 'copperTraces', label: 'Copper Traces' },
  { key: 'myceliumNetWeb', label: 'Mycelium Net Web' },
  { key: 'diodeOverlays', label: 'Diode Value Overlays' },
  { key: 'zoomRing', label: 'Zoom Ring Highlight' },
  { key: 'crosshair', label: 'Ghostmark Crosshair' },
];

export const Toolbar: React.FC<ToolbarProps> = ({
  boardName,
  boardFormat,
  theme,
  flipped,
  butterflyMode,
  schematicOpen,
  leftOpen,
  rightOpen,
  airGappedMode,
  layers,
  onQuickSearch,
  onOpenBoard,
  onOpenPdf,
  onLoadDemo,
  onExportBundle,
  onFlipBoard,
  onResetZoom,
  onToggleButterfly,
  onToggleSchematic,
  onToggleLeft,
  onToggleRight,
  onToggleTheme,
  onToggleLayer,
  onOpenLibrary,
  onOpenSettings,
}) => {
  const [layersOpen, setLayersOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

  const submitQuickSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (quickQuery.trim()) {
      onQuickSearch(quickQuery.trim());
    }
  };

  return (
    <header className="h-10 px-2 bg-slate-900 border-b border-slate-800 flex items-center justify-between gap-2 select-none text-xs">
      {/* Left: File & Panel Controls */}
      <div className="flex items-center gap-1 min-w-0">
        <button
          type="button"
          onClick={onToggleLeft}
          title="Toggle Search Sidebar"
          className={`p-1.5 rounded border transition ${
            leftOpen
              ? 'bg-slate-800 text-cyan-300 border-slate-700'
              : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
          }`}
        >
          <PanelLeft className="w-3.5 h-3.5" />
        </button>

        <div className="flex items-center gap-1.5 px-1.5 mr-1 border-r border-slate-800">
          <span className="font-bold text-amber-400 tracking-tight">FixFlow</span>
          <span className="hidden xl:inline text-[11px] font-mono text-slate-400 truncate max-w-[160px]">
            {boardName} [{boardFormat}]
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenBoard}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-100 text-[11px] font-medium flex items-center gap-1 border border-slate-700"
          title="Open Boardview (.brd, .bdv, .bv, .bvr, .fz, .cad, .asc, .tgz, .ffbv)"
        >
          <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
          <span>Board</span>
        </button>

        <button
          type="button"
          onClick={onOpenPdf}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 border border-slate-700"
          title="Open Schematic PDF"
        >
          <FileText className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden sm:inline">PDF</span>
        </button>

        <button
          type="button"
          onClick={onLoadDemo}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 border border-slate-700"
          title="Load Demo Board & Schematic"
        >
          <Sparkles className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden md:inline">Demo</span>
        </button>

        <button
          type="button"
          onClick={onOpenLibrary}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-[11px] flex items-center gap-1 border border-slate-700"
          title="Library Cache"
        >
          <FileCode2 className="w-3.5 h-3.5 text-cyan-400" />
          <span className="hidden lg:inline">Library</span>
        </button>
      </div>

      {/* Center: FlexBV-style Inline Quick Search */}
      <form onSubmit={submitQuickSearch} className="flex-1 max-w-xs hidden md:block">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={quickQuery}
            onChange={(e) => setQuickQuery(e.target.value)}
            placeholder="Jump to part / net (e.g. U7000, PPBUS_G3H)..."
            className="w-full pl-7 pr-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] font-mono text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
          />
        </div>
      </form>

      {/* Right: Board Tools & Panel Toggles */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={onFlipBoard}
          disabled={butterflyMode}
          title="Flip Side (F)"
          className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 border transition ${
            butterflyMode
              ? 'opacity-40 cursor-not-allowed bg-slate-800 text-slate-500 border-slate-800'
              : flipped
              ? 'bg-purple-500/20 text-purple-200 border-purple-500/50'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
          }`}
        >
          <FlipHorizontal2 className="w-3.5 h-3.5" />
          <span>{flipped ? 'Bot' : 'Top'}</span>
        </button>

        <button
          type="button"
          onClick={onToggleButterfly}
          title="Butterfly View (B)"
          className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 border transition ${
            butterflyMode
              ? 'bg-amber-500/20 text-amber-200 border-amber-500/50'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
          }`}
        >
          <Columns2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Butterfly</span>
        </button>

        <button
          type="button"
          onClick={onToggleSchematic}
          title="Split Schematic PDF (S)"
          className={`px-2 py-1 rounded text-[11px] font-medium flex items-center gap-1 border transition ${
            schematicOpen
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-500/50'
              : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700'
          }`}
        >
          <SplitSquareHorizontal className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Schematic</span>
        </button>

        <button
          type="button"
          onClick={onResetZoom}
          title="Fit Board (R)"
          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700"
        >
          <Maximize2 className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={`Switch Canvas Theme (Current: ${theme === 'flexbv' ? 'FlexBV Classic' : 'Midnight'})`}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 border border-slate-700"
        >
          <Palette className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden lg:inline">{theme === 'flexbv' ? 'Classic' : 'Dark'}</span>
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => setLayersOpen((o) => !o)}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] flex items-center gap-1 border border-slate-700"
            title="Layer Visibility"
          >
            <Layers className="w-3.5 h-3.5 text-cyan-400" />
          </button>

          {layersOpen && (
            <>
              <div className="fixed inset-0 z-30" onClick={() => setLayersOpen(false)} />
              <div className="absolute right-0 mt-1.5 w-56 rounded-lg bg-slate-900 border border-slate-700 shadow-2xl p-2 z-40 space-y-1">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 px-2 py-1">
                  Visual & Trace Layers
                </div>
                {LAYER_LABELS.map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center justify-between px-2 py-1 rounded hover:bg-slate-800 cursor-pointer text-xs text-slate-200"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={layers[item.key]}
                      onChange={() => onToggleLayer(item.key)}
                      className="accent-amber-500"
                    />
                  </label>
                ))}
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onExportBundle}
          title="Export .ffbv Bundle"
          className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700"
        >
          <Download className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          title={airGappedMode ? 'Air-Gapped Mode Active · Settings' : 'Settings'}
          className={`p-1.5 rounded border transition ${
            airGappedMode
              ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
              : 'bg-slate-800 text-slate-300 border-slate-700'
          }`}
        >
          {airGappedMode ? <ShieldCheck className="w-3.5 h-3.5" /> : <Settings className="w-3.5 h-3.5" />}
        </button>

        <button
          type="button"
          onClick={onToggleRight}
          title="Toggle Bench Inspector"
          className={`p-1.5 rounded border transition ${
            rightOpen
              ? 'bg-slate-800 text-cyan-300 border-slate-700'
              : 'bg-slate-950 text-slate-400 border-slate-800 hover:text-slate-200'
          }`}
        >
          <PanelRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
