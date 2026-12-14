import {
  BoardFormat,
  PCBBoard,
  PCBNet,
  PCBPart,
  PCBPin,
  PCBTraceSegment,
  Point2D,
} from '../types/board';

export function isGroundNet(name: string): boolean {
  const u = name.trim().toUpperCase();
  return (
    u === 'GND' ||
    u === 'AGND' ||
    u === 'DGND' ||
    u === 'PGND' ||
    u === 'VSS' ||
    u === 'GROUND' ||
    u.startsWith('GND_') ||
    u.endsWith('_GND') ||
    u === '0'
  );
}

export function isNoConnectNet(name: string): boolean {
  const u = name.trim().toUpperCase();
  return (
    u === '' ||
    u === 'NC' ||
    u === 'N/C' ||
    u === 'UNCONNECTED' ||
    u.startsWith('NC_') ||
    u.startsWith('UNCONNECTED_') ||
    u === 'NO_CONNECT'
  );
}

export function isPowerRailNet(name: string): boolean {
  const u = name.trim().toUpperCase();
  return (
    !isGroundNet(u) &&
    !isNoConnectNet(u) &&
    (u.startsWith('PP') ||
      u.startsWith('VCC') ||
      u.startsWith('VDD') ||
      u.startsWith('VBAT') ||
      u.startsWith('VBUS') ||
      u.startsWith('VIN') ||
      u.startsWith('VOUT') ||
      u.startsWith('+') ||
      u.includes('3V3') ||
      u.includes('5V') ||
      u.includes('1V8') ||
      u.includes('1V2') ||
      u.includes('PPBUS'))
  );
}

export interface BuildBoardInput {
  id: string;
  name: string;
  format: BoardFormat;
  units?: 'mm' | 'mils' | 'inch';
  outline: Point2D[];
  cutouts?: Point2D[][];
  parts: PCBPart[];
  pins: PCBPin[];
  traces?: PCBTraceSegment[];
  warnings?: string[];
  rawMetadata?: Record<string, string>;
}

