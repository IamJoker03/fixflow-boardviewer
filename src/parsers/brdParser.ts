import { BoardSide, PCBBoard, PCBPart, PCBPin, Point2D } from '../types/board';
import { buildPCBBoard } from '../utils/geometry';

function isEncodedBrd(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 4 &&
    bytes[0] === 0x23 &&
    bytes[1] === 0xe2 &&
    bytes[2] === 0x63 &&
    bytes[3] === 0x28
  );
}

/**
 * Decodes Landrex / TestLink obfuscated .brd files (magic 0x23 0xE2 0x63 0x28).
 * Formula: ~((b >> 6) | (b << 2)) & 0xFF, keeping \r and \n when already newline markers or after decode.
 */
export function decodeLandrexBrd(bytes: Uint8Array): string {
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if (b === 0x0d || b === 0x0a) {
      out[i] = b;
    } else {
      out[i] = (((b >> 6) | (b << 2)) ^ 0xff) & 0xff;
    }
  }
  return new TextDecoder('utf-8', { fatal: false }).decode(out);
}

function parseSide(token: string | undefined): BoardSide {
  if (!token) return 'TOP';
  const raw = token.trim().toUpperCase();
  if (raw === 'B' || raw === 'BOT' || raw === 'BOTTOM' || raw === 'S2') return 'BOTTOM';
  if (raw === 'BOTH' || raw === 'TH' || raw === 'THROUGH') return 'BOTH';
  if (raw === 'T' || raw === 'TOP' || raw === 'S1') return 'TOP';

  const num = parseInt(raw, 10);
  if (Number.isFinite(num)) {
    // Landrex / TestLink type flags:
    // 0 / 3 / 12 -> mounting/through-hole (BOTH), 1 / 4 / 5 -> TOP, 2 / 8 / 9 / 10 -> BOTTOM
    if (num === 0 || num === 3 || num === 12) return 'BOTH';
    if (num === 2 || num === 8 || num === 9 || num === 10 || (num & 0x0c) === 0x08) return 'BOTTOM';
    if (num === 1 || num === 4 || num === 5 || (num & 0x0c) === 0x04) return 'TOP';
  }
  return 'TOP';
}

