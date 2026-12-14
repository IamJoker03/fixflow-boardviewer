import { BoardFormat, BoardSide, PCBBoard, PCBPart, PCBPin, Point2D } from '../types/board';
import { buildPCBBoard } from '../utils/geometry';

function normalizeSide(token?: string): BoardSide {
  if (!token) return 'TOP';
  const u = token.trim().toUpperCase();
  if (u === 'B' || u === 'BOT' || u === 'BOTTOM' || u === '2' || u === 'BACK') return 'BOTTOM';
  if (u === 'BOTH' || u === 'TH' || u === '3') return 'BOTH';
  return 'TOP';
}

/**
 * Parses BVR / BVRAW_FORMAT_3 (BVR3) and Honhan BDV (.bdv) / BV (.bv) files.
 */
export function parseBvrOrBdvText(fileName: string, text: string): PCBBoard {
  const lines = text.split(/\r?\n/);
  const head = lines.slice(0, 15).join('\n');

  if (head.includes('BVRAW_FORMAT_3') || head.includes('PART_NAME') || head.includes('OUTLINE_SEGMENTED')) {
    return parseBvr3(fileName, lines);
  }

  if (head.includes('<<') || fileName.toLowerCase().endsWith('.bdv')) {
    return parseBdv(fileName, lines);
  }

  return parseGenericBvr(fileName, lines);
}

