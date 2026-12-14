import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import { BoardCanvas } from './components/BoardCanvas';
import { ButterflyView } from './components/ButterflyView';
import { InspectorRight } from './components/InspectorRight';
import { LibraryModal, SettingsModal } from './components/LibraryModal';
import { SchematicViewer } from './components/SchematicViewer';
import { SidebarLeft } from './components/SidebarLeft';
import { Toolbar } from './components/Toolbar';
import { createDemoBoard } from './demo/demoBoard';
import { parseBoardFile } from './parsers';
import {
  addRepairLog,
  AppSettings,
  exportProjectBundle,
  loadDiagnostics,
  loadLibraryCache,
  loadSettings,
  saveDiagnostics,
  saveLibraryCache,
  saveSettings,
  upsertCoupling,
  upsertMeasurement,
} from './store/diagnosticsStore';
import {
  BoardDiagnosticsRecord,
  BoardTheme,
  DiagnosticStatus,
  LayerVisibility,
  LibraryEntry,
  PCBBoard,
  PCBPart,
  PCBPin,
  PinMeasurement,
  SchematicCouplingRule,
} from './types/board';

const INITIAL_LAYERS: LayerVisibility = {
  outline: true,
  topParts: true,
  bottomParts: true,
  pins: true,
  partLabels: true,
  pinNumbers: true,
  copperTraces: true,
  myceliumNetWeb: true,
  diodeOverlays: true,
  zoomRing: true,
  crosshair: true,
};

