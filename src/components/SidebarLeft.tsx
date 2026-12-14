import React, { useMemo, useState } from 'react';
import { Cpu, FolderSearch, GitBranch, Search, Zap } from 'lucide-react';
import { LibraryEntry, PCBBoard, PCBPart, PCBPin } from '../types/board';

interface SidebarLeftProps {
  board: PCBBoard;
  selectedPartName: string | null;
  selectedPinId: string | null;
  selectedNetName: string | null;
  libraryEntries: LibraryEntry[];
  onSelectPart: (part: PCBPart) => void;
  onSelectPin: (pin: PCBPin) => void;
  onSelectNet: (netName: string) => void;
  onOpenLibraryEntry: (entry: LibraryEntry) => void;
  onOpenLibraryManager: () => void;
}

export const SidebarLeft: React.FC<SidebarLeftProps> = ({
  board,
  selectedPartName,
  selectedPinId,
  selectedNetName,
  libraryEntries,
  onSelectPart,
  onSelectPin,
  onSelectNet,
  onOpenLibraryEntry,
  onOpenLibraryManager,
}) => {
  const [tab, setTab] = useState<'parts' | 'nets' | 'pins' | 'library'>('parts');
  const [query, setQuery] = useState('');

  const filteredParts = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = q
      ? board.parts.filter(
          (p) =>
            p.name.toUpperCase().includes(q) ||
            (p.value && p.value.toUpperCase().includes(q)) ||
            (p.packageName && p.packageName.toUpperCase().includes(q)),
        )
      : board.parts;
    return list.slice(0, 350);
  }, [board.parts, query]);

  const filteredNets = useMemo(() => {
    const q = query.trim().toUpperCase();
    const all = Array.from(board.nets.values()).sort((a, b) => {
      if (a.isPowerRail !== b.isPowerRail) return a.isPowerRail ? -1 : 1;
      return b.pins.length - a.pins.length;
    });
    const list = q ? all.filter((n) => n.name.toUpperCase().includes(q)) : all;
    return list.slice(0, 350);
  }, [board.nets, query]);

  const filteredPins = useMemo(() => {
    const q = query.trim().toUpperCase();
    const list = q
      ? board.pins.filter(
          (p) =>
            `${p.partName}.${p.pinNumber}`.toUpperCase().includes(q) ||
            p.net.toUpperCase().includes(q),
        )
      : board.pins;
    return list.slice(0, 350);
  }, [board.pins, query]);

  const filteredLib = useMemo(() => {
    const q = query.trim().toUpperCase();
    return q
      ? libraryEntries.filter(
          (e) => e.name.toUpperCase().includes(q) || e.path.toUpperCase().includes(q),
        )
      : libraryEntries;
  }, [libraryEntries, query]);

  return (
    <aside className="w-56 shrink-0 bg-slate-900/95 border-r border-slate-800 flex flex-col h-full">
      {/* Tabs */}
      <div className="grid grid-cols-4 border-b border-slate-800 text-[11px] font-medium">
        <button
          type="button"
          onClick={() => setTab('parts')}
          className={`py-2 flex flex-col items-center gap-0.5 border-b-2 transition ${
            tab === 'parts'
              ? 'border-cyan-400 text-cyan-300 bg-slate-800/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Cpu className="w-3.5 h-3.5" />
          <span>Parts</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('nets')}
          className={`py-2 flex flex-col items-center gap-0.5 border-b-2 transition ${
            tab === 'nets'
              ? 'border-cyan-400 text-cyan-300 bg-slate-800/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <GitBranch className="w-3.5 h-3.5" />
          <span>Nets</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('pins')}
          className={`py-2 flex flex-col items-center gap-0.5 border-b-2 transition ${
            tab === 'pins'
              ? 'border-cyan-400 text-cyan-300 bg-slate-800/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <Zap className="w-3.5 h-3.5" />
          <span>Pins</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('library')}
          className={`py-2 flex flex-col items-center gap-0.5 border-b-2 transition ${
            tab === 'library'
              ? 'border-cyan-400 text-cyan-300 bg-slate-800/60'
              : 'border-transparent text-slate-400 hover:text-slate-200'
          }`}
        >
          <FolderSearch className="w-3.5 h-3.5" />
          <span>Cache</span>
        </button>
      </div>

      {/* Search Box */}
      <div className="p-2 border-b border-slate-800">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === 'parts'
                ? `Filter ${board.parts.length} parts...`
                : tab === 'nets'
                ? `Filter ${board.nets.size} nets...`
                : tab === 'pins'
                ? `Filter ${board.pins.length} pins...`
                : 'Search local cache...'
            }
            className="w-full pl-8 pr-2 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-cyan-500"
          />
        </div>
      </div>

      {/* List Body */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-800/60">
        {tab === 'parts' &&
          filteredParts.map((part) => {
            const active = part.name === selectedPartName;
            return (
              <button
                key={part.name}
                type="button"
                onClick={() => onSelectPart(part)}
                className={`w-full px-3 py-2 text-left flex items-center justify-between transition ${
                  active ? 'bg-cyan-500/15 text-cyan-200' : 'hover:bg-slate-800/60 text-slate-200'
                }`}
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-semibold truncate">{part.name}</div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {part.value || part.packageName || `${part.pins.length} pins`}
                  </div>
                </div>
                <span
                  className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${
                    part.side === 'TOP'
                      ? 'bg-blue-500/15 text-blue-300'
                      : 'bg-purple-500/15 text-purple-300'
                  }`}
                >
                  {part.side === 'TOP' ? 'T' : part.side === 'BOTTOM' ? 'B' : 'TB'}
                </span>
              </button>
            );
          })}

        {tab === 'nets' &&
          filteredNets.map((net) => {
            const active = net.name === selectedNetName;
            return (
              <button
                key={net.name}
                type="button"
                onClick={() => onSelectNet(net.name)}
                className={`w-full px-3 py-2 text-left flex items-center justify-between transition ${
                  active ? 'bg-cyan-500/15 text-cyan-200' : 'hover:bg-slate-800/60 text-slate-200'
                }`}
              >
                <span className="font-mono text-xs truncate pr-2">
                  <span
                    className={`inline-block w-2 h-2 rounded-full mr-1.5 ${
                      net.isGround
                        ? 'bg-teal-400'
                        : net.isPowerRail
                        ? 'bg-amber-400'
                        : net.isNoConnect
                        ? 'bg-slate-500'
                        : 'bg-cyan-400'
                    }`}
                  />
                  {net.name}
                </span>
                <span className="text-[10px] text-slate-400 font-mono shrink-0">
                  {net.pins.length}
                </span>
              </button>
            );
          })}

        {tab === 'pins' &&
          filteredPins.map((pin) => {
            const active = pin.id === selectedPinId;
            return (
              <button
                key={pin.id}
                type="button"
                onClick={() => onSelectPin(pin)}
                className={`w-full px-3 py-1.5 text-left flex items-center justify-between transition ${
                  active ? 'bg-amber-500/15 text-amber-200' : 'hover:bg-slate-800/60 text-slate-200'
                }`}
              >
                <span className="font-mono text-xs">
                  {pin.partName}.{pin.pinNumber}
                </span>
                <span className="font-mono text-[10px] text-cyan-300 truncate max-w-[110px]">
                  {pin.net}
                </span>
              </button>
            );
          })}

        {tab === 'library' && (
          <div className="p-2.5 space-y-2">
            <button
              type="button"
              onClick={onOpenLibraryManager}
              className="w-full py-1.5 px-2.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium flex items-center justify-center gap-1.5"
            >
              <FolderSearch className="w-3.5 h-3.5" />
              Index Library Folder
            </button>
            {filteredLib.length === 0 ? (
              <p className="text-[11px] text-slate-500 text-center py-4">
                No indexed files yet. Scan your local boardview/schematic archive for instant lookup.
              </p>
            ) : (
              <div className="divide-y divide-slate-800">
                {filteredLib.map((entry) => (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => onOpenLibraryEntry(entry)}
                    className="w-full py-2 px-1.5 text-left hover:bg-slate-800/70 rounded transition"
                  >
                    <div className="text-xs font-medium text-slate-200 truncate">{entry.name}</div>
                    <div className="text-[10px] text-slate-500 truncate">{entry.path}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
