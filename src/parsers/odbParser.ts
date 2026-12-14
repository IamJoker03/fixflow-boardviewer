import { gunzipSync, unzipSync } from 'fflate';
import { BoardSide, PCBBoard, PCBPart, PCBPin, Point2D } from '../types/board';
import { buildPCBBoard } from '../utils/geometry';

interface ArchiveFileMap {
  [path: string]: Uint8Array;
}

/**
 * Pure TypeScript POSIX/USTAR tar parser for ODB++ .tgz / .tar.gz archives.
 */
export function extractTarFiles(tarBytes: Uint8Array): ArchiveFileMap {
  const files: ArchiveFileMap = {};
  let offset = 0;
  const decoder = new TextDecoder('utf-8');

  while (offset + 512 <= tarBytes.length) {
    const header = tarBytes.subarray(offset, offset + 512);
    // Check for empty block (end of archive)
    let isZero = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        isZero = false;
        break;
      }
    }
    if (isZero) break;

    const rawName = decoder.decode(header.subarray(0, 100)).replace(/\0.*$/, '').trim();
    const rawPrefix = decoder.decode(header.subarray(345, 500)).replace(/\0.*$/, '').trim();
    const fullPath = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;

    const sizeStr = decoder.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const size = parseInt(sizeStr || '0', 8) || 0;
    const typeFlag = header[156];

    offset += 512;
    if (size > 0 && offset + size <= tarBytes.length) {
      // Regular file ('0' or 0)
      if (typeFlag === 48 || typeFlag === 0) {
        const cleanPath = fullPath.replace(/^\.\//, '');
        files[cleanPath] = tarBytes.subarray(offset, offset + size);
      }
    }
    const paddedSize = Math.ceil(size / 512) * 512;
    offset += paddedSize;
  }

  return files;
}

function decodeArchive(bytes: Uint8Array): ArchiveFileMap {
  // GZIP magic: 0x1F 0x8B
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) {
    const tarBytes = gunzipSync(bytes);
    return extractTarFiles(tarBytes);
  }
  // ZIP magic: 'PK'
  if (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    return unzipSync(bytes);
  }
  // Raw TAR fallback
  return extractTarFiles(bytes);
}

function findArchiveEntry(files: ArchiveFileMap, suffix: string): string | null {
  const norm = suffix.toLowerCase();
  const keys = Object.keys(files);
  return keys.find((k) => k.toLowerCase().endsWith(norm)) ?? null;
}

function parseProfileOutline(text: string): Point2D[] {
  const outline: Point2D[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const toks = line.split(/\s+/);
    const kw = toks[0];
    if ((kw === 'OB' || kw === 'OS') && toks.length >= 3) {
      const x = parseFloat(toks[1]);
      const y = parseFloat(toks[2]);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        outline.push({ x, y });
      }
    }
  }
  return outline;
}

function parseCompLayer(
  text: string,
  side: BoardSide,
  partsMap: Map<string, PCBPart>,
  pins: PCBPin[],
  pinSeqRef: { seq: number },
) {
  let currentPart: PCBPart | null = null;

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const toks = line.split(/\s+/);
    const kw = toks[0];

    // CMP <pkg_ref> <x> <y> <rot> <mirror> <comp_name> <part_name> ...
    if (kw === 'CMP' && toks.length >= 7) {
      const x = parseFloat(toks[2]);
      const y = parseFloat(toks[3]);
      const rot = parseFloat(toks[4]) || 0;
      const compName = toks[6];
      const partVal = toks[7]?.replace(/^;/, '') || undefined;
      if (compName && Number.isFinite(x) && Number.isFinite(y)) {
        let part = partsMap.get(compName);
        if (!part) {
          part = {
            name: compName,
            value: partVal,
            side,
            x,
            y,
            width: 1,
            height: 1,
            rotation: rot,
            minX: x - 0.5,
            minY: y - 0.5,
            maxX: x + 0.5,
            maxY: y + 0.5,
            pins: [],
          };
          partsMap.set(compName, part);
        }
        currentPart = part;
      }
    } else if (kw === 'TOP' && currentPart && toks.length >= 6) {
      // TOP <pin_num> <x> <y> <rot> <mirror> <net_num> <subnet_num> [pin_name]
      const pinNum = toks[1];
      const x = parseFloat(toks[2]);
      const y = parseFloat(toks[3]);
      const net = toks[8] || toks[6] || 'NC';
      if (Number.isFinite(x) && Number.isFinite(y)) {
        pins.push({
          id: `${currentPart.name}.${pinNum}#${pinSeqRef.seq++}`,
          partName: currentPart.name,
          pinNumber: pinNum,
          x,
          y,
          side,
          net,
          radius: 0.3,
        });
      }
    }
  }
}

