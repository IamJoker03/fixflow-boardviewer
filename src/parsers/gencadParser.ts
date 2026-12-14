import { BoardSide, PCBBoard, PCBPart, PCBPin, PCBTraceSegment, Point2D } from '../types/board';
import { buildPCBBoard } from '../utils/geometry';

interface ShapePinDef {
  pinName: string;
  x: number;
  y: number;
}

interface ShapeDef {
  name: string;
  pins: ShapePinDef[];
}

function rotatePoint(x: number, y: number, deg: number): Point2D {
  const rad = (deg * Math.PI) / 180;
  const c = Math.cos(rad);
  const s = Math.sin(rad);
  return {
    x: x * c - y * s,
    y: x * s + y * c,
  };
}

/**
 * Parses GenCAD 1.4 (.cad / .gcd) and Fabmaster (.asc / .fat) ASCII PCB layouts.
 */
export function parseGenCadOrFabmaster(fileName: string, text: string): PCBBoard {
  const upperHead = text.slice(0, 1200).toUpperCase();
  if (
    upperHead.includes('A!REFDES!') ||
    upperHead.includes('!PART_NAME!') ||
    (!upperHead.includes('$HEADER') && !upperHead.includes('$COMPONENTS') && upperHead.includes('!'))
  ) {
    return parseFabmaster(fileName, text);
  }
  return parseGenCad(fileName, text);
}

