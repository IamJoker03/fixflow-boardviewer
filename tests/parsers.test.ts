import { gzipSync, zlibSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { createDemoBoard } from '../src/demo/demoBoard';
import { parseBoardFile } from '../src/parsers';
import { exportProjectBundle } from '../src/store/diagnosticsStore';

function encodeLandrexBytes(plain: string): Uint8Array {
  const raw = new TextEncoder().encode(plain);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) {
    const b = raw[i];
    if (b === 0x0d || b === 0x0a) {
      out[i] = b;
    } else {
      // Inverse of (((b >> 6) | (b << 2)) ^ 0xff) & 0xff
      const inv = (b ^ 0xff) & 0xff;
      out[i] = ((inv >> 2) | (inv << 6)) & 0xff;
    }
  }
  return out;
}

function buildTarEntry(name: string, content: string): Uint8Array {
  const data = new TextEncoder().encode(content);
  const blockSize = 512;
  const dataBlocks = Math.ceil(data.length / blockSize) * blockSize;
  const buf = new Uint8Array(blockSize + dataBlocks);
  const enc = new TextEncoder();
  buf.set(enc.encode(name).subarray(0, 100), 0);
  buf.set(enc.encode('0000644\0'), 100);
  buf.set(enc.encode('0000000\0'), 108);
  buf.set(enc.encode('0000000\0'), 116);
  buf.set(enc.encode(data.length.toString(8).padStart(11, '0') + '\0'), 124);
  buf.set(enc.encode('00000000000\0'), 136);
  buf.fill(32, 148, 156);
  buf[156] = 48; // '0' regular file
  let sum = 0;
  for (let i = 0; i < 512; i++) sum += buf[i];
  buf.set(enc.encode(sum.toString(8).padStart(6, '0') + '\0 '), 148);
  buf.set(data, 512);
  return buf;
}

function encryptRc6BlockTest(plain: Uint8Array, sKey: Uint32Array): Uint8Array {
  const out = new Uint8Array(plain.length);
  out.set(plain);
  const view = new DataView(out.buffer);
  const rotl = (v: number, s: number) => ((v << (s & 31)) | (v >>> (32 - (s & 31)))) >>> 0;
  const blocks = Math.floor(out.length / 16);
  for (let b = 0; b < blocks; b++) {
    const off = b * 16;
    let A = view.getUint32(off, true);
    let B = view.getUint32(off + 4, true);
    let C = view.getUint32(off + 8, true);
    let D = view.getUint32(off + 12, true);
    B = (B + sKey[0]) >>> 0;
    D = (D + sKey[1]) >>> 0;
    for (let r = 1; r <= 20; r++) {
      const t = rotl(Math.imul(B, (2 * B + 1) >>> 0) >>> 0, 5);
      const u = rotl(Math.imul(D, (2 * D + 1) >>> 0) >>> 0, 5);
      A = (rotl((A ^ t) >>> 0, u) + sKey[2 * r]) >>> 0;
      C = (rotl((C ^ u) >>> 0, t) + sKey[2 * r + 1]) >>> 0;
      const tmp = A;
      A = B;
      B = C;
      C = D;
      D = tmp;
    }
    A = (A + sKey[42]) >>> 0;
    C = (C + sKey[43]) >>> 0;
    view.setUint32(off, A, true);
    view.setUint32(off + 4, B, true);
    view.setUint32(off + 8, C, true);
    view.setUint32(off + 12, D, true);
  }
  return out;
}