export function parseBrdText(fileName: string, text: string): PCBBoard {
  const lines = text.split(/\r?\n/);
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const warnings: string[] = [];
  const rawMetadata: Record<string, string> = {};

  // Detect BRD2 format (usually has "BRDF" / "BRD2" or "PART " / "PIN " / "NAIL ")
  const trimmedHead = lines.slice(0, 20).join('\n');
  const isBrd2 =
    /\bBRD2\b/i.test(trimmedHead) ||
    (/^\s*Format\b/im.test(trimmedHead) && /^\s*Parts\b/im.test(trimmedHead)) ||
    /^\s*(PART|PIN|OUTLINE)\s+/m.test(trimmedHead);

  if (isBrd2 && !trimmedHead.includes('str_length:')) {
    return parseBrd2(fileName, lines);
  }

  // Classic Landrex / TestLink .brd section parser
  type Section = 'NONE' | 'VAR_DATA' | 'FORMAT' | 'PARTS' | 'PINS' | 'NAILS' | 'OUTLINE';
  let section: Section = 'NONE';
  let numFormat = 0;
  let numParts = 0;
  let numPins = 0;
  let numNails = 0;

  // Map 1-based part index (from TestLink Pins table) -> PCBPart
  const partByIndex = new Map<number, PCBPart>();
  const partPinCounts = new Map<string, number>();
  let partCounter = 1;
  let pinCounter = 1;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('str_length:')) {
      rawMetadata['str_length'] = line.split(':')[1]?.trim() ?? '';
      continue;
    }
    if (line.startsWith('var_data:')) {
      section = 'VAR_DATA';
      continue;
    }
    if (/^Format:?$/i.test(line)) {
      section = 'FORMAT';
      continue;
    }
    if (/^Parts:?$/i.test(line)) {
      section = 'PARTS';
      continue;
    }
    if (/^Pins:?$/i.test(line)) {
      section = 'PINS';
      continue;
    }
    if (/^Nails:?$/i.test(line)) {
      section = 'NAILS';
      continue;
    }
    if (/^Outline:?$/i.test(line)) {
      section = 'OUTLINE';
      continue;
    }

    const tokens = line.split(/\s+/);

    if (section === 'VAR_DATA') {
      if (tokens.length >= 4 && /^\d+$/.test(tokens[0])) {
        numFormat = parseInt(tokens[0], 10);
        numParts = parseInt(tokens[1], 10);
        numPins = parseInt(tokens[2], 10);
        numNails = parseInt(tokens[3], 10);
        rawMetadata['counts'] = `${numFormat}/${numParts}/${numPins}/${numNails}`;
      }
      continue;
    }

    if (section === 'FORMAT') {
      if (tokens.length >= 2) {
        const x = parseFloat(tokens[0]);
        const y = parseFloat(tokens[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          outline.push({ x, y });
        }
      }
      continue;
    }

    if (section === 'OUTLINE') {
      if (tokens.length >= 2) {
        const x = parseFloat(tokens[0]);
        const y = parseFloat(tokens[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) {
          outline.push({ x, y });
        }
      }
      continue;
    }

    if (section === 'PARTS') {
      // Standard TestLink part row: <name> <type/side> <end_of_pins> [extra]
      // Or <name> <x1> <y1> <x2> <y2> <end_of_pins> <side>
      const name = tokens[0];
      if (!name) continue;
      if (tokens.length >= 7 && Number.isFinite(parseFloat(tokens[1]))) {
        const x1 = parseFloat(tokens[1]);
        const y1 = parseFloat(tokens[2]);
        const x2 = parseFloat(tokens[3]);
        const y2 = parseFloat(tokens[4]);
        const side = parseSide(tokens[6]);
        const part: PCBPart = {
          name,
          side,
          x: (x1 + x2) / 2,
          y: (y1 + y2) / 2,
          width: Math.abs(x2 - x1),
          height: Math.abs(y2 - y1),
          minX: Math.min(x1, x2),
          minY: Math.min(y1, y2),
          maxX: Math.max(x1, x2),
          maxY: Math.max(y1, y2),
          pins: [],
        };
        parts.push(part);
        partByIndex.set(partCounter++, part);
      } else {
        // TestLink compact row: <name> <layerFlag> <lastPinIdx>
        const layerToken = tokens[1];
        const side = parseSide(layerToken);
        const part: PCBPart = {
          name,
          side,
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
        parts.push(part);
        partByIndex.set(partCounter++, part);
      }
      continue;
    }

    if (section === 'PINS') {
      // Standard TestLink pin row: <x> <y> <probe> <partIdx> <net> [pinName]
      if (tokens.length >= 5) {
        const x = parseFloat(tokens[0]);
        const y = parseFloat(tokens[1]);
        const probe = parseInt(tokens[2], 10);
        const partIdx = parseInt(tokens[3], 10);
        const net = tokens[4] || 'NC';

        if (Number.isFinite(x) && Number.isFinite(y)) {
          const parent = partIdx > 0 ? partByIndex.get(partIdx) : undefined;
          const partName = parent ? parent.name : 'BOARD_PINS';
          const nextLocalNum = (partPinCounts.get(partName) ?? 0) + 1;
          partPinCounts.set(partName, nextLocalNum);
          const pinNum = tokens[5] || String(nextLocalNum);
          const side: BoardSide = parent ? parent.side : 'BOTH';
          pins.push({
            id: `${partName}.${pinNum}#${pinCounter}`,
            partName,
            pinNumber: pinNum,
            x,
            y,
            side,
            net,
            radius: 0.35,
            probe: Number.isFinite(probe) ? probe : undefined,
          });
          pinCounter++;
        }
      }
      continue;
    }

    if (section === 'NAILS') {
      // Nail / testpoint: <probe> <x> <y> <side> <net>
      if (tokens.length >= 5) {
        const probe = parseInt(tokens[0], 10);
        const x = parseFloat(tokens[1]);
        const y = parseFloat(tokens[2]);
        const side = parseSide(tokens[3]);
        const net = tokens[4] || 'NC';
        if (Number.isFinite(x) && Number.isFinite(y)) {
          const tpName = `TP${probe}`;
          let tpPart = parts.find((p) => p.name === tpName);
          if (!tpPart) {
            tpPart = {
              name: tpName,
              side,
              x,
              y,
              width: 0.7,
              height: 0.7,
              minX: x - 0.35,
              minY: y - 0.35,
              maxX: x + 0.35,
              maxY: y + 0.35,
              pins: [],
              isTestPoint: true,
            };
            parts.push(tpPart);
          }
          pins.push({
            id: `${tpName}.1#${pinCounter++}`,
            partName: tpName,
            pinNumber: '1',
            x,
            y,
            side,
            net,
            radius: 0.35,
            probe: Number.isFinite(probe) ? probe : undefined,
          });
        }
      }
    }
  }

  if (parts.length === 0 && pins.length === 0) {
    warnings.push('No parts or pins matched TestLink/BRD structure.');
  }

  return buildPCBBoard({
    id: `brd-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'BRD',
    units: 'mils',
    outline,
    parts,
    pins,
    warnings,
    rawMetadata,
  });
}

function parseBrd2(fileName: string, lines: string[]): PCBBoard {
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const warnings: string[] = [];

  let currentPart: PCBPart | null = null;
  let pinSeq = 1;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;
    const tokens = line.split(/\s+/);
    const kw = tokens[0].toUpperCase();

    if (kw === 'OUTLINE' || kw === 'POINT') {
      const x = parseFloat(tokens[1]);
      const y = parseFloat(tokens[2]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        outline.push({ x, y });
      }
    } else if (kw === 'PART') {
      // PART <name> <side> [x y w h]
      const name = tokens[1] || `PART_${parts.length + 1}`;
      const side = parseSide(tokens[2]);
      const x = tokens.length >= 4 ? parseFloat(tokens[3]) : 0;
      const y = tokens.length >= 5 ? parseFloat(tokens[4]) : 0;
      const w = tokens.length >= 6 ? parseFloat(tokens[5]) : 1;
      const h = tokens.length >= 7 ? parseFloat(tokens[6]) : 1;
      currentPart = {
        name,
        side,
        x: Number.isFinite(x) ? x : 0,
        y: Number.isFinite(y) ? y : 0,
        width: Number.isFinite(w) ? w : 1,
        height: Number.isFinite(h) ? h : 1,
        minX: 0,
        minY: 0,
        maxX: 1,
        maxY: 1,
        pins: [],
      };
      parts.push(currentPart);
    } else if (kw === 'PIN') {
      // PIN <pinNum> <x> <y> <net> [side] [partName]
      // or PIN <partName> <pinNum> <x> <y> <net> [side]
      let partName = currentPart?.name ?? 'BOARD';
      let pinNum = tokens[1] ?? String(pinSeq);
      let x = parseFloat(tokens[2]);
      let y = parseFloat(tokens[3]);
      let net = tokens[4] ?? 'NC';
      let side: BoardSide = currentPart?.side ?? 'TOP';

      if (!Number.isFinite(x) && tokens.length >= 5 && Number.isFinite(parseFloat(tokens[3]))) {
        partName = tokens[1];
        pinNum = tokens[2];
        x = parseFloat(tokens[3]);
        y = parseFloat(tokens[4]);
        net = tokens[5] ?? 'NC';
        if (tokens[6]) side = parseSide(tokens[6]);
      } else if (tokens[5]) {
        side = parseSide(tokens[5]);
      }

      if (Number.isFinite(x) && Number.isFinite(y)) {
        if (!parts.some((p) => p.name === partName)) {
          const autoPart: PCBPart = {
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
          };
          parts.push(autoPart);
          currentPart = autoPart;
        }
        pins.push({
          id: `${partName}.${pinNum}#${pinSeq++}`,
          partName,
          pinNumber: pinNum,
          x,
          y,
          side,
          net,
          radius: 0.35,
        });
      }
    } else if (/^\d+(\.\d+)?$/.test(tokens[0]) && tokens.length >= 2) {
      // Coordinate pair inside outline section
      const x = parseFloat(tokens[0]);
      const y = parseFloat(tokens[1]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        outline.push({ x, y });
      }
    }
  }

  return buildPCBBoard({
    id: `brd2-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'BRD2',
    units: 'mils',
    outline,
    parts,
    pins,
    warnings,
  });
}

export function parseBrdBytes(fileName: string, bytes: Uint8Array): PCBBoard {
  const text = isEncodedBrd(bytes)
    ? decodeLandrexBrd(bytes)
    : new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  return parseBrdText(fileName, text);
}