function parseEdaData(
  text: string,
  partsMap: Map<string, PCBPart>,
  pins: PCBPin[],
  pinSeqRef: { seq: number },
) {
  const netNames: string[] = [];
  let currentNet = 'NC';
  let currentPartName = 'BOARD';
  let currentSide: BoardSide = 'TOP';

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const toks = line.split(/\s+/);
    const kw = toks[0];

    if (kw === 'NET' && toks[1]) {
      currentNet = toks[1];
      netNames.push(currentNet);
    } else if (kw === 'CMP' && toks.length >= 2) {
      currentPartName = toks[1];
      const x = parseFloat(toks[2]) || 0;
      const y = parseFloat(toks[3]) || 0;
      currentSide = (toks[4] || '').toUpperCase().startsWith('B') ? 'BOTTOM' : 'TOP';
      if (!partsMap.has(currentPartName)) {
        partsMap.set(currentPartName, {
          name: currentPartName,
          side: currentSide,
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
    } else if ((kw === 'PIN' || kw === 'SN') && toks.length >= 4) {
      // PIN <pin_num> <x> <y> [net] OR SN <comp> <pin> <net>
      if (kw === 'PIN') {
        const pinNum = toks[1];
        const x = parseFloat(toks[2]);
        const y = parseFloat(toks[3]);
        const net = toks[4] || currentNet || 'NC';
        if (Number.isFinite(x) && Number.isFinite(y)) {
          pins.push({
            id: `${currentPartName}.${pinNum}#${pinSeqRef.seq++}`,
            partName: currentPartName,
            pinNumber: pinNum,
            x,
            y,
            side: currentSide,
            net,
            radius: 0.3,
          });
        }
      }
    }
  }
}

export function parseOdbBytes(fileName: string, bytes: Uint8Array): PCBBoard {
  const files = decodeArchive(bytes);
  const keys = Object.keys(files);
  if (keys.length === 0) {
    throw new Error('Archive is empty or could not be extracted as ODB++ (.tgz / .zip).');
  }

  const decoder = new TextDecoder('utf-8', { fatal: false });
  const partsMap = new Map<string, PCBPart>();
  const pins: PCBPin[] = [];
  let outline: Point2D[] = [];
  const pinSeqRef = { seq: 1 };
  const warnings: string[] = [];

  const profileKey = findArchiveEntry(files, '/profile');
  if (profileKey) {
    outline = parseProfileOutline(decoder.decode(files[profileKey]));
  }

  const compTopKey = findArchiveEntry(files, '/comp_+_top/components');
  if (compTopKey) {
    parseCompLayer(decoder.decode(files[compTopKey]), 'TOP', partsMap, pins, pinSeqRef);
  }

  const compBotKey = findArchiveEntry(files, '/comp_+_bot/components');
  if (compBotKey) {
    parseCompLayer(decoder.decode(files[compBotKey]), 'BOTTOM', partsMap, pins, pinSeqRef);
  }

  const edaDataKey = findArchiveEntry(files, '/eda/data');
  if (edaDataKey && pins.length === 0) {
    parseEdaData(decoder.decode(files[edaDataKey]), partsMap, pins, pinSeqRef);
  }

  if (partsMap.size === 0 && pins.length === 0) {
    warnings.push('No ODB++ components found in standard comp_+_top / comp_+_bot / eda/data paths.');
  }

  return buildPCBBoard({
    id: `odb-${fileName}-${Date.now()}`,
    name: fileName,
    format: 'ODB++',
    units: 'inch',
    outline,
    parts: Array.from(partsMap.values()),
    pins,
    warnings,
  });
}