describe('Boardview Format Parsers', () => {
  it('decodes and parses obfuscated Landrex .brd (0x23 0xe2 0x63 0x28)', () => {
    const brdPlain = [
      'str_length: 120',
      'var_data:',
      '4 2 3 0',
      'Format:',
      '0 0',
      '50 0',
      '50 40',
      '0 40',
      'Parts:',
      'U1 1 2',
      'R1 2 3',
      'Pins:',
      '10 10 1 1 PPBUS_G3H 1',
      '12 10 2 1 GND 2',
      '20 25 3 2 PPBUS_G3H 1',
    ].join('\n');

    const encoded = encodeLandrexBytes(brdPlain);
    expect(encoded[0]).toBe(0x23);
    expect(encoded[1]).toBe(0xe2);
    expect(encoded[2]).toBe(0x63);
    expect(encoded[3]).toBe(0x28);

    const { board } = parseBoardFile('test_logic.brd', encoded);
    expect(board.format).toBe('BRD');
    expect(board.parts.map((p) => p.name)).toEqual(['U1', 'R1']);
    expect(board.pins).toHaveLength(3);
    expect(board.nets.get('PPBUS_G3H')?.pins).toHaveLength(2);
  });

  it('parses BVR3 / BVRAW_FORMAT_3 files', () => {
    const bvr3 = [
      'BVRAW_FORMAT_3',
      'PART_NAME U100',
      'PART_SIDE T',
      'PART_ORIGIN 10 10',
      'PIN_INFO 1 9 10 0.3 PP3V3_S5',
      'PIN_INFO 2 11 10 0.3 GND',
      'OUTLINE_SEGMENTED',
      '0 0 40 0',
      '40 0 40 30',
      '40 30 0 30',
      '0 30 0 0',
    ].join('\n');

    const { board } = parseBoardFile('board.bvr', new TextEncoder().encode(bvr3));
    expect(board.format).toBe('BVR3');
    expect(board.parts).toHaveLength(1);
    expect(board.parts[0].name).toBe('U100');
    expect(board.pins).toHaveLength(2);
    expect(board.nets.get('PP3V3_S5')?.isPowerRail).toBe(true);
  });

  it('parses Honhan .bdv files', () => {
    const bdv = [
      '<<OUTLINE>>',
      '0 0',
      '80 0',
      '80 60',
      '0 60',
      '<<PART>>',
      'U500 TOP 20 20',
      '<<PIN>>',
      'U500 1 19 20 VCC_CORE TOP',
      'U500 2 21 20 GND TOP',
    ].join('\n');

    const { board } = parseBoardFile('honhan.bdv', new TextEncoder().encode(bdv));
    expect(board.format).toBe('BDV');
    expect(board.parts).toHaveLength(1);
    expect(board.pins).toHaveLength(2);
    expect(board.nets.get('VCC_CORE')?.pins).toHaveLength(1);
  });

  it('decrypts and parses RC6 + zlib .fz files when FZKey is supplied', () => {
    const fzPlain = [
      'UNIT!MM',
      'OUTLINE!',
      'L!0!0!60!0',
      'L!60!0!60!40',
      'PARTS!',
      'C!PU8000!QFN24!T!10!10!16!16',
      'PINS!',
      'P!+VCC_SA!PU8000!1!11!11!0.3!T',
      'P!GND!PU8000!2!15!15!0.3!T',
    ].join('\n');

    const compressed = zlibSync(new TextEncoder().encode(fzPlain));
    const paddedLen = Math.ceil(compressed.length / 16) * 16;
    const padded = new Uint8Array(paddedLen);
    padded.set(compressed);

    const keyWords = new Uint32Array(44);
    for (let i = 0; i < 44; i++) keyWords[i] = (0x9e3779b9 + i * 17) >>> 0;
    const encrypted = encryptRc6BlockTest(padded, keyWords);
    const keyStr = Array.from(keyWords)
      .map((w) => `0x${w.toString(16)}`)
      .join(', ');

    expect(() => parseBoardFile('asus.fz', encrypted)).toThrow(/FZKey/i);

    const { board } = parseBoardFile('asus.fz', encrypted, { fzKey: keyStr });
    expect(board.format).toBe('FZ');
    expect(board.parts.map((p) => p.name)).toContain('PU8000');
    expect(board.nets.get('+VCC_SA')?.isPowerRail).toBe(true);
  });

  it('parses GenCAD 1.4 (.cad) files with shapes, components, and signals', () => {
    const gencad = [
      '$HEADER',
      'GENCAD 1.4',
      'UNITS MM',
      '$ENDHEADER',
      '$BOARD',
      'LINE 0 0 50 0',
      'LINE 50 0 50 50',
      'LINE 50 50 0 50',
      'LINE 0 50 0 0',
      '$ENDBOARD',
      '$SHAPES',
      'SHAPE R0805',
      'PIN 1 PAD1 -1 0',
      'PIN 2 PAD1 1 0',
      '$ENDSHAPES',
      '$COMPONENTS',
      'COMPONENT R10',
      'PLACE 20 25',
      'LAYER TOP',
      'ROTATION 0',
      'SHAPE R0805',
      '$ENDCOMPONENTS',
      '$SIGNALS',
      'SIGNAL PP3V3_G3H',
      'NODE R10 1',
      'SIGNAL GND',
      'NODE R10 2',
      '$ENDSIGNALS',
    ].join('\n');

    const { board } = parseBoardFile('board.cad', new TextEncoder().encode(gencad));
    expect(board.format).toBe('GENCAD');
    expect(board.parts).toHaveLength(1);
    expect(board.pins).toHaveLength(2);
    expect(board.pins[0].x).toBeCloseTo(19);
    expect(board.pins[1].x).toBeCloseTo(21);
    expect(board.nets.get('PP3V3_G3H')?.pins).toHaveLength(1);
  });

  it('parses Fabmaster (.asc) files', () => {
    const fab = [
      'A!REFDES!COMP_PACKAGE!SYM_X!SYM_Y!SYM_MIRROR!',
      'S!U10!QFN!30!40!NO!',
      'A!NET_NAME!REFDES!PIN_NUMBER!PIN_X!PIN_Y!MIRROR!',
      'S!PP5V_S5!U10!1!29!40!NO!',
      'S!GND!U10!2!31!40!NO!',
    ].join('\n');

    const { board } = parseBoardFile('fab.asc', new TextEncoder().encode(fab));
    expect(board.format).toBe('FABMASTER');
    expect(board.parts[0].name).toBe('U10');
    expect(board.nets.get('PP5V_S5')?.pins).toHaveLength(1);
  });

  it('parses ODB++ .tgz archive', () => {
    const e1 = buildTarEntry('job/steps/pcb/profile', 'OB 0 0\nOS 4 0\nOS 4 3\nOS 0 3\nOS 0 0\n');
    const e2 = buildTarEntry(
      'job/steps/pcb/layers/comp_+_top/components',
      'CMP 0 2.0 1.5 0 N U900 ;PMIC\nTOP 1 1.8 1.5 0 N 0 0 VBUS_5V\nTOP 2 2.2 1.5 0 N 1 0 GND\n',
    );
    const eof = new Uint8Array(1024);
    const tar = new Uint8Array(e1.length + e2.length + eof.length);
    tar.set(e1, 0);
    tar.set(e2, e1.length);
    tar.set(eof, e1.length + e2.length);
    const tgz = gzipSync(tar);

    const { board } = parseBoardFile('sample_odb.tgz', tgz);
    expect(board.format).toBe('ODB++');
    expect(board.parts.map((p) => p.name)).toContain('U900');
    expect(board.nets.get('VBUS_5V')?.pins).toHaveLength(1);
  });

  it('exports and re-imports .ffbv project bundle with diagnostics', () => {
    const demo = createDemoBoard();
    const json = exportProjectBundle(demo.board, demo.diagnostics);
    const { board, bundle } = parseBoardFile('demo.ffbv', new TextEncoder().encode(json));

    expect(board.parts.length).toBe(demo.board.parts.length);
    expect(bundle?.diagnostics.repairLogs.length).toBe(demo.diagnostics.repairLogs.length);
    expect(bundle?.diagnostics.measurements['F7000.2']?.diodeMode).toBe('0.415V');
  });
});
