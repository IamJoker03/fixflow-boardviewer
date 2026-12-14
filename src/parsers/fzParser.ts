import { unzlibSync } from 'fflate';
import { BoardSide, PCBBoard, PCBPart, PCBPin, Point2D } from '../types/board';
import { buildPCBBoard } from '../utils/geometry';

/**
 * RC6-32/20 block decryption used by Asus/Quanta .fz files.
 * The key schedule S has 44 32-bit unsigned words (provided by user configuration).
 */
export function decryptRc6Buffer(data: Uint8Array, sKey: Uint32Array): Uint8Array {
  if (sKey.length < 44) {
    throw new Error('FZKey must contain 44 32-bit unsigned integers.');
  }

  const out = new Uint8Array(data.length);
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const outView = new DataView(out.buffer);
  const rotl = (v: number, s: number) => ((v << (s & 31)) | (v >>> (32 - (s & 31)))) >>> 0;
  const rotr = (v: number, s: number) => ((v >>> (s & 31)) | (v << (32 - (s & 31)))) >>> 0;

  const blockCount = Math.floor(data.length / 16);
  for (let b = 0; b < blockCount; b++) {
    const off = b * 16;
    let A = view.getUint32(off, true);
    let B = view.getUint32(off + 4, true);
    let C = view.getUint32(off + 8, true);
    let D = view.getUint32(off + 12, true);

    C = (C - sKey[43]) >>> 0;
    A = (A - sKey[42]) >>> 0;

    for (let r = 20; r >= 1; r--) {
      const prevA = D;
      const prevB = A;
      const prevC = B;
      const prevD = C;
      A = prevA;
      B = prevB;
      C = prevC;
      D = prevD;

      const t = rotl(Math.imul(B, (2 * B + 1) >>> 0) >>> 0, 5);
      const u = rotl(Math.imul(D, (2 * D + 1) >>> 0) >>> 0, 5);
      C = (rotr((C - sKey[2 * r + 1]) >>> 0, t) ^ u) >>> 0;
      A = (rotr((A - sKey[2 * r]) >>> 0, u) ^ t) >>> 0;
    }

    D = (D - sKey[1]) >>> 0;
    B = (B - sKey[0]) >>> 0;

    outView.setUint32(off, A, true);
    outView.setUint32(off + 4, B, true);
    outView.setUint32(off + 8, C, true);
    outView.setUint32(off + 12, D, true);
  }

  for (let i = blockCount * 16; i < data.length; i++) {
    out[i] = data[i];
  }

  return out;
}

export function parseFzKeyString(rawKey: string): Uint32Array | null {
  const parts = rawKey
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (parts.length < 44) return null;
  const arr = new Uint32Array(44);
  for (let i = 0; i < 44; i++) {
    const val = parts[i].startsWith('0x') || parts[i].startsWith('0X')
      ? parseInt(parts[i], 16)
      : parseInt(parts[i], 10);
    if (!Number.isFinite(val)) return null;
    arr[i] = val >>> 0;
  }
  return arr;
}

function tryDecompressZlib(bytes: Uint8Array): string | null {
  try {
    const inflated = unzlibSync(bytes);
    return new TextDecoder('utf-8', { fatal: false }).decode(inflated);
  } catch {
    return null;
  }
}

export function parseFzBytes(fileName: string, bytes: Uint8Array, fzKey?: string): PCBBoard {
  let decodedText: string | null = null;

  // 1. Check if already plaintext !-delimited
  const headText = new TextDecoder('utf-8', { fatal: false }).decode(bytes.slice(0, 256));
  if (headText.includes('!') && (headText.includes('PART') || headText.includes('PIN') || headText.includes('UNIT'))) {
    decodedText = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }

  // 2. Check direct zlib stream (e.g. decrypted .fz)
  if (!decodedText && bytes.length >= 2 && bytes[0] === 0x78) {
    decodedText = tryDecompressZlib(bytes);
  }

  // 3. Try RC6 decrypt + zlib if user supplied an FZKey
  if (!decodedText && fzKey) {
    const keyWords = parseFzKeyString(fzKey);
    if (!keyWords) {
      throw new Error('Invalid FZKey format. Expected 44 comma/space-separated 32-bit integers (decimal or 0x hex).');
    }
    const decrypted = decryptRc6Buffer(bytes, keyWords);
    decodedText = tryDecompressZlib(decrypted);
    if (!decodedText) {
      const decHead = new TextDecoder('utf-8', { fatal: false }).decode(decrypted.slice(0, 256));
      if (decHead.includes('!')) {
        decodedText = new TextDecoder('utf-8', { fatal: false }).decode(decrypted);
      }
    }
  }

  if (!decodedText) {
    throw new Error(
      'This .fz file is RC6-encrypted. Enter your 44-word FZKey in Settings (FZKey) to decrypt and open it locally.',
    );
  }

  return parseFzText(fileName, decodedText);
}

