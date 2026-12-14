import { FixFlowBundle, PCBBoard } from '../types/board';
import { buildPCBBoard } from '../utils/geometry';
import { parseBrdBytes } from './brdParser';
import { parseBvrOrBdvText } from './bvrParser';
import { parseFzBytes } from './fzParser';
import { parseGenCadOrFabmaster } from './gencadParser';
import { parseOdbBytes } from './odbParser';

export interface ParseOptions {
  fzKey?: string;
}

export interface ParsedResult {
  board: PCBBoard;
  bundle?: FixFlowBundle;
}

export function parseBoardFile(
  fileName: string,
  bytes: Uint8Array,
  options?: ParseOptions,
): ParsedResult {
  const lower = fileName.toLowerCase();

  // 1. FixFlow Bundle (.ffbv)
  if (lower.endsWith('.ffbv') || lower.endsWith('.json')) {
    const text = new TextDecoder('utf-8').decode(bytes);
    const parsed = JSON.parse(text) as FixFlowBundle;
    if (parsed.magic === 'FIXFLOW_BUNDLE_V1' && parsed.serializedBoard) {
      const sb = parsed.serializedBoard;
      const board = buildPCBBoard({
        id: sb.id,
        name: sb.name,
        format: sb.format,
        units: sb.units,
        outline: sb.outline,
        cutouts: sb.cutouts,
        parts: sb.parts,
        pins: sb.pins,
        traces: sb.traces,
        warnings: sb.warnings,
      });
      return { board, bundle: parsed };
    }
    throw new Error('JSON/FFBV file is not a valid FixFlow Project Bundle.');
  }

  // 2. ODB++ Archive (.tgz, .tar.gz, .zip, .odb)
  if (
    lower.endsWith('.tgz') ||
    lower.endsWith('.tar.gz') ||
    lower.endsWith('.zip') ||
    lower.endsWith('.odb') ||
    (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) ||
    (bytes.length >= 2 && bytes[0] === 0x50 && bytes[1] === 0x4b)
  ) {
    return { board: parseOdbBytes(fileName, bytes) };
  }

  // 3. Asus / Quanta .fz
  if (lower.endsWith('.fz')) {
    return { board: parseFzBytes(fileName, bytes, options?.fzKey) };
  }

  // 4. Encoded or Plaintext .brd / .brd2
  if (
    lower.endsWith('.brd') ||
    lower.endsWith('.brd2') ||
    (bytes.length >= 4 &&
      bytes[0] === 0x23 &&
      bytes[1] === 0xe2 &&
      bytes[2] === 0x63 &&
      bytes[3] === 0x28)
  ) {
    return { board: parseBrdBytes(fileName, bytes) };
  }

  const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  const head = text.slice(0, 800).toUpperCase();

  // 5. GenCAD / Fabmaster
  if (
    lower.endsWith('.cad') ||
    lower.endsWith('.gcd') ||
    lower.endsWith('.asc') ||
    lower.endsWith('.fat') ||
    head.includes('$HEADER') ||
    head.includes('$COMPONENTS') ||
    head.includes('A!REFDES!')
  ) {
    return { board: parseGenCadOrFabmaster(fileName, text) };
  }

  // 6. BVR / BVR3 / BV / BDV
  if (
    lower.endsWith('.bvr') ||
    lower.endsWith('.bv') ||
    lower.endsWith('.bdv') ||
    head.includes('BVRAW_FORMAT_3') ||
    head.includes('PART_NAME') ||
    head.includes('<<')
  ) {
    return { board: parseBvrOrBdvText(fileName, text) };
  }

  // Fallback heuristic
  if (text.includes('str_length:') || text.includes('Parts:')) {
    return { board: parseBrdBytes(fileName, bytes) };
  }
  return { board: parseBvrOrBdvText(fileName, text) };
}