export function buildPCBBoard(input: BuildBoardInput): PCBBoard {
  const nets = new Map<string, PCBNet>();

  // Index parts by name so pins can attach cleanly
  const partMap = new Map<string, PCBPart>();
  for (const part of input.parts) {
    part.pins = part.pins ? [...part.pins] : [];
    partMap.set(part.name, part);
  }

  for (const pin of input.pins) {
    const netName = pin.net?.trim() || 'NC';
    pin.net = netName;
    let netObj = nets.get(netName);
    if (!netObj) {
      netObj = {
        name: netName,
        pins: [],
        isGround: isGroundNet(netName),
        isNoConnect: isNoConnectNet(netName),
        isPowerRail: isPowerRailNet(netName),
      };
      nets.set(netName, netObj);
    }
    netObj.pins.push(pin);

    const parent = partMap.get(pin.partName);
    if (parent && !parent.pins.includes(pin)) {
      parent.pins.push(pin);
    }
  }

  // Recompute bounding boxes for every part
  for (const part of input.parts) {
    let minX = Number.POSITIVE_INFINITY;
    let minY = Number.POSITIVE_INFINITY;
    let maxX = Number.NEGATIVE_INFINITY;
    let maxY = Number.NEGATIVE_INFINITY;

    if (part.outline && part.outline.length > 0) {
      for (const pt of part.outline) {
        if (pt.x < minX) minX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y > maxY) maxY = pt.y;
      }
    }

    if (part.pins.length > 0) {
      for (const p of part.pins) {
        const padR = p.radius ?? (Math.max(p.width ?? 0.5, p.height ?? 0.5) / 2);
        if (p.x - padR < minX) minX = p.x - padR;
        if (p.y - padR < minY) minY = p.y - padR;
        if (p.x + padR > maxX) maxX = p.x + padR;
        if (p.y + padR > maxY) maxY = p.y + padR;
      }
    }

    if (!Number.isFinite(minX)) {
      const hw = Math.max(part.width || 1, 0.5) / 2;
      const hh = Math.max(part.height || 1, 0.5) / 2;
      minX = part.x - hw;
      maxX = part.x + hw;
      minY = part.y - hh;
      maxY = part.y + hh;
    }

    // Pad slightly around parts so body outline cleanly frames pads
    const rawW = maxX - minX;
    const rawH = maxY - minY;
    const padUnit = input.units === 'mils' ? 10 : input.units === 'inch' ? 0.01 : 0.25;
    const padX = rawW < padUnit ? padUnit : Math.min(rawW * 0.08, padUnit * 2);
    const padY = rawH < padUnit ? padUnit : Math.min(rawH * 0.08, padUnit * 2);
    minX -= padX;
    maxX += padX;
    minY -= padY;
    maxY += padY;

    part.minX = minX;
    part.minY = minY;
    part.maxX = maxX;
    part.maxY = maxY;
    part.x = (minX + maxX) / 2;
    part.y = (minY + maxY) / 2;
    part.width = maxX - minX;
    part.height = maxY - minY;
  }

  // Compute global board bounds
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  const includePoint = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (y < minY) minY = y;
    if (x > maxX) maxX = x;
    if (y > maxY) maxY = y;
  };

  for (const pt of input.outline) includePoint(pt.x, pt.y);
  for (const pin of input.pins) includePoint(pin.x, pin.y);
  for (const part of input.parts) {
    if (part.pins.length === 0) {
      includePoint(part.minX, part.minY);
      includePoint(part.maxX, part.maxY);
    }
  }

  if (!Number.isFinite(minX)) {
    minX = 0;
    minY = 0;
    maxX = 100;
    maxY = 80;
  }

  const boardW = Math.max(maxX - minX, 1);
  const boardH = Math.max(maxY - minY, 1);

  // Flag scattered pseudo-parts (e.g. mechanical shields, "..." or board-level pin groups)
  // and compute pitch-aware pin pad radii so dense BGA/QFN pins never overlap
  const defaultPad =
    input.units === 'mils' ? 8.5 : input.units === 'inch' ? 0.0085 : 0.24;
  const maxPad =
    input.units === 'mils' ? 22 : input.units === 'inch' ? 0.022 : 0.65;

  for (const part of input.parts) {
    const upperName = part.name.toUpperCase();
    if (
      upperName === '...' ||
      upperName === 'BOARD_PINS' ||
      upperName === 'NO_PART' ||
      upperName === 'UNCONNECTED' ||
      upperName === 'BOARD' ||
      part.width > boardW * 0.35 ||
      part.height > boardH * 0.35
    ) {
      part.isScattered = true;
    }

    if (part.pins.length > 1) {
      // Sample up to 60 pins to estimate minimum pin-to-pin pitch quickly
      const sample = part.pins.length > 60 ? part.pins.slice(0, 60) : part.pins;
      let minD2 = Number.POSITIVE_INFINITY;
      for (let i = 0; i < sample.length; i++) {
        for (let j = i + 1; j < sample.length; j++) {
          const dx = sample[i].x - sample[j].x;
          const dy = sample[i].y - sample[j].y;
          const d2 = dx * dx + dy * dy;
          if (d2 > 1e-6 && d2 < minD2) minD2 = d2;
        }
      }
      const minPitch = Number.isFinite(minD2) ? Math.sqrt(minD2) : defaultPad * 3;
      const pitchPad = Math.min(Math.max(minPitch * 0.34, defaultPad * 0.35), maxPad);
      for (const pin of part.pins) {
        const needsDefault =
          pin.radius === undefined || (input.units === 'mils' && pin.radius < 1);
        if (needsDefault) {
          pin.radius = pitchPad;
        } else {
          pin.radius = Math.min(pin.radius!, minPitch * 0.42);
        }
      }
    } else if (part.pins.length === 1) {
      const p = part.pins[0];
      const needsDefault = p.radius === undefined || (input.units === 'mils' && p.radius < 1);
      if (needsDefault) {
        p.radius = defaultPad * 1.15;
      }
    }
  }

  // Synthesize bounding outline if file lacked explicit board outline
  let outline = input.outline;
  if (outline.length < 3) {
    const pad = Math.max((maxX - minX) * 0.04, 2);
    outline = [
      { x: minX - pad, y: minY - pad },
      { x: maxX + pad, y: minY - pad },
      { x: maxX + pad, y: maxY + pad },
      { x: minX - pad, y: maxY + pad },
      { x: minX - pad, y: minY - pad },
    ];
    minX -= pad;
    minY -= pad;
    maxX += pad;
    maxY += pad;
  }

  return {
    id: input.id,
    name: input.name,
    format: input.format,
    units: input.units ?? 'mm',
    outline,
    cutouts: input.cutouts ?? [],
    parts: input.parts,
    pins: input.pins,
    nets,
    traces: input.traces ?? [],
    bounds: {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(maxX - minX, 1),
      height: Math.max(maxY - minY, 1),
    },
    warnings: input.warnings ?? [],
    rawMetadata: input.rawMetadata,
  };
}