export function parseGenCad(fileName: string, text: string): PCBBoard {
  const lines = text.split(/\r?\n/);
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const traces: PCBTraceSegment[] = [];
  const warnings: string[] = [];

  const shapes = new Map<string, ShapeDef>();
  const partMap = new Map<string, PCBPart>();

  let units: 'mm' | 'mils' | 'inch' = 'mm';
  let section = '';
  let currentShape: ShapeDef | null = null;
  let currentComp: PCBPart | null = null;
  let currentCompShape = '';
  let currentCompRot = 0;
  let currentSignal = '';
  let pinSeq = 1;

  const ensureCompPinsFromShape = (comp: PCBPart, shapeName: string, rotDeg: number) => {
    const shape = shapes.get(shapeName);
    if (!shape) return;
    for (const sp of shape.pins) {
      const localX = comp.side === 'BOTTOM' ? -sp.x : sp.x;
      const rotated = rotatePoint(localX, sp.y, rotDeg);
      const px = comp.x + rotated.x;
      const py = comp.y + rotated.y;
      const existing = comp.pins.find((p) => p.pinNumber === sp.pinName);
      if (!existing) {
        const pin: PCBPin = {
          id: `${comp.name}.${sp.pinName}#${pinSeq++}`,
          partName: comp.name,
          pinNumber: sp.pinName,
          x: px,
          y: py,
          side: comp.side,
          net: 'NC',
          radius: 0.3,
        };
        comp.pins.push(pin);
        pins.push(pin);
      }
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('//') || line.startsWith('#')) continue;

    const upper = line.toUpperCase();
    if (upper.startsWith('$END')) {
      if (section === 'COMPONENTS' && currentComp && currentCompShape) {
        ensureCompPinsFromShape(currentComp, currentCompShape, currentCompRot);
      }
      section = '';
      currentShape = null;
      currentComp = null;
      currentSignal = '';
      continue;
    }

    if (upper.startsWith('$')) {
      section = upper.slice(1).split(/\s+/)[0];
      continue;
    }

    const toks = line.split(/\s+/);
    const kw = toks[0].toUpperCase();

    if (section === 'HEADER') {
      if (kw === 'UNITS') {
        const u = (toks[1] || '').toUpperCase();
        if (u.startsWith('INCH')) units = 'inch';
        else if (u.startsWith('THOU') || u.startsWith('MIL')) units = 'mils';
        else units = 'mm';
      }
      continue;
    }

    if (section === 'BOARD' || section === 'OUTLINE') {
      if (kw === 'LINE' && toks.length >= 5) {
        const x1 = parseFloat(toks[1]);
        const y1 = parseFloat(toks[2]);
        const x2 = parseFloat(toks[3]);
        const y2 = parseFloat(toks[4]);
        if ([x1, y1, x2, y2].every(Number.isFinite)) {
          if (outline.length === 0) outline.push({ x: x1, y: y1 });
          outline.push({ x: x2, y: y2 });
        }
      } else if (kw === 'ARC' && toks.length >= 5) {
        const x1 = parseFloat(toks[1]);
        const y1 = parseFloat(toks[2]);
        const x2 = parseFloat(toks[3]);
        const y2 = parseFloat(toks[4]);
        if ([x1, y1, x2, y2].every(Number.isFinite)) {
          outline.push({ x: x1, y: y1 }, { x: x2, y: y2 });
        }
      }
      continue;
    }

    if (section === 'SHAPES') {
      if (kw === 'SHAPE') {
        const name = toks[1];
        if (name) {
          currentShape = { name, pins: [] };
          shapes.set(name, currentShape);
        }
      } else if (kw === 'PIN' && currentShape && toks.length >= 5) {
        // PIN <pinName> <padName> <x> <y> [layer rot mirror]
        const pinName = toks[1];
        const x = parseFloat(toks[3]);
        const y = parseFloat(toks[4]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          currentShape.pins.push({ pinName, x, y });
        }
      }
      continue;
    }

    if (section === 'COMPONENTS') {
      if (kw === 'COMPONENT') {
        if (currentComp && currentCompShape) {
          ensureCompPinsFromShape(currentComp, currentCompShape, currentCompRot);
        }
        const name = toks[1] || `U${parts.length + 1}`;
        currentComp = {
          name,
          side: 'TOP',
          x: 0,
          y: 0,
          width: 1,
          height: 1,
          minX: 0,
          minY: 0,
          maxX: 1,
          maxY: 1,
          pins: [],
        };
        currentCompShape = '';
        currentCompRot = 0;
        parts.push(currentComp);
        partMap.set(name, currentComp);
      } else if (currentComp) {
        if (kw === 'PLACE' && toks.length >= 3) {
          const x = parseFloat(toks[1]);
          const y = parseFloat(toks[2]);
          if (Number.isFinite(x)) currentComp.x = x;
          if (Number.isFinite(y)) currentComp.y = y;
        } else if (kw === 'LAYER') {
          const l = (toks[1] || '').toUpperCase();
          currentComp.side = l.includes('BOT') ? 'BOTTOM' : 'TOP';
        } else if (kw === 'ROTATION') {
          const r = parseFloat(toks[1]);
          if (Number.isFinite(r)) {
            currentCompRot = r;
            currentComp.rotation = r;
          }
        } else if (kw === 'SHAPE') {
          currentCompShape = toks[1] || '';
          currentComp.packageName = currentCompShape || undefined;
        } else if (kw === 'PART' && toks[1]) {
          currentComp.value = toks.slice(1).join(' ').replace(/"/g, '');
        }
      }
      continue;
    }

    if (section === 'SIGNALS') {
      if (kw === 'SIGNAL') {
        currentSignal = toks[1] || 'NC';
      } else if (kw === 'NODE' && currentSignal && toks.length >= 3) {
        const compName = toks[1];
        const pinNum = toks[2];
        const comp = partMap.get(compName);
        if (comp) {
          let pin = comp.pins.find((p) => p.pinNumber === pinNum);
          if (!pin) {
            pin = {
              id: `${compName}.${pinNum}#${pinSeq++}`,
              partName: compName,
              pinNumber: pinNum,
              x: comp.x + comp.pins.length * 0.4,
              y: comp.y,
              side: comp.side,
              net: currentSignal,
              radius: 0.3,
            };
            comp.pins.push(pin);
            pins.push(pin);
          } else {
            pin.net = currentSignal;
          }
        }
      }
      continue;
    }

    if (section === 'ROUTES' || section === 'TRACKS') {
      if (kw === 'ROUTE') {
        currentSignal = toks[1] || currentSignal;
      } else if (kw === 'LINE' && toks.length >= 5) {
        const x1 = parseFloat(toks[1]);
        const y1 = parseFloat(toks[2]);
        const x2 = parseFloat(toks[3]);
        const y2 = parseFloat(toks[4]);
        if ([x1, y1, x2, y2].every(Number.isFinite)) {
          traces.push({ x1, y1, x2, y2, net: currentSignal || 'UNKNOWN' });
        }
      }
    }
  }

  return buildPCBBoard({
    id: `gencad-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'GENCAD',
    units,
    outline,
    parts,
    pins,
    traces,
    warnings,
  });
}

export function parseFabmaster(fileName: string, text: string): PCBBoard {
  const lines = text.split(/\r?\n/);
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const partMap = new Map<string, PCBPart>();
  const warnings: string[] = [];

  let refdesCols: string[] = [];
  let pinCols: string[] = [];
  let pinSeq = 1;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('A!REFDES!')) {
      refdesCols = line.split('!').slice(1);
      continue;
    }
    if (line.startsWith('A!NET_NAME!') || line.startsWith('A!PIN_NUMBER!')) {
      pinCols = line.split('!').slice(1);
      continue;
    }

    if (line.startsWith('J!')) {
      const vals = line.split('!').slice(1);
      // Board outline or component geometry
      if (vals.length >= 4 && Number.isFinite(parseFloat(vals[0])) && Number.isFinite(parseFloat(vals[1]))) {
        const x1 = parseFloat(vals[0]);
        const y1 = parseFloat(vals[1]);
        const x2 = parseFloat(vals[2]);
        const y2 = parseFloat(vals[3]);
        if (Number.isFinite(x2) && Number.isFinite(y2)) {
          if (outline.length === 0) outline.push({ x: x1, y: y1 });
          outline.push({ x: x2, y: y2 });
        }
      }
      continue;
    }

    if (line.startsWith('S!')) {
      const vals = line.split('!').slice(1);
      // Either component placement row or pin connectivity row depending on active A! header
      if (pinCols.length > 0 && vals.length >= 5) {
        const idxNet = pinCols.indexOf('NET_NAME');
        const idxRef = pinCols.indexOf('REFDES');
        const idxPin = pinCols.indexOf('PIN_NUMBER');
        const idxX = pinCols.findIndex((c) => c === 'PIN_X' || c === 'X');
        const idxY = pinCols.findIndex((c) => c === 'PIN_Y' || c === 'Y');
        const idxSide = pinCols.findIndex((c) => c.includes('MIRROR') || c.includes('SIDE'));

        const refdes = idxRef >= 0 ? vals[idxRef] : vals[0];
        const pinNum = idxPin >= 0 ? vals[idxPin] : vals[1];
        const net = idxNet >= 0 ? vals[idxNet] : vals[2] || 'NC';
        const x = parseFloat(idxX >= 0 ? vals[idxX] : vals[3]);
        const y = parseFloat(idxY >= 0 ? vals[idxY] : vals[4]);
        const sideToken = idxSide >= 0 ? vals[idxSide] : '';
        const side: BoardSide =
          sideToken.toUpperCase().startsWith('Y') || sideToken.toUpperCase().startsWith('B')
            ? 'BOTTOM'
            : 'TOP';

        if (refdes && Number.isFinite(x) && Number.isFinite(y)) {
          if (!partMap.has(refdes)) {
            const part: PCBPart = {
              name: refdes,
              side,
              x,
              y,
              width: 1,
              height: 1,
              minX: x - 0.5,
              minY: y - 0.5,
              maxX: x + 0.5,
              maxY: y + 0.5,
              pins: [],
            };
            parts.push(part);
            partMap.set(refdes, part);
          }
          pins.push({
            id: `${refdes}.${pinNum}#${pinSeq++}`,
            partName: refdes,
            pinNumber: pinNum || String(pinSeq),
            x,
            y,
            side,
            net: net || 'NC',
            radius: 0.3,
          });
          continue;
        }
      }

      if (refdesCols.length > 0 && vals.length >= 4) {
        const idxRef = refdesCols.indexOf('REFDES');
        const idxPkg = refdesCols.findIndex((c) => c.includes('COMP_PACKAGE') || c.includes('PACKAGE'));
        const idxX = refdesCols.findIndex((c) => c.includes('SYM_X') || c === 'X');
        const idxY = refdesCols.findIndex((c) => c.includes('SYM_Y') || c === 'Y');
        const idxMir = refdesCols.findIndex((c) => c.includes('SYM_MIRROR') || c.includes('SIDE'));

        const refdes = idxRef >= 0 ? vals[idxRef] : vals[0];
        const x = parseFloat(idxX >= 0 ? vals[idxX] : vals[2]);
        const y = parseFloat(idxY >= 0 ? vals[idxY] : vals[3]);
        const mir = (idxMir >= 0 ? vals[idxMir] : '').toUpperCase();
        const side: BoardSide = mir === 'YES' || mir === 'B' || mir === 'BOTTOM' ? 'BOTTOM' : 'TOP';
        if (refdes && !partMap.has(refdes)) {
          const part: PCBPart = {
            name: refdes,
            packageName: idxPkg >= 0 ? vals[idxPkg] : undefined,
            side,
            x: Number.isFinite(x) ? x : 0,
            y: Number.isFinite(y) ? y : 0,
            width: 1,
            height: 1,
            minX: 0,
            minY: 0,
            maxX: 1,
            maxY: 1,
            pins: [],
          };
          parts.push(part);
          partMap.set(refdes, part);
        }
      }
    }
  }

  return buildPCBBoard({
    id: `fabmaster-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'FABMASTER',
    units: 'mm',
    outline,
    parts,
    pins,
    warnings,
  });
}
