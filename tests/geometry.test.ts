import { describe, expect, it } from 'vitest';
import { createDemoBoard } from '../src/demo/demoBoard';
import {
  computeMyceliumSegments,
  findPartAt,
  findPinAt,
  isGroundNet,
  isNoConnectNet,
  isPowerRailNet,
} from '../src/utils/geometry';

describe('Geometry, Net Classification, and Demo Board', () => {
  it('classifies ground, NC, and power rail nets accurately', () => {
    expect(isGroundNet('GND')).toBe(true);
    expect(isGroundNet('AGND')).toBe(true);
    expect(isNoConnectNet('NC')).toBe(true);
    expect(isPowerRailNet('PPBUS_G3H')).toBe(true);
    expect(isPowerRailNet('+3V3_S5')).toBe(true);
    expect(isPowerRailNet('GND')).toBe(false);
  });

  it('computes MST mycelium segments connecting all pins on a net', () => {
    const demo = createDemoBoard();
    const ppbus = demo.board.nets.get('PPBUS_G3H');
    expect(ppbus).toBeDefined();
    const segs = computeMyceliumSegments(ppbus!.pins);
    expect(segs.length).toBe(ppbus!.pins.length - 1);
  });

  it('performs hit testing for pins and parts by board side', () => {
    const demo = createDemoBoard();
    // C7050 is on BOTTOM at (66.6, 44)
    const pinBot = findPinAt(demo.board, 66.6, 44, 'BOTTOM', 0.8);
    expect(pinBot?.partName).toBe('C7050');
    expect(findPinAt(demo.board, 66.6, 44, 'TOP', 0.8)).toBeNull();

    const partTop = findPartAt(demo.board, 42, 44, 'TOP');
    expect(partTop?.name).toBe('U7000');
  });

  it('generates a valid multi-page demo PDF schematic', () => {
    const demo = createDemoBoard();
    const pdfStr = new TextDecoder().decode(demo.pdfBytes);
    expect(pdfStr.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfStr.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(pdfStr).toContain('U7000');
    expect(pdfStr).toContain('U3200');
    expect(pdfStr).toContain('PPBUS_G3H');
  });
});