export function parseFzText(fileName: string, text: string): PCBBoard {
  const lines = text.split(/\r?\n/);
  const outline: Point2D[] = [];
  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const warnings: string[] = [];

  type Section = 'NONE' | 'PARTS' | 'PINS' | 'OUTLINE' | 'DESCR';
  let section: Section = 'NONE';
  let units: 'mm' | 'mils' = 'mm';
  let pinSeq = 1;

  const parseSide = (val?: string): BoardSide => {
    const s = (val ?? '').trim().toUpperCase();
    if (s === 'B' || s === 'BOT' || s === 'BOTTOM' || s === '2' || s === 'S') return 'BOTTOM';
    if (s === 'BOTH' || s === '3') return 'BOTH';
    return 'TOP';
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    if (line.startsWith('UNIT!')) {
      if (line.toUpperCase().includes('MIL') || line.toUpperCase().includes('INCH')) {
        units = 'mils';
      }
      continue;
    }

    // Section markers in !-delimited Asus .fz text
    const upper = line.toUpperCase();
    if (upper.startsWith('PARTS!') || upper === 'PARTS') {
      section = 'PARTS';
      continue;
    }
    if (upper.startsWith('PINS!') || upper === 'PINS') {
      section = 'PINS';
      continue;
    }
    if (upper.startsWith('OUTLINE!') || upper === 'OUTLINE' || upper.startsWith('BOARD!')) {
      section = 'OUTLINE';
      continue;
    }
    if (upper.startsWith('DESCR!') || upper === 'DESCR') {
      section = 'DESCR';
      continue;
    }

    const cols = line.split('!').map((c) => c.trim());

    if (section === 'OUTLINE' || cols[0]?.toUpperCase() === 'L' || cols[0]?.toUpperCase() === 'ARC') {
      // L!x1!y1!x2!y2 or x!y
      if (cols[0]?.toUpperCase() === 'L' && cols.length >= 5) {
        const x1 = parseFloat(cols[1]);
        const y1 = parseFloat(cols[2]);
        const x2 = parseFloat(cols[3]);
        const y2 = parseFloat(cols[4]);
        if ([x1, y1, x2, y2].every(Number.isFinite)) {
          if (outline.length === 0) outline.push({ x: x1, y: y1 });
          outline.push({ x: x2, y: y2 });
        }
      } else if (cols.length >= 2) {
        const x = parseFloat(cols[0]);
        const y = parseFloat(cols[1]);
        if (Number.isFinite(x) && Number.isFinite(y)) outline.push({ x, y });
      }
      continue;
    }

    if (section === 'PARTS' || cols[0]?.toUpperCase() === 'C') {
      // C!PartName!Package!Side!x1!y1!x2!y2 or PartName!Package!Side!x1!y1!x2!y2
      const offset = cols[0]?.toUpperCase() === 'C' ? 1 : 0;
      const name = cols[offset];
      if (!name) continue;
      const pkg = cols[offset + 1] || undefined;
      const side = parseSide(cols[offset + 2]);
      const x1 = parseFloat(cols[offset + 3]);
      const y1 = parseFloat(cols[offset + 4]);
      const x2 = parseFloat(cols[offset + 5]);
      const y2 = parseFloat(cols[offset + 6]);
      const hasBox = [x1, y1, x2, y2].every(Number.isFinite);
      parts.push({
        name,
        packageName: pkg,
        side,
        x: hasBox ? (x1 + x2) / 2 : 0,
        y: hasBox ? (y1 + y2) / 2 : 0,
        width: hasBox ? Math.abs(x2 - x1) : 1,
        height: hasBox ? Math.abs(y2 - y1) : 1,
        minX: hasBox ? Math.min(x1, x2) : 0,
        minY: hasBox ? Math.min(y1, y2) : 0,
        maxX: hasBox ? Math.max(x1, x2) : 1,
        maxY: hasBox ? Math.max(y1, y2) : 1,
        pins: [],
      });
      continue;
    }

    if (section === 'PINS' || cols[0]?.toUpperCase() === 'P' || cols.length >= 6) {
      // Format: Net!Part!Pin!X!Y!Radius[!Side] or Part!Pin!X!Y!Net[!Radius][!Side]
      const offset = cols[0]?.toUpperCase() === 'P' ? 1 : 0;
      if (cols.length - offset >= 5) {
        const c0 = cols[offset];
        const c1 = cols[offset + 1];
        const c2 = cols[offset + 2];
        const c3 = parseFloat(cols[offset + 3]);
        const c4 = parseFloat(cols[offset + 4]);

        if (Number.isFinite(c3) && Number.isFinite(c4)) {
          // Net!Part!Pin!X!Y!Radius
          const net = c0 || 'NC';
          const partName = c1 || 'BOARD';
          const pinNumber = c2 || String(pinSeq);
          const radius = parseFloat(cols[offset + 5]);
          const side = parseSide(cols[offset + 6]);
          if (!parts.some((p) => p.name === partName)) {
            parts.push({
              name: partName,
              side,
              x: c3,
              y: c4,
              width: 1,
              height: 1,
              minX: c3 - 0.5,
              minY: c4 - 0.5,
              maxX: c3 + 0.5,
              maxY: c4 + 0.5,
              pins: [],
            });
          }
          pins.push({
            id: `${partName}.${pinNumber}#${pinSeq++}`,
            partName,
            pinNumber,
            x: c3,
            y: c4,
            side,
            net,
            radius: Number.isFinite(radius) && radius > 0 ? radius : 0.3,
          });
        } else {
          // Part!Pin!X!Y!Net!Radius
          const x = parseFloat(c2);
          const y = parseFloat(cols[offset + 3]);
          if (Number.isFinite(x) && Number.isFinite(y)) {
            const partName = c0 || 'BOARD';
            const pinNumber = c1 || String(pinSeq);
            const net = cols[offset + 4] || 'NC';
            const radius = parseFloat(cols[offset + 5]);
            const side = parseSide(cols[offset + 6]);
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
              radius: Number.isFinite(radius) && radius > 0 ? radius : 0.3,
            });
          }
        }
      }
    }
  }

  return buildPCBBoard({
    id: `fz-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'FZ',
    units,
    outline,
    parts,
    pins,
    warnings,
  });
}
