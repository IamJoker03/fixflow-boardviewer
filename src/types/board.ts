export type BoardSide = 'TOP' | 'BOTTOM' | 'BOTH';
export type BoardTheme = 'flexbv' | 'midnight';

export type BoardFormat =
  | 'BRD'
  | 'BRD2'
  | 'BDV'
  | 'BVR'
  | 'BVR3'
  | 'FZ'
  | 'GENCAD'
  | 'FABMASTER'
  | 'ODB++'
  | 'DEMO'
  | 'FFBV';

export interface Point2D {
  x: number;
  y: number;
}

export interface PCBPin {
  id: string;
  partName: string;
  pinNumber: string;
  x: number;
  y: number;
  side: BoardSide;
  net: string;
  radius?: number;
  width?: number;
  height?: number;
  shape?: 'circle' | 'rect' | 'oval';
  probe?: number;
}

export interface PCBPart {
  name: string;
  packageName?: string;
  value?: string;
  description?: string;
  side: BoardSide;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  pins: PCBPin[];
  outline?: Point2D[];
  isTestPoint?: boolean;
  isScattered?: boolean;
}

export interface PCBNet {
  name: string;
  pins: PCBPin[];
  isGround: boolean;
  isNoConnect: boolean;
  isPowerRail: boolean;
}

export interface PCBTraceSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  net: string;
  layer?: string;
  width?: number;
}

export interface PCBBoard {
  id: string;
  name: string;
  format: BoardFormat;
  units: 'mm' | 'mils' | 'inch';
  outline: Point2D[];
  cutouts: Point2D[][];
  parts: PCBPart[];
  pins: PCBPin[];
  nets: Map<string, PCBNet>;
  traces: PCBTraceSegment[];
  bounds: {
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    width: number;
    height: number;
  };
  warnings: string[];
  rawMetadata?: Record<string, string>;
}

export type DiagnosticStatus = 'unknown' | 'good' | 'suspect' | 'faulty' | 'shorted' | 'open';

export interface PinMeasurement {
  key: string; // `${partName}.${pinNumber}` or net key
  partName?: string;
  pinNumber?: string;
  netName?: string;
  diodeMode?: string; // e.g. "0.412V" or "OL"
  expectedDiode?: string;
  voltage?: string; // e.g. "3.31V"
  expectedVoltage?: string;
  resistance?: string; // e.g. "12.4Ω"
  status: DiagnosticStatus;
  note: string;
  updatedAt: number;
}

export interface RepairLogEntry {
  id: string;
  timestamp: number;
  author: string;
  target: string; // RefDes or Net
  summary: string;
  status: DiagnosticStatus;
}

export interface SchematicCouplingRule {
  id: string;
  targetType: 'part' | 'net';
  targetName: string;
  page: number;
  searchTerm: string;
  rect?: { x: number; y: number; w: number; h: number }; // normalized 0..1 on page
  note?: string;
}

export interface BoardDiagnosticsRecord {
  boardId: string;
  boardName: string;
  measurements: Record<string, PinMeasurement>;
  partNotes: Record<string, string>;
  repairLogs: RepairLogEntry[];
  couplings: SchematicCouplingRule[];
  updatedAt: number;
}

export interface FixFlowBundle {
  magic: 'FIXFLOW_BUNDLE_V1';
  exportedAt: number;
  boardName: string;
  boardFormat: BoardFormat;
  serializedBoard?: {
    id: string;
    name: string;
    format: BoardFormat;
    units: 'mm' | 'mils' | 'inch';
    outline: Point2D[];
    cutouts: Point2D[][];
    parts: PCBPart[];
    pins: PCBPin[];
    traces: PCBTraceSegment[];
    warnings: string[];
  };
  diagnostics: BoardDiagnosticsRecord;
}

export interface LayerVisibility {
  outline: boolean;
  topParts: boolean;
  bottomParts: boolean;
  pins: boolean;
  partLabels: boolean;
  pinNumbers: boolean;
  copperTraces: boolean;
  myceliumNetWeb: boolean;
  diodeOverlays: boolean;
  zoomRing: boolean;
  crosshair: boolean;
}

export interface LibraryEntry {
  id: string;
  name: string;
  path: string;
  ext: string;
  size: number;
  modifiedAt: number;
  boardHint?: string;
}