export const App: React.FC = () => {
  const demo = useMemo(() => createDemoBoard(), []);
  const [board, setBoard] = useState<PCBBoard>(demo.board);
  const [diagnostics, setDiagnostics] = useState<BoardDiagnosticsRecord>(demo.diagnostics);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(demo.pdfBytes);
  const [pdfName, setPdfName] = useState<string>(demo.pdfName);

  const [theme, setTheme] = useState<BoardTheme>('flexbv');
  const [flipped, setFlipped] = useState(false);
  const [butterflyMode, setButterflyMode] = useState(false);
  const [schematicOpen, setSchematicOpen] = useState(true);
  const [leftOpen, setLeftOpen] = useState(true);
  const [rightOpen, setRightOpen] = useState(false); // Compact default like FlexBV6; auto-opens or toggleable
  const [schematicAutoSync, setSchematicAutoSync] = useState(true);
  const [layers, setLayers] = useState<LayerVisibility>(INITIAL_LAYERS);

  const [selectedPartName, setSelectedPartName] = useState<string | null>('U7000');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [selectedNetName, setSelectedNetName] = useState<string | null>('PPBUS_G3H');
  const [focusRequest, setFocusRequest] = useState<{
    x: number;
    y: number;
    zoomScale?: number;
    nonce: number;
  } | null>(null);

  const [settings, setSettings] = useState<AppSettings>({
    airGappedMode: true,
    fzKey: '',
    libraryRootDir: '',
    showDiodeOnBoard: true,
    myceliumTracing: true,
    zoomRingEnabled: true,
    ghostCrosshair: true,
  });
  const [libraryEntries, setLibraryEntries] = useState<LibraryEntry[]>([]);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const boardInputRef = useRef<HTMLInputElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    loadSettings().then(setSettings);
    loadLibraryCache().then(setLibraryEntries);
  }, []);

  const selectedPart = useMemo(
    () => (selectedPartName ? board.parts.find((p) => p.name === selectedPartName) ?? null : null),
    [board.parts, selectedPartName],
  );

  const selectedPin = useMemo(
    () => (selectedPinId ? board.pins.find((p) => p.id === selectedPinId) ?? null : null),
    [board.pins, selectedPinId],
  );

  const triggerFocus = useCallback((x: number, y: number, zoomScale?: number) => {
    setFocusRequest({ x, y, zoomScale, nonce: Date.now() + Math.random() });
  }, []);

  const loadBoardBytes = useCallback(
    async (fileName: string, bytes: Uint8Array) => {
      try {
        setErrorBanner(null);
        const res = parseBoardFile(fileName, bytes, { fzKey: settings.fzKey });
        setBoard(res.board);
        setSelectedPartName(null);
        setSelectedPinId(null);
        setSelectedNetName(null);
        setFlipped(false);

        if (res.bundle?.diagnostics) {
          setDiagnostics(res.bundle.diagnostics);
          await saveDiagnostics(res.bundle.diagnostics);
        } else {
          const saved = await loadDiagnostics(res.board);
          setDiagnostics(saved);
        }

        if (res.board.warnings.length > 0) {
          setErrorBanner(res.board.warnings.join(' '));
        }
      } catch (err) {
        setErrorBanner(err instanceof Error ? err.message : 'Failed to parse boardview file.');
      }
    },
    [settings.fzKey],
  );

  const handleOpenBoard = async () => {
    if (window.fixflowAPI) {
      const res = await window.fixflowAPI.openBoardFile();
      if (res) {
        await loadBoardBytes(res.name, new Uint8Array(res.data));
      }
      return;
    }
    boardInputRef.current?.click();
  };

  const handleOpenPdf = async () => {
    if (window.fixflowAPI) {
      const res = await window.fixflowAPI.openPdfFile();
      if (res) {
        setPdfBytes(new Uint8Array(res.data));
        setPdfName(res.name);
        setSchematicOpen(true);
      }
      return;
    }
    pdfInputRef.current?.click();
  };

  const handleLoadDemo = () => {
    const fresh = createDemoBoard();
    setBoard(fresh.board);
    setDiagnostics(fresh.diagnostics);
    setPdfBytes(fresh.pdfBytes);
    setPdfName(fresh.pdfName);
    setSelectedPartName('U7000');
    setSelectedPinId(null);
    setSelectedNetName('PPBUS_G3H');
    setErrorBanner(null);
    triggerFocus(
      (fresh.board.bounds.minX + fresh.board.bounds.maxX) / 2,
      (fresh.board.bounds.minY + fresh.board.bounds.maxY) / 2,
    );
  };

  const handleExportBundle = async () => {
    const content = exportProjectBundle(board, diagnostics);
    const suggested = `${board.name.replace(/[^a-zA-Z0-9_-]/g, '_')}.ffbv`;
    if (window.fixflowAPI) {
      await window.fixflowAPI.saveProjectBundle(suggested, content);
      return;
    }
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = suggested;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSelectPin = useCallback(
    (pin: PCBPin) => {
      setSelectedPinId(pin.id);
      setSelectedPartName(pin.partName);
      setSelectedNetName(pin.net);
      if (!butterflyMode) {
        if (pin.side === 'BOTTOM' && !flipped) setFlipped(true);
        else if (pin.side === 'TOP' && flipped) setFlipped(false);
      }
    },
    [butterflyMode, flipped],
  );

  const handleSelectPart = useCallback(
    (part: PCBPart) => {
      setSelectedPartName(part.name);
      setSelectedPinId(null);
      const firstNet =
        part.pins.find((p) => p.net !== 'NC' && p.net !== 'GND')?.net ?? part.pins[0]?.net ?? null;
      setSelectedNetName(firstNet);
      if (!butterflyMode) {
        if (part.side === 'BOTTOM' && !flipped) setFlipped(true);
        else if (part.side === 'TOP' && flipped) setFlipped(false);
      }
      triggerFocus(part.x, part.y, 4.5);
    },
    [butterflyMode, flipped, triggerFocus],
  );

  const handleSelectNet = useCallback(
    (netName: string) => {
      setSelectedNetName(netName);
      setSelectedPinId(null);
      setSelectedPartName(null);
      const net = board.nets.get(netName);
      if (net && net.pins.length > 0) {
        const first = net.pins[0];
        triggerFocus(first.x, first.y, 3.2);
      }
    },
    [board.nets, triggerFocus],
  );

  const handleQuickSearch = useCallback(
    (q: string) => {
      const upper = q.trim().toUpperCase();
      if (!upper) return;
      const exactPart = board.parts.find((p) => p.name.toUpperCase() === upper);
      if (exactPart) {
        handleSelectPart(exactPart);
        return;
      }
      const exactNet = Array.from(board.nets.keys()).find((n) => n.toUpperCase() === upper);
      if (exactNet) {
        handleSelectNet(exactNet);
        return;
      }
      const partialPart = board.parts.find((p) => p.name.toUpperCase().includes(upper));
      if (partialPart) {
        handleSelectPart(partialPart);
        return;
      }
      const partialNet = Array.from(board.nets.keys()).find((n) => n.toUpperCase().includes(upper));
      if (partialNet) {
        handleSelectNet(partialNet);
      }
    },
    [board.nets, board.parts, handleSelectNet, handleSelectPart],
  );

  const handleJumpToBoardPart = useCallback(
    (partName: string) => {
      const part = board.parts.find((p) => p.name.toUpperCase() === partName.toUpperCase());
      if (part) {
        handleSelectPart(part);
      }
    },
    [board.parts, handleSelectPart],
  );

  const handleJumpToBoardNet = useCallback(
    (netName: string) => {
      if (board.nets.has(netName)) {
        handleSelectNet(netName);
      }
    },
    [board.nets, handleSelectNet],
  );

  const handleSaveMeasurement = async (m: PinMeasurement) => {
    const next = upsertMeasurement(diagnostics, m);
    setDiagnostics(next);
    await saveDiagnostics(next);
  };

  const handleAddRepairLog = async (entry: {
    target: string;
    summary: string;
    status: DiagnosticStatus;
  }) => {
    const next = addRepairLog(diagnostics, { ...entry, author: 'Bench Tech' });
    setDiagnostics(next);
    await saveDiagnostics(next);
  };

  const handlePinCoupling = async (rule: Omit<SchematicCouplingRule, 'id'>) => {
    const next = upsertCoupling(diagnostics, rule);
    setDiagnostics(next);
    await saveDiagnostics(next);
  };

  const handleScanLibrary = async () => {
    if (window.fixflowAPI) {
      const res = await window.fixflowAPI.selectAndScanLibrary();
      if (!res) return;
      const entries: LibraryEntry[] = res.files.map((f) => ({
        id: f.path,
        name: f.name,
        path: f.path,
        ext: f.ext,
        size: f.size,
        modifiedAt: f.modifiedAt,
      }));
      setLibraryEntries(entries);
      await saveLibraryCache(entries);
      const nextSettings = { ...settings, libraryRootDir: res.rootDir };
      setSettings(nextSettings);
      await saveSettings(nextSettings);
    } else {
      setErrorBanner(
        'Folder scanning requires the macOS/Windows Desktop (Electron) runtime. Use Board to open files in browser mode.',
      );
    }
  };

  const handleRescanLibrary = async () => {
    if (!window.fixflowAPI || !settings.libraryRootDir) return;
    const res = await window.fixflowAPI.rescanLibrary(settings.libraryRootDir);
    const entries: LibraryEntry[] = res.files.map((f) => ({
      id: f.path,
      name: f.name,
      path: f.path,
      ext: f.ext,
      size: f.size,
      modifiedAt: f.modifiedAt,
    }));
    setLibraryEntries(entries);
    await saveLibraryCache(entries);
  };

  const handleOpenLibraryEntry = async (entry: LibraryEntry) => {
    if (!window.fixflowAPI) return;
    const res = await window.fixflowAPI.readFile(entry.path);
    const bytes = new Uint8Array(res.data);
    if (entry.ext.toLowerCase() === 'pdf') {
      setPdfBytes(bytes);
      setPdfName(res.name);
      setSchematicOpen(true);
    } else {
      await loadBoardBytes(res.name, bytes);
    }
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'f' || e.key === 'F') setFlipped((v) => !v);
      else if (e.key === 'b' || e.key === 'B') setButterflyMode((v) => !v);
      else if (e.key === 's' || e.key === 'S') setSchematicOpen((v) => !v);
      else if (e.key === 'r' || e.key === 'R') {
        triggerFocus(
          (board.bounds.minX + board.bounds.maxX) / 2,
          (board.bounds.minY + board.bounds.maxY) / 2,
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [board.bounds, triggerFocus]);

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const buf = new Uint8Array(await file.arrayBuffer());
    if (file.name.toLowerCase().endsWith('.pdf')) {
      setPdfBytes(buf);
      setPdfName(file.name);
      setSchematicOpen(true);
    } else {
      await loadBoardBytes(file.name, buf);
    }
  };

  return (
    <div
      className="h-screen w-screen flex flex-col bg-slate-950 text-slate-100 overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={handleDrop}
    >
      <input
        ref={boardInputRef}
        type="file"
        accept=".brd,.brd2,.bdv,.bv,.bvr,.fz,.cad,.gcd,.asc,.fat,.tgz,.tar.gz,.zip,.odb,.ffbv"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const buf = new Uint8Array(await file.arrayBuffer());
          await loadBoardBytes(file.name, buf);
          e.target.value = '';
        }}
      />
      <input
        ref={pdfInputRef}
        type="file"
        accept=".pdf"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          if (!file) return;
          const buf = new Uint8Array(await file.arrayBuffer());
          setPdfBytes(buf);
          setPdfName(file.name);
          setSchematicOpen(true);
          e.target.value = '';
        }}
      />

      <Toolbar
        boardName={board.name}
        boardFormat={board.format}
        theme={theme}
        flipped={flipped}
        butterflyMode={butterflyMode}
        schematicOpen={schematicOpen}
        leftOpen={leftOpen}
        rightOpen={rightOpen}
        airGappedMode={settings.airGappedMode}
        layers={layers}
        onQuickSearch={handleQuickSearch}
        onOpenBoard={handleOpenBoard}
        onOpenPdf={handleOpenPdf}
        onLoadDemo={handleLoadDemo}
        onExportBundle={handleExportBundle}
        onFlipBoard={() => setFlipped((f) => !f)}
        onResetZoom={() =>
          triggerFocus(
            (board.bounds.minX + board.bounds.maxX) / 2,
            (board.bounds.minY + board.bounds.maxY) / 2,
          )
        }
        onToggleButterfly={() => setButterflyMode((b) => !b)}
        onToggleSchematic={() => setSchematicOpen((s) => !s)}
        onToggleLeft={() => setLeftOpen((o) => !o)}
        onToggleRight={() => setRightOpen((o) => !o)}
        onToggleTheme={() => setTheme((t) => (t === 'flexbv' ? 'midnight' : 'flexbv'))}
        onToggleLayer={(key) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))}
        onOpenLibrary={() => setLibraryOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
      />

      {errorBanner && (
        <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/40 text-amber-200 text-xs flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 text-amber-400" />
            <span>{errorBanner}</span>
          </div>
          <button type="button" onClick={() => setErrorBanner(null)}>
            <X className="w-3.5 h-3.5 text-amber-300" />
          </button>
        </div>
      )}

      <div className="flex-1 flex min-h-0">
        {leftOpen && (
          <SidebarLeft
            board={board}
            selectedPartName={selectedPartName}
            selectedPinId={selectedPinId}
            selectedNetName={selectedNetName}
            libraryEntries={libraryEntries}
            onSelectPart={handleSelectPart}
            onSelectPin={(pin) => {
              handleSelectPin(pin);
              triggerFocus(pin.x, pin.y, 5);
            }}
            onSelectNet={handleSelectNet}
            onOpenLibraryEntry={handleOpenLibraryEntry}
            onOpenLibraryManager={() => setLibraryOpen(true)}
          />
        )}

        <main className="flex-1 flex min-w-0 min-h-0">
          <div className={`${schematicOpen ? 'w-1/2' : 'w-full'} h-full min-w-0`}>
            {butterflyMode ? (
              <ButterflyView
                board={board}
                theme={theme}
                layers={layers}
                selectedPartName={selectedPartName}
                selectedPinId={selectedPinId}
                selectedNetName={selectedNetName}
                diagnostics={diagnostics}
                focusRequest={focusRequest}
                onSelectPin={handleSelectPin}
                onSelectPart={handleSelectPart}
                onClearSelection={() => {
                  setSelectedPinId(null);
                  setSelectedPartName(null);
                  setSelectedNetName(null);
                }}
              />
            ) : (
              <BoardCanvas
                board={board}
                theme={theme}
                sideFilter={flipped ? 'BOTTOM' : 'TOP'}
                flipped={flipped}
                layers={layers}
                selectedPartName={selectedPartName}
                selectedPinId={selectedPinId}
                selectedNetName={selectedNetName}
                diagnostics={diagnostics}
                focusRequest={focusRequest}
                onSelectPin={handleSelectPin}
                onSelectPart={handleSelectPart}
                onClearSelection={() => {
                  setSelectedPinId(null);
                  setSelectedPartName(null);
                  setSelectedNetName(null);
                }}
                label={flipped ? 'BOTTOM (FLIPPED)' : 'TOP'}
                showMinimap={true}
              />
            )}
          </div>

          {schematicOpen && (
            <div className="w-1/2 h-full min-w-0">
              <SchematicViewer
                board={board}
                pdfBytes={pdfBytes}
                pdfName={pdfName}
                selectedPartName={selectedPartName}
                selectedNetName={selectedNetName}
                diagnostics={diagnostics}
                autoSync={schematicAutoSync}
                onToggleAutoSync={() => setSchematicAutoSync((v) => !v)}
                onOpenPdf={handleOpenPdf}
                onJumpToBoardPart={handleJumpToBoardPart}
                onJumpToBoardNet={handleJumpToBoardNet}
                onPinCoupling={handlePinCoupling}
              />
            </div>
          )}
        </main>

        {rightOpen && (
          <InspectorRight
            board={board}
            selectedPart={selectedPart}
            selectedPin={selectedPin}
            selectedNetName={selectedNetName}
            diagnostics={diagnostics}
            onSelectPin={(pin) => {
              handleSelectPin(pin);
              triggerFocus(pin.x, pin.y, 5);
            }}
            onSelectNet={handleSelectNet}
            onSaveMeasurement={handleSaveMeasurement}
            onAddRepairLog={handleAddRepairLog}
          />
        )}
      </div>

      <LibraryModal
        open={libraryOpen}
        entries={libraryEntries}
        rootDir={settings.libraryRootDir}
        onClose={() => setLibraryOpen(false)}
        onScanFolder={handleScanLibrary}
        onRescan={handleRescanLibrary}
        onOpenEntry={handleOpenLibraryEntry}
      />

      <SettingsModal
        open={settingsOpen}
        settings={settings}
        onClose={() => setSettingsOpen(false)}
        onSave={async (next) => {
          setSettings(next);
          await saveSettings(next);
        }}
      />
    </div>
  );
};

export default App;
