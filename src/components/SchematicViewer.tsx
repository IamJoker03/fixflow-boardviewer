import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import type { PDFDocumentProxy } from 'pdfjs-dist';
import {
  ChevronLeft,
  ChevronRight,
  FileText,
  Link2,
  Pin,
  Search,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { BoardDiagnosticsRecord, PCBBoard, SchematicCouplingRule } from '../types/board';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

interface ExtractedTextBox {
  str: string;
  x: number; // PDF viewport X at scale 1
  y: number; // PDF viewport Y at scale 1
  w: number;
  h: number;
}

interface SchematicViewerProps {
  board: PCBBoard;
  pdfBytes: Uint8Array | null;
  pdfName: string;
  selectedPartName: string | null;
  selectedNetName: string | null;
  diagnostics: BoardDiagnosticsRecord;
  autoSync: boolean;
  onToggleAutoSync: () => void;
  onOpenPdf: () => void;
  onJumpToBoardPart: (partName: string) => void;
  onJumpToBoardNet: (netName: string) => void;
  onPinCoupling: (rule: Omit<SchematicCouplingRule, 'id'>) => void;
}

export const SchematicViewer: React.FC<SchematicViewerProps> = ({
  board,
  pdfBytes,
  pdfName,
  selectedPartName,
  selectedNetName,
  diagnostics,
  autoSync,
  onToggleAutoSync,
  onOpenPdf,
  onJumpToBoardPart,
  onJumpToBoardNet,
  onPinCoupling,
}) => {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [pageNum, setPageNum] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [searchTerm, setSearchTerm] = useState('');
  const [pageTexts, setPageTexts] = useState<Map<number, ExtractedTextBox[]>>(new Map());
  const [pageBaseSize, setPageBaseSize] = useState<{ w: number; h: number }>({ w: 842, h: 595 });
  const [pinMode, setPinMode] = useState(false);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);

  // Load PDF document & extract searchable text boxes
  useEffect(() => {
    if (!pdfBytes || pdfBytes.length === 0) {
      setPdfDoc(null);
      setNumPages(0);
      setPageTexts(new Map());
      return;
    }

    let cancelled = false;
    setLoadingPdf(true);
    setPdfError(null);

    const copy = new Uint8Array(pdfBytes);
    const task = pdfjsLib.getDocument({ data: copy });
    task.promise
      .then(async (doc) => {
        if (cancelled) return;
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setPageNum(1);

        const textMap = new Map<number, ExtractedTextBox[]>();
        for (let p = 1; p <= doc.numPages; p++) {
          if (cancelled) return;
          const page = await doc.getPage(p);
          const vp = page.getViewport({ scale: 1 });
          const content = await page.getTextContent();
          const boxes: ExtractedTextBox[] = [];
          for (const item of content.items) {
            if (!('str' in item) || !item.str.trim()) continue;
            // Transform PDF text matrix into viewport coords
            const tx = pdfjsLib.Util.transform(vp.transform, item.transform);
            const fontHeight = Math.hypot(tx[2], tx[3]) || item.height || 10;
            const x = tx[4];
            const y = tx[5] - fontHeight;
            const w = Math.max(item.width * 1, fontHeight * item.str.length * 0.5);
            boxes.push({
              str: item.str.trim(),
              x,
              y,
              w,
              h: fontHeight * 1.25,
            });
          }
          textMap.set(p, boxes);
        }
        if (!cancelled) {
          setPageTexts(textMap);
          setLoadingPdf(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setPdfError(err instanceof Error ? err.message : 'Failed to load PDF schematic');
          setLoadingPdf(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [pdfBytes]);

  // Render active page
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    let cancelled = false;

    const render = async () => {
      try {
        if (renderTaskRef.current) {
          renderTaskRef.current.cancel();
        }
        const page = await pdfDoc.getPage(pageNum);
        if (cancelled) return;
        const baseVp = page.getViewport({ scale: 1 });
        setPageBaseSize({ w: baseVp.width, h: baseVp.height });

        const dpr = window.devicePixelRatio || 1;
        const vp = page.getViewport({ scale: scale * dpr });
        const canvas = canvasRef.current;
        if (!canvas) return;
        canvas.width = Math.floor(vp.width);
        canvas.height = Math.floor(vp.height);
        canvas.style.width = `${Math.floor(baseVp.width * scale)}px`;
        canvas.style.height = `${Math.floor(baseVp.height * scale)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const rt = page.render({ canvasContext: ctx, viewport: vp });
        renderTaskRef.current = rt;
        await rt.promise;
      } catch {
        // Ignore cancellation
      }
    };
    render();

    return () => {
      cancelled = true;
    };
  }, [pdfDoc, pageNum, scale]);

  // Find a search term across all PDF pages
  const findPageWithTerm = useCallback(
    (term: string): number | null => {
      const q = term.trim().toUpperCase();
      if (!q) return null;
      for (const [p, boxes] of pageTexts.entries()) {
        if (boxes.some((b) => b.str.toUpperCase().includes(q))) {
          return p;
        }
      }
      return null;
    },
    [pageTexts],
  );

  // Auto-sync Board -> Schematic when user clicks a part or net
  useEffect(() => {
    if (!autoSync || !pdfDoc) return;
    const targetName = selectedPartName || selectedNetName;
    if (!targetName) return;

    // 1. Check pinned coupling rule first
    const pinned = diagnostics.couplings.find(
      (c) =>
        (selectedPartName && c.targetType === 'part' && c.targetName === selectedPartName) ||
        (selectedNetName && c.targetType === 'net' && c.targetName === selectedNetName),
    );
    if (pinned) {
      setPageNum(Math.min(Math.max(pinned.page, 1), numPages || 1));
      setSearchTerm(pinned.searchTerm || targetName);
      return;
    }

    // 2. Otherwise search extracted PDF text
    if (selectedPartName) {
      const p = findPageWithTerm(selectedPartName);
      if (p) {
        setPageNum(p);
        setSearchTerm(selectedPartName);
        return;
      }
    }
    if (selectedNetName && selectedNetName !== 'NC') {
      const p = findPageWithTerm(selectedNetName);
      if (p) {
        setPageNum(p);
        setSearchTerm(selectedNetName);
      }
    }
  }, [
    autoSync,
    diagnostics.couplings,
    findPageWithTerm,
    numPages,
    pdfDoc,
    selectedNetName,
    selectedPartName,
  ]);

  // Active highlights on current page
  const activeMatches = useMemo(() => {
    const boxes = pageTexts.get(pageNum) ?? [];
    const q = searchTerm.trim().toUpperCase();
    if (!q) return [];
    return boxes.filter((b) => b.str.toUpperCase().includes(q));
  }, [pageTexts, pageNum, searchTerm]);

  // Tokens on current page that match real parts or nets on the loaded board
  const coupledSymbolsOnPage = useMemo(() => {
    const boxes = pageTexts.get(pageNum) ?? [];
    const partSet = new Set(board.parts.map((p) => p.name.toUpperCase()));
    const matchedParts = new Set<string>();
    const matchedNets = new Set<string>();

    for (const box of boxes) {
      const tokens = box.str.split(/[\s,;()[\]]+/).filter(Boolean);
      for (const tok of tokens) {
        const up = tok.toUpperCase();
        if (partSet.has(up)) {
          const real = board.parts.find((p) => p.name.toUpperCase() === up);
          if (real) matchedParts.add(real.name);
        } else if (board.nets.has(tok) && tok !== 'NC') {
          matchedNets.add(tok);
        } else if (board.nets.has(up) && up !== 'NC') {
          matchedNets.add(up);
        }
      }
    }

    return {
      parts: Array.from(matchedParts).slice(0, 24),
      nets: Array.from(matchedNets).slice(0, 24),
    };
  }, [board.nets, board.parts, pageNum, pageTexts]);

  const handleOverlayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const vx = (e.clientX - rect.left) / scale;
    const vy = (e.clientY - rect.top) / scale;

    if (pinMode && (selectedPartName || selectedNetName)) {
      const normX = Math.max(0, Math.min(1, vx / pageBaseSize.w));
      const normY = Math.max(0, Math.min(1, vy / pageBaseSize.h));
      const targetType = selectedPartName ? 'part' : 'net';
      const targetName = (selectedPartName ?? selectedNetName)!;
      onPinCoupling({
        targetType,
        targetName,
        page: pageNum,
        searchTerm: targetName,
        rect: { x: Math.max(0, normX - 0.06), y: Math.max(0, normY - 0.04), w: 0.12, h: 0.08 },
      });
      setPinMode(false);
      return;
    }

    // Check if user clicked a text box on schematic -> jump to board!
    const boxes = pageTexts.get(pageNum) ?? [];
    const hit = boxes.find(
      (b) => vx >= b.x - 4 && vx <= b.x + b.w + 4 && vy >= b.y - 4 && vy <= b.y + b.h + 4,
    );
    if (!hit) return;

    const tokens = hit.str.split(/[\s,;()[\]]+/).filter(Boolean);
    for (const tok of tokens) {
      const part = board.parts.find((p) => p.name.toUpperCase() === tok.toUpperCase());
      if (part) {
        setSearchTerm(part.name);
        onJumpToBoardPart(part.name);
        return;
      }
      if (board.nets.has(tok) || board.nets.has(tok.toUpperCase())) {
        const netKey = board.nets.has(tok) ? tok : tok.toUpperCase();
        setSearchTerm(netKey);
        onJumpToBoardNet(netKey);
        return;
      }
    }
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchTerm.trim();
    if (!q) return;
    const foundPage = findPageWithTerm(q);
    if (foundPage) setPageNum(foundPage);

    const part = board.parts.find((p) => p.name.toUpperCase() === q.toUpperCase());
    if (part) {
      onJumpToBoardPart(part.name);
      return;
    }
    if (board.nets.has(q) || board.nets.has(q.toUpperCase())) {
      onJumpToBoardNet(board.nets.has(q) ? q : q.toUpperCase());
    }
  };

  const pinnedOnCurrentPage = diagnostics.couplings.filter((c) => c.page === pageNum);

  return (
    <div className="h-full flex flex-col bg-slate-950 border-l border-slate-800">
      {/* Schematic Toolbar */}
      <div className="px-2.5 py-2 bg-slate-900 border-b border-slate-800 flex flex-wrap items-center gap-1.5">
        <div className="flex items-center gap-1.5 mr-1">
          <FileText className="w-4 h-4 text-emerald-400" />
          <span className="text-xs font-semibold text-slate-200 truncate max-w-[140px]" title={pdfName}>
            {pdfName || 'No Schematic PDF'}
          </span>
        </div>

        <button
          type="button"
          onClick={onOpenPdf}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs border border-slate-700"
        >
          Open PDF
        </button>

        <button
          type="button"
          onClick={onToggleAutoSync}
          title="Auto-sync selection between Boardview and PDF Schematic"
          className={`px-2 py-1 rounded text-xs flex items-center gap-1 border transition ${
            autoSync
              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
              : 'bg-slate-800 text-slate-400 border-slate-700'
          }`}
        >
          <Link2 className="w-3.5 h-3.5" />
          Sync
        </button>

        {(selectedPartName || selectedNetName) && pdfDoc && (
          <button
            type="button"
            onClick={() => setPinMode((p) => !p)}
            title="Click on schematic page to permanently bind current Part/Net here"
            className={`px-2 py-1 rounded text-xs flex items-center gap-1 border transition ${
              pinMode
                ? 'bg-amber-500/25 text-amber-200 border-amber-400 animate-pulse'
                : 'bg-slate-800 hover:bg-slate-700 text-slate-300 border-slate-700'
            }`}
          >
            <Pin className="w-3.5 h-3.5" />
            {pinMode ? 'Click PDF...' : `Pin ${selectedPartName ?? selectedNetName}`}
          </button>
        )}

        <form onSubmit={handleSearchSubmit} className="flex items-center flex-1 min-w-[130px]">
          <div className="relative w-full">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search schematic / net..."
              className="w-full pl-7 pr-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
            />
          </div>
        </form>

        {numPages > 0 && (
          <div className="flex items-center gap-1 text-xs text-slate-300">
            <button
              type="button"
              disabled={pageNum <= 1}
              onClick={() => setPageNum((p) => Math.max(1, p - 1))}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-1 font-mono text-[11px]">
              {pageNum}/{numPages}
            </span>
            <button
              type="button"
              disabled={pageNum >= numPages}
              onClick={() => setPageNum((p) => Math.min(numPages, p + 1))}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.5, Number((s - 0.2).toFixed(2))))}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700"
              title="Zoom Out"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(3.5, Number((s + 0.2).toFixed(2))))}
              className="p-1 rounded bg-slate-800 hover:bg-slate-700"
              title="Zoom In"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Coupled Symbols Bar (Click to locate on Board!) */}
      {(coupledSymbolsOnPage.parts.length > 0 || coupledSymbolsOnPage.nets.length > 0) && (
        <div className="px-2.5 py-1.5 bg-slate-900/60 border-b border-slate-800 flex items-center gap-1.5 overflow-x-auto text-[11px]">
          <span className="text-slate-500 shrink-0 font-medium">Coupled on page:</span>
          {coupledSymbolsOnPage.parts.map((p) => (
            <button
              key={`p-${p}`}
              type="button"
              onClick={() => {
                setSearchTerm(p);
                onJumpToBoardPart(p);
              }}
              className={`px-1.5 py-0.5 rounded font-mono shrink-0 border transition ${
                selectedPartName === p
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/60'
                  : 'bg-slate-800/80 text-blue-300 border-slate-700 hover:border-blue-400'
              }`}
            >
              {p}
            </button>
          ))}
          {coupledSymbolsOnPage.nets.map((n) => (
            <button
              key={`n-${n}`}
              type="button"
              onClick={() => {
                setSearchTerm(n);
                onJumpToBoardNet(n);
              }}
              className={`px-1.5 py-0.5 rounded font-mono shrink-0 border transition ${
                selectedNetName === n
                  ? 'bg-cyan-500/20 text-cyan-200 border-cyan-400/60'
                  : 'bg-slate-800/80 text-emerald-300 border-slate-700 hover:border-emerald-400'
              }`}
            >
              {n}
            </button>
          ))}
        </div>
      )}

      {/* PDF Viewport */}
      <div className="flex-1 overflow-auto p-4 bg-slate-950 flex justify-center items-start">
        {loadingPdf ? (
          <div className="text-sm text-slate-400 mt-12">Rendering schematic PDF...</div>
        ) : pdfError ? (
          <div className="text-sm text-rose-400 mt-12 max-w-md text-center">{pdfError}</div>
        ) : !pdfDoc ? (
          <div className="text-center mt-16 max-w-sm">
            <FileText className="w-10 h-10 text-slate-600 mx-auto mb-3" />
            <p className="text-sm text-slate-300 font-medium mb-1">No Schematic PDF Loaded</p>
            <p className="text-xs text-slate-500 mb-4">
              Open a schematic PDF to enable automatic part/net cross-probing and custom page couplings.
            </p>
            <button
              type="button"
              onClick={onOpenPdf}
              className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium"
            >
              Load Schematic PDF
            </button>
          </div>
        ) : (
          <div
            onClick={handleOverlayClick}
            className={`relative shadow-2xl border border-slate-800 bg-white ${
              pinMode ? 'cursor-crosshair' : 'cursor-pointer'
            }`}
            style={{
              width: Math.floor(pageBaseSize.w * scale),
              height: Math.floor(pageBaseSize.h * scale),
            }}
          >
            <canvas ref={canvasRef} className="block" />

            {/* Highlight matched text boxes */}
            {activeMatches.map((m, idx) => (
              <div
                key={`${m.str}-${idx}`}
                className="pointer-events-none absolute border-2 border-amber-400 bg-amber-300/30 rounded-sm"
                style={{
                  left: m.x * scale - 2,
                  top: m.y * scale - 2,
                  width: m.w * scale + 4,
                  height: m.h * scale + 4,
                }}
              />
            ))}

            {/* Pinned coupling markers */}
            {pinnedOnCurrentPage.map(
              (c) =>
                c.rect && (
                  <div
                    key={c.id}
                    className="pointer-events-none absolute border-2 border-cyan-500 bg-cyan-400/20 rounded"
                    style={{
                      left: c.rect.x * pageBaseSize.w * scale,
                      top: c.rect.y * pageBaseSize.h * scale,
                      width: c.rect.w * pageBaseSize.w * scale,
                      height: c.rect.h * pageBaseSize.h * scale,
                    }}
                  >
                    <span className="absolute -top-4 left-0 px-1 rounded bg-cyan-600 text-white text-[9px] font-mono">
                      {c.targetName}
                    </span>
                  </div>
                ),
            )}
          </div>
        )}
      </div>
    </div>
  );
};
