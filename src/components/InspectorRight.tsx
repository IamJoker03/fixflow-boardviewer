import React, { useEffect, useState } from 'react';
import { Activity, ClipboardList, Plus, Save, Wrench } from 'lucide-react';
import {
  BoardDiagnosticsRecord,
  DiagnosticStatus,
  PCBBoard,
  PCBPart,
  PCBPin,
  PinMeasurement,
} from '../types/board';

interface InspectorRightProps {
  board: PCBBoard;
  selectedPart: PCBPart | null;
  selectedPin: PCBPin | null;
  selectedNetName: string | null;
  diagnostics: BoardDiagnosticsRecord;
  onSelectPin: (pin: PCBPin) => void;
  onSelectNet: (netName: string) => void;
  onSaveMeasurement: (m: PinMeasurement) => void;
  onAddRepairLog: (entry: { target: string; summary: string; status: DiagnosticStatus }) => void;
}

const STATUS_OPTIONS: Array<{ value: DiagnosticStatus; label: string; badge: string }> = [
  { value: 'unknown', label: 'Unmeasured', badge: 'bg-slate-700 text-slate-300' },
  { value: 'good', label: 'Good / Nominal', badge: 'bg-emerald-500/20 text-emerald-300' },
  { value: 'suspect', label: 'Suspect', badge: 'bg-amber-500/20 text-amber-300' },
  { value: 'faulty', label: 'Faulty', badge: 'bg-rose-500/20 text-rose-300' },
  { value: 'shorted', label: 'Shorted', badge: 'bg-red-500/25 text-red-300' },
  { value: 'open', label: 'Open / OL', badge: 'bg-purple-500/20 text-purple-300' },
];

