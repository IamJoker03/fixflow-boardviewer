import React, { useMemo, useState } from 'react';
import { FolderSearch, RefreshCw, Search, ShieldCheck, X } from 'lucide-react';
import { LibraryEntry } from '../types/board';
import { AppSettings } from '../store/diagnosticsStore';

interface LibraryModalProps {
  open: boolean;
  entries: LibraryEntry[];
  rootDir: string;
  onClose: () => void;
  onScanFolder: () => void;
  onRescan: () => void;
  onOpenEntry: (entry: LibraryEntry) => void;
}

export const LibraryModal: React.FC<LibraryModalProps> = ({
  open,
  entries,
  rootDir,
  onClose,
  onScanFolder,
  onRescan,
  onOpenEntry,
}) => {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase();
    return q
      ? entries.filter(
          (e) => e.name.toUpperCase().includes(q) || e.path.toUpperCase().includes(q),
        )
      : entries;
  }, [entries, query]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[80vh]">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FolderSearch className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Local Library Cache ({entries.length} files)
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 border-b border-slate-800 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onScanFolder}
            className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium flex items-center gap-1.5"
          >
            <FolderSearch className="w-3.5 h-3.5" />
            Select Folder to Index
          </button>
          {rootDir && (
            <button
              type="button"
              onClick={onRescan}
              className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs flex items-center gap-1 border border-slate-700"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Rescan
            </button>
          )}
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search board number (e.g. 820-02020, LA-G712P)..."
              className="w-full pl-8 pr-3 py-1.5 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {rootDir && (
          <div className="px-4 py-1.5 bg-slate-950/60 border-b border-slate-800 text-[11px] font-mono text-slate-400 truncate">
            Root: {rootDir}
          </div>
        )}

        <div className="flex-1 overflow-y-auto divide-y divide-slate-800">
          {filtered.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-500">
              No matching boardviews or PDFs in library cache. Click "Select Folder to Index" to scan your repair repository locally.
            </div>
          ) : (
            filtered.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => {
                  onOpenEntry(entry);
                  onClose();
                }}
                className="w-full px-4 py-2.5 text-left hover:bg-slate-800/70 flex items-center justify-between gap-3 transition"
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium text-slate-100 truncate">{entry.name}</div>
                  <div className="text-[10px] font-mono text-slate-500 truncate">{entry.path}</div>
                </div>
                <span className="px-2 py-0.5 rounded bg-slate-800 text-cyan-300 font-mono text-[10px] uppercase shrink-0">
                  {entry.ext}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};

interface SettingsModalProps {
  open: boolean;
  settings: AppSettings;
  onClose: () => void;
  onSave: (next: AppSettings) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  settings,
  onClose,
  onSave,
}) => {
  const [draft, setDraft] = useState<AppSettings>(settings);

  React.useEffect(() => {
    setDraft(settings);
  }, [settings, open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-slate-900 border border-slate-700 rounded-xl shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Security, Air-Gap & Format Settings
            </h2>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs">
          <label className="flex items-start justify-between gap-3 p-3 rounded-lg bg-slate-950 border border-slate-800 cursor-pointer">
            <div>
              <div className="font-semibold text-emerald-300">
                Strict Air-Gapped / No-Network Mode
              </div>
              <div className="text-slate-400 mt-0.5 leading-relaxed">
                Blocks all external HTTP/HTTPS requests inside Electron. All boards, diagnostics,
                and `.ffbv` bundles remain 100% local on your workstation.
              </div>
            </div>
            <input
              type="checkbox"
              checked={draft.airGappedMode}
              onChange={(e) => setDraft({ ...draft, airGappedMode: e.target.checked })}
              className="mt-1 accent-emerald-500"
            />
          </label>

          <div>
            <label className="block font-semibold text-slate-200 mb-1">
              Asus / Quanta .FZ Decryption Key (FZKey — 44 32-bit words)
            </label>
            <p className="text-[11px] text-slate-400 mb-1.5">
              Optional. Required only for RC6-encrypted `.fz` files. Enter 44 comma or
              space-separated uint32 values (decimal or `0x` hex). Stored locally only.
            </p>
            <textarea
              rows={3}
              value={draft.fzKey}
              onChange={(e) => setDraft({ ...draft, fzKey: e.target.value })}
              placeholder="0x..., 0x..., (44 words)"
              className="w-full p-2 rounded bg-slate-950 border border-slate-700 font-mono text-[11px] text-slate-100 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="px-4 py-3 bg-slate-950/60 border-t border-slate-800 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave(draft);
              onClose();
            }}
            className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-medium"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
};