/**
 * Computes a Minimum Spanning Tree (Prim's algorithm) connecting all pins on a net
 * for FlexBV-style "Mycelium" net trace visualization without O(N^2) visual clutter.
 */
export function computeMyceliumSegments(pins: PCBPin[]): Array<{ from: PCBPin; to: PCBPin }> {
  if (pins.length < 2) return [];
  // Cap very large nets like GND at 350 nearest pins to keep rendering instant
  const capped = pins.length > 350 ? pins.slice(0, 350) : pins;
  const n = capped.length;
  const visited = new Uint8Array(n);
  const minDist = new Float64Array(n).fill(Number.POSITIVE_INFINITY);
  const parent = new Int32Array(n).fill(-1);

  visited[0] = 1;
  for (let i = 1; i < n; i++) {
    const dx = capped[i].x - capped[0].x;
    const dy = capped[i].y - capped[0].y;
    minDist[i] = dx * dx + dy * dy;
    parent[i] = 0;
  }

  const segments: Array<{ from: PCBPin; to: PCBPin }> = [];

  for (let step = 1; step < n; step++) {
    let bestIdx = -1;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < n; i++) {
      if (!visited[i] && minDist[i] < bestDist) {
        bestDist = minDist[i];
        bestIdx = i;
      }
    }
    if (bestIdx === -1) break;
    visited[bestIdx] = 1;
    if (parent[bestIdx] !== -1) {
      segments.push({ from: capped[parent[bestIdx]], to: capped[bestIdx] });
    }
    const bx = capped[bestIdx].x;
    const by = capped[bestIdx].y;
    for (let i = 0; i < n; i++) {
      if (!visited[i]) {
        const dx = capped[i].x - bx;
        const dy = capped[i].y - by;
        const d2 = dx * dx + dy * dy;
        if (d2 < minDist[i]) {
          minDist[i] = d2;
          parent[i] = bestIdx;
        }
      }
    }
  }

  return segments;
}

export function findPinAt(
  board: PCBBoard,
  wx: number,
  wy: number,
  visibleSide: 'TOP' | 'BOTTOM' | 'ALL',
  hitRadius: number,
): PCBPin | null {
  let closest: PCBPin | null = null;
  let closestD2 = hitRadius * hitRadius;

  for (const pin of board.pins) {
    if (visibleSide !== 'ALL' && pin.side !== 'BOTH' && pin.side !== visibleSide) {
      continue;
    }
    const dx = pin.x - wx;
    const dy = pin.y - wy;
    const d2 = dx * dx + dy * dy;
    const r = Math.max(pin.radius ?? hitRadius, hitRadius);
    if (d2 <= r * r && d2 <= closestD2) {
      closest = pin;
      closestD2 = d2;
    }
  }
  return closest;
}

export function findPartAt(
  board: PCBBoard,
  wx: number,
  wy: number,
  visibleSide: 'TOP' | 'BOTTOM' | 'ALL',
): PCBPart | null {
  let best: PCBPart | null = null;
  let bestArea = Number.POSITIVE_INFINITY;

  for (const part of board.parts) {
    if (part.isScattered) continue;
    if (visibleSide !== 'ALL' && part.side !== 'BOTH' && part.side !== visibleSide) {
      continue;
    }
    if (wx >= part.minX && wx <= part.maxX && wy >= part.minY && wy <= part.maxY) {
      const area = part.width * part.height;
      if (area < bestArea) {
        bestArea = area;
        best = part;
      }
    }
  }
  return best;
}