export const InspectorRight: React.FC<InspectorRightProps> = ({
  board,
  selectedPart,
  selectedPin,
  selectedNetName,
  diagnostics,
  onSelectPin,
  onSelectNet,
  onSaveMeasurement,
  onAddRepairLog,
}) => {
  const activeKey = selectedPin
    ? `${selectedPin.partName}.${selectedPin.pinNumber}`
    : selectedNetName
    ? `NET:${selectedNetName}`
    : selectedPart
    ? `PART:${selectedPart.name}`
    : '';

  const existing = activeKey ? diagnostics.measurements[activeKey] : undefined;

  const [diodeMode, setDiodeMode] = useState('');
  const [expectedDiode, setExpectedDiode] = useState('');
  const [voltage, setVoltage] = useState('');
  const [expectedVoltage, setExpectedVoltage] = useState('');
  const [resistance, setResistance] = useState('');
  const [status, setStatus] = useState<DiagnosticStatus>('unknown');
  const [note, setNote] = useState('');

  const [logSummary, setLogSummary] = useState('');
  const [logStatus, setLogStatus] = useState<DiagnosticStatus>('suspect');

  useEffect(() => {
    setDiodeMode(existing?.diodeMode ?? '');
    setExpectedDiode(existing?.expectedDiode ?? '');
    setVoltage(existing?.voltage ?? '');
    setExpectedVoltage(existing?.expectedVoltage ?? '');
    setResistance(existing?.resistance ?? '');
    setStatus(existing?.status ?? 'unknown');
    setNote(existing?.note ?? '');
  }, [activeKey, existing]);

  const handleSaveMeas = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeKey) return;
    onSaveMeasurement({
      key: activeKey,
      partName: selectedPin?.partName ?? selectedPart?.name,
      pinNumber: selectedPin?.pinNumber,
      netName: selectedPin?.net ?? selectedNetName ?? undefined,
      diodeMode: diodeMode.trim() || undefined,
      expectedDiode: expectedDiode.trim() || undefined,
      voltage: voltage.trim() || undefined,
      expectedVoltage: expectedVoltage.trim() || undefined,
      resistance: resistance.trim() || undefined,
      status,
      note: note.trim(),
      updatedAt: Date.now(),
    });
  };

  const handleLogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!logSummary.trim()) return;
    onAddRepairLog({
      target:
        selectedPin
          ? `${selectedPin.partName}.${selectedPin.pinNumber}`
          : selectedPart?.name ?? selectedNetName ?? board.name,
      summary: logSummary.trim(),
      status: logStatus,
    });
    setLogSummary('');
  };

  const netObj = selectedNetName ? board.nets.get(selectedNetName) : undefined;

  return (
    <aside className="w-80 shrink-0 bg-slate-900/95 border-l border-slate-800 flex flex-col h-full overflow-y-auto">
      {/* Selection Header */}
      <div className="p-3 border-b border-slate-800">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300 mb-2">
          <Activity className="w-4 h-4 text-cyan-400" />
          <span>Bench Inspector & Diagnostics</span>
        </div>

        {selectedPin ? (
          <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-amber-300">
                {selectedPin.partName}.{selectedPin.pinNumber}
              </span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                {selectedPin.side}
              </span>
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-slate-400">Net:</span>
              <button
                type="button"
                onClick={() => onSelectNet(selectedPin.net)}
                className="font-mono text-cyan-300 hover:underline"
              >
                {selectedPin.net}
              </button>
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
              <span>Coords:</span>
              <span>
                ({selectedPin.x.toFixed(2)}, {selectedPin.y.toFixed(2)})
              </span>
            </div>
          </div>
        ) : selectedPart ? (
          <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-mono font-bold text-blue-300">{selectedPart.name}</span>
              <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[10px]">
                {selectedPart.side}
              </span>
            </div>
            {selectedPart.value && (
              <div className="text-[11px] text-slate-300">Value: {selectedPart.value}</div>
            )}
            {selectedPart.packageName && (
              <div className="text-[11px] text-slate-400">Pkg: {selectedPart.packageName}</div>
            )}
            <div className="text-[11px] text-slate-500">
              {selectedPart.pins.length} pins · {selectedPart.width.toFixed(2)}×
              {selectedPart.height.toFixed(2)} {board.units}
            </div>
          </div>
        ) : selectedNetName ? (
          <div className="p-2.5 rounded-lg bg-slate-950 border border-slate-800 space-y-1 text-xs">
            <div className="font-mono font-bold text-cyan-300">{selectedNetName}</div>
            <div className="text-[11px] text-slate-400">
              {netObj?.pins.length ?? 0} connected pins
            </div>
          </div>
        ) : (
          <div className="p-2.5 rounded-lg bg-slate-950/60 border border-slate-800/80 text-[11px] text-slate-500">
            Click any pin, component, or net on the board to inspect connections and log diode/voltage readings.
          </div>
        )}
      </div>

      {/* Connected Pins on Part or Net */}
      {(selectedPart || netObj) && (
        <div className="p-3 border-b border-slate-800">
          <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-1.5">
            {selectedPart
              ? `Part Pins (${selectedPart.pins.length})`
              : `Net Nodes (${netObj?.pins.length ?? 0})`}
          </div>
          <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
            {(selectedPart ? selectedPart.pins : netObj?.pins ?? []).slice(0, 60).map((p) => {
              const isSel = selectedPin?.id === p.id;
              const m = diagnostics.measurements[`${p.partName}.${p.pinNumber}`];
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onSelectPin(p)}
                  className={`w-full px-2 py-1 rounded text-left text-[11px] font-mono flex items-center justify-between border transition ${
                    isSel
                      ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                      : 'bg-slate-950/70 border-slate-800 text-slate-300 hover:border-slate-600'
                  }`}
                >
                  <span className="truncate">
                    {selectedPart ? `Pin ${p.pinNumber}` : `${p.partName}.${p.pinNumber}`}
                  </span>
                  <span className="flex items-center gap-1.5 shrink-0">
                    {m?.diodeMode && (
                      <span className="px-1 rounded bg-slate-800 text-emerald-300 text-[10px]">
                        {m.diodeMode}
                      </span>
                    )}
                    <span className="text-cyan-400 truncate max-w-[95px]">{p.net}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Bench Measurements Form */}
      {activeKey && (
        <form onSubmit={handleSaveMeas} className="p-3 border-b border-slate-800 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1">
              <Wrench className="w-3.5 h-3.5 text-emerald-400" />
              Bench Reading ({activeKey})
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[10px] text-slate-400 mb-0.5">Diode Mode (V)</label>
              <input
                type="text"
                value={diodeMode}
                onChange={(e) => setDiodeMode(e.target.value)}
                placeholder="e.g. 0.415V"
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-0.5">Known-Good Diode</label>
              <input
                type="text"
                value={expectedDiode}
                onChange={(e) => setExpectedDiode(e.target.value)}
                placeholder="e.g. 0.420V"
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-0.5">Voltage (V)</label>
              <input
                type="text"
                value={voltage}
                onChange={(e) => setVoltage(e.target.value)}
                placeholder="e.g. 12.6V"
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-[10px] text-slate-400 mb-0.5">Resistance (Ω)</label>
              <input
                type="text"
                value={resistance}
                onChange={(e) => setResistance(e.target.value)}
                placeholder="e.g. 18.2Ω"
                className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs font-mono text-slate-100 focus:border-cyan-500 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-0.5">Diagnostic Status</label>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as DiagnosticStatus)}
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[10px] text-slate-400 mb-0.5">Bench Notes</label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Corrosion under pin, cap shorted to GND..."
              className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 focus:border-cyan-500 focus:outline-none resize-none"
            />
          </div>

          <button
            type="submit"
            className="w-full py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            Save Measurement Locally
          </button>
        </form>
      )}

      {/* Repair Case Log */}
      <div className="p-3 flex-1 flex flex-col min-h-[200px]">
        <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center gap-1 mb-2">
          <ClipboardList className="w-3.5 h-3.5 text-amber-400" />
          Board Repair Log ({diagnostics.repairLogs.length})
        </div>

        <form onSubmit={handleLogSubmit} className="space-y-1.5 mb-3">
          <div className="flex gap-1.5">
            <select
              value={logStatus}
              onChange={(e) => setLogStatus(e.target.value as DiagnosticStatus)}
              className="px-2 py-1 rounded bg-slate-950 border border-slate-700 text-[11px] text-slate-200"
            >
              {STATUS_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <button
              type="submit"
              className="ml-auto px-2.5 py-1 rounded bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-medium flex items-center gap-1"
            >
              <Plus className="w-3 h-3" />
              Log
            </button>
          </div>
          <input
            type="text"
            value={logSummary}
            onChange={(e) => setLogSummary(e.target.value)}
            placeholder="Add repair entry (e.g. Replaced C7050, PPBUS=12.6V)"
            className="w-full px-2 py-1 rounded bg-slate-950 border border-slate-700 text-xs text-slate-100 placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
        </form>

        <div className="space-y-1.5 overflow-y-auto flex-1">
          {diagnostics.repairLogs.length === 0 ? (
            <p className="text-[11px] text-slate-500">No repair log entries yet.</p>
          ) : (
            diagnostics.repairLogs.map((log) => {
              const badge =
                STATUS_OPTIONS.find((s) => s.value === log.status)?.badge ??
                'bg-slate-800 text-slate-300';
              return (
                <div
                  key={log.id}
                  className="p-2 rounded bg-slate-950 border border-slate-800 text-[11px] space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-cyan-300 truncate">
                      {log.target}
                    </span>
                    <span className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${badge}`}>
                      {log.status.toUpperCase()}
                    </span>
                  </div>
                  <p className="text-slate-200 leading-snug">{log.summary}</p>
                  <div className="text-[9px] text-slate-500">
                    {new Date(log.timestamp).toLocaleString()}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
};