function parseBvr3(fileName: string, lines: string[]): PCBBoard {
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const warnings: string[] = [];

  let currentPart: PCBPart | null = null;
  let inOutlineSegmented = false;
  let pinSeq = 1;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('BVRAW_FORMAT_3')) continue;

    if (line.startsWith('OUTLINE_SEGMENTED')) {
      inOutlineSegmented = true;
      continue;
    }

    if (inOutlineSegmented) {
      // Segment: x1 y1 x2 y2
      const nums = line.split(/\s+/).map(Number);
      if (nums.length >= 4 && nums.slice(0, 4).every(Number.isFinite)) {
        if (outline.length === 0) {
          outline.push({ x: nums[0], y: nums[1] });
        }
        outline.push({ x: nums[2], y: nums[3] });
        continue;
      } else if (nums.length >= 2 && nums.slice(0, 2).every(Number.isFinite)) {
        outline.push({ x: nums[0], y: nums[1] });
        continue;
      } else {
        inOutlineSegmented = false;
      }
    }

    if (line.startsWith('PART_NAME')) {
      const name = line.slice('PART_NAME'.length).trim();
      currentPart = {
        name: name || `PART_${parts.length + 1}`,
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
      parts.push(currentPart);
      continue;
    }

    if (line.startsWith('PART_SIDE') && currentPart) {
      currentPart.side = normalizeSide(line.slice('PART_SIDE'.length));
      continue;
    }

    if (line.startsWith('PART_ORIGIN') && currentPart) {
      const nums = line.slice('PART_ORIGIN'.length).trim().split(/\s+/).map(Number);
      if (nums.length >= 2 && Number.isFinite(nums[0]) && Number.isFinite(nums[1])) {
        currentPart.x = nums[0];
        currentPart.y = nums[1];
      }
      continue;
    }

    if (line.startsWith('PART_MOUNT') && currentPart) {
      if (line.toUpperCase().includes('SMD')) {
        // standard SMD
      }
      continue;
    }

    if (line.startsWith('PIN_ID') || line.startsWith('PIN_NUMBER') || line.startsWith('PIN_INFO')) {
      // Support both compact "PIN_INFO <num> <x> <y> <radius> <net>" and multi-line BVR3 blocks
      const rest = line.replace(/^(PIN_ID|PIN_NUMBER|PIN_INFO)\s*/, '').trim();
      const toks = rest.split(/\s+/);
      if (toks.length >= 4 && Number.isFinite(parseFloat(toks[1])) && Number.isFinite(parseFloat(toks[2]))) {
        const pinNumber = toks[0];
        const x = parseFloat(toks[1]);
        const y = parseFloat(toks[2]);
        const maybeRadius = parseFloat(toks[3]);
        const net = toks.length >= 5 ? toks[4] : Number.isFinite(maybeRadius) ? 'NC' : toks[3];
        const radius = toks.length >= 5 && Number.isFinite(maybeRadius) ? maybeRadius : 0.35;
        const partName = currentPart?.name ?? 'BOARD';
        pins.push({
          id: `${partName}.${pinNumber}#${pinSeq++}`,
          partName,
          pinNumber,
          x,
          y,
          side: currentPart?.side ?? 'TOP',
          net: net || 'NC',
          radius: Math.max(radius, 0.15),
        });
      }
      continue;
    }

    if (line.startsWith('PART_OUTLINE_RELATIVE') && currentPart) {
      const nums = line
        .slice('PART_OUTLINE_RELATIVE'.length)
        .trim()
        .split(/\s+/)
        .map(Number);
      if (nums.length >= 4 && nums.every(Number.isFinite)) {
        const ox = currentPart.x;
        const oy = currentPart.y;
        currentPart.outline = [
          { x: ox + nums[0], y: oy + nums[1] },
          { x: ox + nums[2], y: oy + nums[1] },
          { x: ox + nums[2], y: oy + nums[3] },
          { x: ox + nums[0], y: oy + nums[3] },
        ];
      }
    }
  }

  return buildPCBBoard({
    id: `bvr3-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'BVR3',
    units: 'mm',
    outline,
    parts,
    pins,
    warnings,
  });
}

function parseBdv(fileName: string, lines: string[]): PCBBoard {
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const warnings: string[] = [];

  type Section = 'NONE' | 'OUTLINE' | 'PART' | 'PIN';
  let section: Section = 'NONE';
  let currentPart: PCBPart | null = null;
  let pinSeq = 1;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('<<') && line.endsWith('>>')) {
      const tag = line.slice(2, -2).toUpperCase();
      if (tag.includes('OUTLINE') || tag.includes('BOARD')) section = 'OUTLINE';
      else if (tag.includes('PART')) section = 'PART';
      else if (tag.includes('PIN') || tag.includes('NET')) section = 'PIN';
      else section = 'NONE';
      continue;
    }

    const toks = line.split(/[\s,;]+/).filter(Boolean);
    if (section === 'OUTLINE') {
      const x = parseFloat(toks[0]);
      const y = parseFloat(toks[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) outline.push({ x, y });
    } else if (section === 'PART') {
      // <name> <side> [x y]
      const name = toks[0];
      const side = normalizeSide(toks[1]);
      currentPart = {
        name,
        side,
        x: parseFloat(toks[2]) || 0,
        y: parseFloat(toks[3]) || 0,
        width: 1,
        height: 1,
        minX: 0,
        minY: 0,
        maxX: 1,
        maxY: 1,
        pins: [],
      };
      parts.push(currentPart);
    } else if (section === 'PIN') {
      // Either <part> <pin> <x> <y> <net> [side] OR <pin> <x> <y> <net>
      if (toks.length >= 5 && Number.isFinite(parseFloat(toks[2])) && Number.isFinite(parseFloat(toks[3]))) {
        const partName = toks[0];
        const pinNumber = toks[1];
        const x = parseFloat(toks[2]);
        const y = parseFloat(toks[3]);
        const net = toks[4] || 'NC';
        const side = toks[5] ? normalizeSide(toks[5]) : 'TOP';
        if (!parts.some((p) => p.name === partName)) {
          parts.push({
            name: partName,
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
          });
        }
        pins.push({
          id: `${partName}.${pinNumber}#${pinSeq++}`,
          partName,
          pinNumber,
          x,
          y,
          side,
          net,
          radius: 0.35,
        });
      } else if (toks.length >= 4 && Number.isFinite(parseFloat(toks[1])) && Number.isFinite(parseFloat(toks[2]))) {
        const pinNumber = toks[0];
        const x = parseFloat(toks[1]);
        const y = parseFloat(toks[2]);
        const net = toks[3] || 'NC';
        const partName = currentPart?.name ?? 'BOARD';
        pins.push({
          id: `${partName}.${pinNumber}#${pinSeq++}`,
          partName,
          pinNumber,
          x,
          y,
          side: currentPart?.side ?? 'TOP',
          net,
          radius: 0.35,
        });
      }
    }
  }

  return buildPCBBoard({
    id: `bdv-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'BDV',
    units: 'mils',
    outline,
    parts,
    pins,
    warnings,
  });
}

function parseGenericBvr(fileName: string, lines: string[]): PCBBoard {
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const warnings: string[] = [];
  let pinSeq = 1;
  const format: BoardFormat = fileName.toLowerCase().endsWith('.bdv') ? 'BDV' : 'BVR';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const toks = line.split(/[\s,\t]+/).filter(Boolean);
    const kw = toks[0].toUpperCase();

    if (kw === 'O' || kw === 'OUTLINE') {
      const x = parseFloat(toks[1]);
      const y = parseFloat(toks[2]);
      if (Number.isFinite(x) && Number.isFinite(y)) outline.push({ x, y });
    } else if (kw === 'C' || kw === 'PART' || kw === 'COMP') {
      const name = toks[1] || `U${parts.length + 1}`;
      const side = normalizeSide(toks[2]);
      parts.push({
        name,
        side,
        x: parseFloat(toks[3]) || 0,
        y: parseFloat(toks[4]) || 0,
        width: 1,
        height: 1,
        minX: 0,
        minY: 0,
        maxX: 1,
        maxY: 1,
        pins: [],
      });
    } else if (kw === 'P' || kw === 'PIN') {
      // P <part> <pin> <x> <y> <net> [side]
      if (toks.length >= 6) {
        const partName = toks[1];
        const pinNumber = toks[2];
        const x = parseFloat(toks[3]);
        const y = parseFloat(toks[4]);
        const net = toks[5] || 'NC';
        const side = toks[6] ? normalizeSide(toks[6]) : 'TOP';
        if (Number.isFinite(x) && Number.isFinite(y)) {
          if (!parts.some((p) => p.name === partName)) {
            parts.push({
              name: partName,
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
            });
          }
          pins.push({
            id: `${partName}.${pinNumber}#${pinSeq++}`,
            partName,
            pinNumber,
            x,
            y,
            side,
            net,
            radius: 0.35,
          });
        }
      }
    }
  }

  return buildPCBBoard({
    id: `bvr-${fileName}-${Date.now()}`,
    name: fileName,
    format,
    units: 'mm',
    outline,
    parts,
    pins,
    warnings,
  });
}
