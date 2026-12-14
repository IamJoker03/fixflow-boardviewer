import {
  BoardDiagnosticsRecord,
  FixFlowBundle,
  LibraryEntry,
  PCBBoard,
  PinMeasurement,
  RepairLogEntry,
  SchematicCouplingRule,
} from '../types/board';

export interface AppSettings {
  airGappedMode: boolean;
  fzKey: string;
  libraryRootDir: string;
  showDiodeOnBoard: boolean;
  myceliumTracing: boolean;
  zoomRingEnabled: boolean;
  ghostCrosshair: boolean;
}

const DEFAULT_SETTINGS: AppSettings = {
  airGappedMode: true,
  fzKey: '',
  libraryRootDir: '',
  showDiodeOnBoard: true,
  myceliumTracing: true,
  zoomRingEnabled: true,
  ghostCrosshair: true,
};

function getBridge() {
  return typeof window !== 'undefined' ? window.fixflowAPI : undefined;
}

export async function loadSettings(): Promise<AppSettings> {
  const bridge = getBridge();
  if (bridge) {
    const saved = await bridge.readStoreJson<Partial<AppSettings>>('settings');
    return { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
  }
  try {
    const raw = localStorage.getItem('fixflow_settings');
    if (raw) return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_SETTINGS };
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const bridge = getBridge();
  if (bridge) {
    await bridge.writeStoreJson('settings', settings);
    await bridge.setAirGapped(settings.airGappedMode);
    return;
  }
  try {
    localStorage.setItem('fixflow_settings', JSON.stringify(settings));
  } catch {
    // ignore
  }
}

export function createEmptyDiagnostics(board: PCBBoard): BoardDiagnosticsRecord {
  return {
    boardId: board.id,
    boardName: board.name,
    measurements: {},
    partNotes: {},
    repairLogs: [],
    couplings: [],
    updatedAt: Date.now(),
  };
}

function boardStorageKey(boardName: string): string {
  return `diag_${boardName.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}`;
}

export async function loadDiagnostics(board: PCBBoard): Promise<BoardDiagnosticsRecord> {
  const key = boardStorageKey(board.name);
  const bridge = getBridge();
  if (bridge) {
    const saved = await bridge.readStoreJson<BoardDiagnosticsRecord>(key);
    if (saved) return saved;
  } else {
    try {
      const raw = localStorage.getItem(`fixflow_${key}`);
      if (raw) return JSON.parse(raw) as BoardDiagnosticsRecord;
    } catch {
      // ignore
    }
  }
  return createEmptyDiagnostics(board);
}

export async function saveDiagnostics(record: BoardDiagnosticsRecord): Promise<void> {
  const key = boardStorageKey(record.boardName);
  const updated: BoardDiagnosticsRecord = { ...record, updatedAt: Date.now() };
  const bridge = getBridge();
  if (bridge) {
    await bridge.writeStoreJson(key, updated);
    return;
  }
  try {
    localStorage.setItem(`fixflow_${key}`, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

export async function loadLibraryCache(): Promise<LibraryEntry[]> {
  const bridge = getBridge();
  if (bridge) {
    const saved = await bridge.readStoreJson<LibraryEntry[]>('library_cache');
    return saved ?? [];
  }
  try {
    const raw = localStorage.getItem('fixflow_library_cache');
    if (raw) return JSON.parse(raw) as LibraryEntry[];
  } catch {
    // ignore
  }
  return [];
}

export async function saveLibraryCache(entries: LibraryEntry[]): Promise<void> {
  const bridge = getBridge();
  if (bridge) {
    await bridge.writeStoreJson('library_cache', entries);
    return;
  }
  try {
    localStorage.setItem('fixflow_library_cache', JSON.stringify(entries));
  } catch {
    // ignore
  }
}

export function upsertMeasurement(
  record: BoardDiagnosticsRecord,
  measurement: PinMeasurement,
): BoardDiagnosticsRecord {
  return {
    ...record,
    measurements: {
      ...record.measurements,
      [measurement.key]: { ...measurement, updatedAt: Date.now() },
    },
    updatedAt: Date.now(),
  };
}

export function addRepairLog(
  record: BoardDiagnosticsRecord,
  entry: Omit<RepairLogEntry, 'id' | 'timestamp'>,
): BoardDiagnosticsRecord {
  const next: RepairLogEntry = {
    ...entry,
    id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: Date.now(),
  };
  return {
    ...record,
    repairLogs: [next, ...record.repairLogs],
    updatedAt: Date.now(),
  };
}

export function upsertCoupling(
  record: BoardDiagnosticsRecord,
  coupling: Omit<SchematicCouplingRule, 'id'>,
): BoardDiagnosticsRecord {
  const filtered = record.couplings.filter(
    (c) => !(c.targetType === coupling.targetType && c.targetName === coupling.targetName),
  );
  const next: SchematicCouplingRule = {
    ...coupling,
    id: `cpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
  };
  return {
    ...record,
    couplings: [next, ...filtered],
    updatedAt: Date.now(),
  };
}

export function exportProjectBundle(
  board: PCBBoard,
  diagnostics: BoardDiagnosticsRecord,
): string {
  const bundle: FixFlowBundle = {
    magic: 'FIXFLOW_BUNDLE_V1',
    exportedAt: Date.now(),
    boardName: board.name,
    boardFormat: board.format,
    serializedBoard: {
      id: board.id,
      name: board.name,
      format: board.format,
      units: board.units,
      outline: board.outline,
      cutouts: board.cutouts,
      parts: board.parts,
      pins: board.pins,
      traces: board.traces,
      warnings: board.warnings,
    },
    diagnostics,
  };
  return JSON.stringify(bundle, null, 2);
}
