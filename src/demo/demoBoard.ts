import {
  BoardDiagnosticsRecord,
  PCBBoard,
  PCBPart,
  PCBPin,
  PCBTraceSegment,
} from '../types/board';
import { buildPCBBoard } from '../utils/geometry';
import { buildDemoSchematicPdf, pdfLine, pdfRect, pdfText } from '../utils/pdfGenerator';

export function createDemoBoard(): {
  board: PCBBoard;
  diagnostics: BoardDiagnosticsRecord;
  pdfBytes: Uint8Array;
  pdfName: string;
} {
  const outline = [
    { x: 0, y: 0 },
    { x: 110, y: 0 },
    { x: 110, y: 38 },
    { x: 94, y: 38 },
    { x: 94, y: 74 },
    { x: 0, y: 74 },
    { x: 0, y: 0 },
  ];

  const parts: PCBPart[] = [];
  const pins: PCBPin[] = [];
  const traces: PCBTraceSegment[] = [];
  let pinSeq = 1;

  const addPin = (
    partName: string,
    pinNumber: string,
    x: number,
    y: number,
    side: 'TOP' | 'BOTTOM',
    net: string,
    radius = 0.45,
  ) => {
    pins.push({
      id: `${partName}.${pinNumber}#${pinSeq++}`,
      partName,
      pinNumber,
      x,
      y,
      side,
      net,
      radius,
    });
  };

  // U7000 ISL9240 Charger IC (TOP, QFN-style 4x4 grid perimeter)
  parts.push({
    name: 'U7000',
    packageName: 'QFN-32',
    value: 'ISL9240HI',
    side: 'TOP',
    x: 42,
    y: 44,
    width: 10,
    height: 10,
    minX: 37,
    minY: 39,
    maxX: 47,
    maxY: 49,
    pins: [],
  });
  const u7000BottomNets = ['PPDCIN_G3H', 'CHGR_ACIN', 'CHGR_EN_MVR', 'I2C_SMC_SDA', 'I2C_SMC_SCL', 'GND'];
  const u7000TopNets = ['PPBUS_G3H', 'CHGR_LX1', 'CHGR_LX2', 'CHGR_BOOT1', 'PP5V_G3S', 'PP3V3_G3H_RTC'];
  const u7000LeftNets = ['PPVBAT_G3H_CHGR', 'CHGR_BGATE', 'CHGR_CSO_P', 'CHGR_CSO_N'];
  const u7000RightNets = ['CHGR_COMP', 'PP3V3_UPC_XA_LDO', 'CHGR_AMON', 'GND'];

  u7000BottomNets.forEach((net, i) => addPin('U7000', String(i + 1), 38.2 + i * 1.5, 39.2, 'TOP', net, 0.42));
  u7000RightNets.forEach((net, i) => addPin('U7000', String(7 + i), 46.8, 41 + i * 2, 'TOP', net, 0.42));
  u7000TopNets.forEach((net, i) => addPin('U7000', String(11 + i), 45.7 - i * 1.5, 48.8, 'TOP', net, 0.42));
  u7000LeftNets.forEach((net, i) => addPin('U7000', String(17 + i), 37.2, 47 - i * 2, 'TOP', net, 0.42));
  addPin('U7000', '21', 42, 44, 'TOP', 'GND', 1.2);

  // L7030 Buck Inductor (TOP)
  parts.push({
    name: 'L7030',
    packageName: 'IND-4040',
    value: '2.2uH',
    side: 'TOP',
    x: 56,
    y: 48,
    width: 7,
    height: 7,
    minX: 52.5,
    minY: 44.5,
    maxX: 59.5,
    maxY: 51.5,
    pins: [],
  });
  addPin('L7030', '1', 53.2, 48, 'TOP', 'CHGR_LX1', 0.7);
  addPin('L7030', '2', 58.8, 48, 'TOP', 'PPBUS_G3H_REG', 0.7);

  // F7000 PPBUS Fuse (TOP)
  parts.push({
    name: 'F7000',
    packageName: '1206',
    value: '8A/32V',
    side: 'TOP',
    x: 68,
    y: 50,
    width: 5,
    height: 2.5,
    minX: 65.5,
    minY: 48.75,
    maxX: 70.5,
    maxY: 51.25,
    pins: [],
  });
  addPin('F7000', '1', 66.2, 50, 'TOP', 'PPBUS_G3H_REG', 0.6);
  addPin('F7000', '2', 69.8, 50, 'TOP', 'PPBUS_G3H', 0.6);

  // C7050 Main PPBUS Filter Cap (BOTTOM - great for Butterfly View!)
  parts.push({
    name: 'C7050',
    packageName: '0805',
    value: '10uF 25V',
    side: 'BOTTOM',
    x: 68,
    y: 44,
    width: 4,
    height: 2.2,
    minX: 66,
    minY: 42.9,
    maxX: 70,
    maxY: 45.1,
    pins: [],
  });
  addPin('C7050', '1', 66.6, 44, 'BOTTOM', 'PPBUS_G3H', 0.55);
  addPin('C7050', '2', 69.4, 44, 'BOTTOM', 'GND', 0.55);

  // R7020 Current Sense Resistor (TOP)
  parts.push({
    name: 'R7020',
    packageName: '0805',
    value: '0.010R',
    side: 'TOP',
    x: 24,
    y: 42,
    width: 4.5,
    height: 2.4,
    minX: 21.75,
    minY: 40.8,
    maxX: 26.25,
    maxY: 43.2,
    pins: [],
  });
  addPin('R7020', '1', 22.3, 42, 'TOP', 'PPDCIN_G3H_CONN', 0.55);
  addPin('R7020', '2', 25.7, 42, 'TOP', 'PPDCIN_G3H', 0.55);

  // U3200 CD3217 USB-C Controller (BOTTOM)
  parts.push({
    name: 'U3200',
    packageName: 'BGA-96',
    value: 'CD3217B12',
    side: 'BOTTOM',
    x: 19,
    y: 25,
    width: 9,
    height: 9,
    minX: 14.5,
    minY: 20.5,
    maxX: 23.5,
    maxY: 29.5,
    pins: [],
  });
  addPin('U3200', 'A1', 15.8, 21.8, 'BOTTOM', 'PPDCIN_G3H_CONN', 0.42);
  addPin('U3200', 'A4', 18.0, 21.8, 'BOTTOM', 'PP3V3_UPC_XA_LDO', 0.42);
  addPin('U3200', 'A8', 20.2, 21.8, 'BOTTOM', 'PP1V5_UPC_XA_LDO_CORE', 0.42);
  addPin('U3200', 'B1', 22.2, 24.5, 'BOTTOM', 'USBC_XA_CC1', 0.42);
  addPin('U3200', 'B2', 22.2, 26.5, 'BOTTOM', 'USBC_XA_CC2', 0.42);
  addPin('U3200', 'C1', 18.0, 28.2, 'BOTTOM', 'I2C_SMC_SDA', 0.42);
  addPin('U3200', 'C2', 20.2, 28.2, 'BOTTOM', 'I2C_SMC_SCL', 0.42);
  addPin('U3200', 'D1', 15.8, 25.0, 'BOTTOM', 'GND', 0.55);

  // J3300 USB-C Connector (TOP)
  parts.push({
    name: 'J3300',
    packageName: 'USBC-24P',
    value: 'TYPE-C PORT A',
    side: 'TOP',
    x: 6,
    y: 25,
    width: 8,
    height: 12,
    minX: 2,
    minY: 19,
    maxX: 10,
    maxY: 31,
    pins: [],
  });
  addPin('J3300', 'A1', 8.5, 20.5, 'TOP', 'GND', 0.5);
  addPin('J3300', 'A4', 8.5, 22.5, 'TOP', 'PPDCIN_G3H_CONN', 0.5);
  addPin('J3300', 'A5', 8.5, 24.5, 'TOP', 'USBC_XA_CC1', 0.45);
  addPin('J3300', 'B5', 8.5, 26.5, 'TOP', 'USBC_XA_CC2', 0.45);
  addPin('J3300', 'B4', 8.5, 28.5, 'TOP', 'PPDCIN_G3H_CONN', 0.5);

  // U7800 PMIC (TOP)
  parts.push({
    name: 'U7800',
    packageName: 'BGA-156',
    value: 'APL1094 PMIC',
    side: 'TOP',
    x: 78,
    y: 22,
    width: 12,
    height: 12,
    minX: 72,
    minY: 16,
    maxX: 84,
    maxY: 28,
    pins: [],
  });
  addPin('U7800', '1', 73.5, 26.5, 'TOP', 'PPBUS_G3H', 0.48);
  addPin('U7800', '2', 76.5, 26.5, 'TOP', 'PP3V3_G3H_RTC', 0.48);
  addPin('U7800', '3', 79.5, 26.5, 'TOP', 'PP5V_G3S', 0.48);
  addPin('U7800', '4', 82.5, 26.5, 'TOP', 'PP1V8_S2', 0.48);
  addPin('U7800', '5', 73.5, 17.5, 'TOP', 'I2C_SMC_SDA', 0.48);
  addPin('U7800', '6', 76.5, 17.5, 'TOP', 'I2C_SMC_SCL', 0.48);
  addPin('U7800', '7', 79.5, 17.5, 'TOP', 'PMU_RESET_L', 0.48);
  addPin('U7800', '8', 82.5, 17.5, 'TOP', 'GND', 0.55);

  // Test Points (BOTTOM)
  parts.push({
    name: 'TP_PPBUS',
    side: 'BOTTOM',
    x: 82,
    y: 44,
    width: 2,
    height: 2,
    minX: 81,
    minY: 43,
    maxX: 83,
    maxY: 45,
    pins: [],
    isTestPoint: true,
  });
  addPin('TP_PPBUS', '1', 82, 44, 'BOTTOM', 'PPBUS_G3H', 0.65);

  parts.push({
    name: 'TP_3V3',
    side: 'BOTTOM',
    x: 82,
    y: 36,
    width: 2,
    height: 2,
    minX: 81,
    minY: 35,
    maxX: 83,
    maxY: 37,
    pins: [],
    isTestPoint: true,
  });
  addPin('TP_3V3', '1', 82, 36, 'BOTTOM', 'PP3V3_G3H_RTC', 0.65);

  // Copper traces
  traces.push(
    { x1: 8.5, y1: 22.5, x2: 22.3, y2: 42, net: 'PPDCIN_G3H_CONN' },
    { x1: 25.7, y1: 42, x2: 38.2, y2: 39.2, net: 'PPDCIN_G3H' },
    { x1: 44.2, y1: 48.8, x2: 53.2, y2: 48, net: 'CHGR_LX1' },
    { x1: 58.8, y1: 48, x2: 66.2, y2: 50, net: 'PPBUS_G3H_REG' },
    { x1: 69.8, y1: 50, x2: 66.6, y2: 44, net: 'PPBUS_G3H' },
    { x1: 69.8, y1: 50, x2: 73.5, y2: 26.5, net: 'PPBUS_G3H' },
    { x1: 69.8, y1: 50, x2: 82, y2: 44, net: 'PPBUS_G3H' },
  );

  const board = buildPCBBoard({
    id: 'demo-820-02020-A',
    name: '820-02020-A Demo Logic Board',
    format: 'DEMO',
    units: 'mm',
    outline,
    parts,
    pins,
    traces,
  });

  const diagnostics: BoardDiagnosticsRecord = {
    boardId: board.id,
    boardName: board.name,
    measurements: {
      'F7000.2': {
        key: 'F7000.2',
        partName: 'F7000',
        pinNumber: '2',
        netName: 'PPBUS_G3H',
        diodeMode: '0.415V',
        expectedDiode: '0.420V',
        voltage: '12.60V',
        expectedVoltage: '12.60V',
        resistance: '42kΩ',
        status: 'good',
        note: 'Nominal PPBUS_G3H diode reading after C7050 replacement.',
        updatedAt: Date.now(),
      },
      'C7050.1': {
        key: 'C7050.1',
        partName: 'C7050',
        pinNumber: '1',
        netName: 'PPBUS_G3H',
        diodeMode: '0.002V',
        expectedDiode: '0.420V',
        voltage: '0.00V',
        expectedVoltage: '12.60V',
        resistance: '0.4Ω',
        status: 'shorted',
        note: 'Initial fault: cracked 10uF ceramic cap pulling PPBUS_G3H to GND.',
        updatedAt: Date.now(),
      },
      'U3200.A4': {
        key: 'U3200.A4',
        partName: 'U3200',
        pinNumber: 'A4',
        netName: 'PP3V3_UPC_XA_LDO',
        diodeMode: '0.485V',
        expectedDiode: '0.480V',
        voltage: '3.31V',
        expectedVoltage: '3.30V',
        status: 'good',
        note: 'CD3217 3.3V LDO stable.',
        updatedAt: Date.now(),
      },
    },
    partNotes: {
      U7000: 'ISL9240 Battery Charger & PPBUS_G3H Buck-Boost Controller',
      C7050: 'Primary PPBUS_G3H decoupling capacitor on bottom side',
    },
    repairLogs: [
      {
        id: 'demo-log-1',
        timestamp: Date.now() - 3600_000,
        author: 'Bench Tech',
        target: 'C7050',
        summary: 'Thermal cam spotted hotspot at C7050; 0.4Ω short to GND on PPBUS_G3H.',
        status: 'shorted',
      },
      {
        id: 'demo-log-2',
        timestamp: Date.now() - 1200_000,
        author: 'Bench Tech',
        target: 'F7000.2',
        summary: 'Replaced C7050 (10uF 25V 0805). PPBUS_G3H restored to 12.60V, 0.415V diode mode.',
        status: 'good',
      },
    ],
    couplings: [
      {
        id: 'demo-cpl-1',
        targetType: 'part',
        targetName: 'U7000',
        page: 1,
        searchTerm: 'U7000',
      },
      {
        id: 'demo-cpl-2',
        targetType: 'part',
        targetName: 'U3200',
        page: 2,
        searchTerm: 'U3200',
      },
    ],
    updatedAt: Date.now(),
  };

  // Multi-page PDF Schematic matching all demo parts & nets!
  const pdfBytes = buildDemoSchematicPdf([
    {
      width: 842,
      height: 595,
      commands: [
        pdfText(40, 555, 'FIXFLOW DEMO SCHEMATIC — SHEET 1: CHARGER & PPBUS_G3H (820-02020-A)', 14, 'F2'),
        pdfLine(40, 545, 800, 545, '0.6 0.6 0.6'),
        // R7020
        pdfRect(90, 380, 75, 42),
        pdfText(102, 405, 'R7020', 11, 'F2'),
        pdfText(102, 388, '0.010R', 9, 'F1'),
        pdfLine(40, 400, 90, 400),
        pdfText(42, 406, 'PPDCIN_G3H_CONN', 9, 'F2'),
        pdfLine(165, 400, 260, 400),
        pdfText(175, 406, 'PPDCIN_G3H', 9, 'F2'),
        // U7000
        pdfRect(260, 270, 180, 190),
        pdfText(325, 435, 'U7000', 14, 'F2'),
        pdfText(315, 415, 'ISL9240HI', 10, 'F1'),
        pdfText(268, 395, '1: PPDCIN_G3H', 9, 'F2'),
        pdfText(268, 365, '4: I2C_SMC_SDA', 9, 'F2'),
        pdfText(268, 345, '5: I2C_SMC_SCL', 9, 'F2'),
        pdfText(268, 315, '15: PP5V_G3S', 9, 'F2'),
        pdfText(268, 295, '16: PP3V3_G3H_RTC', 9, 'F2'),
        pdfText(365, 395, 'CHGR_LX1', 9, 'F2'),
        pdfText(365, 365, 'PPBUS_G3H', 9, 'F2'),
        // L7030
        pdfLine(440, 398, 510, 398),
        pdfText(448, 405, 'CHGR_LX1', 9, 'F2'),
        pdfRect(510, 378, 80, 42),
        pdfText(526, 403, 'L7030', 11, 'F2'),
        pdfText(526, 386, '2.2uH', 9, 'F1'),
        pdfLine(590, 398, 650, 398),
        pdfText(594, 405, 'PPBUS_G3H_REG', 8, 'F2'),
        // F7000
        pdfRect(650, 378, 70, 42),
        pdfText(664, 403, 'F7000', 11, 'F2'),
        pdfText(664, 386, '8A/32V', 9, 'F1'),
        pdfLine(720, 398, 800, 398),
        pdfText(726, 406, 'PPBUS_G3H', 10, 'F2'),
        // C7050 & TP_PPBUS
        pdfLine(745, 398, 745, 310),
        pdfRect(715, 255, 65, 55),
        pdfText(725, 285, 'C7050', 11, 'F2'),
        pdfText(722, 266, '10uF 25V', 8, 'F1'),
        pdfLine(745, 255, 745, 215),
        pdfText(732, 200, 'GND', 10, 'F2'),
        pdfRect(610, 210, 80, 36),
        pdfText(618, 224, 'TP_PPBUS', 10, 'F2'),
        // U7800 PMIC
        pdfRect(260, 100, 200, 120),
        pdfText(335, 195, 'U7800', 13, 'F2'),
        pdfText(318, 178, 'APL1094 PMIC', 10, 'F1'),
        pdfText(272, 155, 'PPBUS_G3H', 9, 'F2'),
        pdfText(272, 138, 'PP3V3_G3H_RTC', 9, 'F2'),
        pdfText(272, 120, 'PP5V_G3S', 9, 'F2'),
        pdfRect(520, 120, 80, 36),
        pdfText(532, 134, 'TP_3V3', 10, 'F2'),
      ],
    },
    {
      width: 842,
      height: 595,
      commands: [
        pdfText(40, 555, 'FIXFLOW DEMO SCHEMATIC — SHEET 2: USB-C PD CONTROLLER (U3200 / J3300)', 14, 'F2'),
        pdfLine(40, 545, 800, 545, '0.6 0.6 0.6'),
        // J3300
        pdfRect(70, 250, 130, 180),
        pdfText(110, 405, 'J3300', 13, 'F2'),
        pdfText(95, 385, 'TYPE-C PORT A', 9, 'F1'),
        pdfLine(200, 360, 320, 360),
        pdfText(210, 366, 'PPDCIN_G3H_CONN', 9, 'F2'),
        pdfLine(200, 325, 320, 325),
        pdfText(215, 331, 'USBC_XA_CC1', 9, 'F2'),
        pdfLine(200, 295, 320, 295),
        pdfText(215, 301, 'USBC_XA_CC2', 9, 'F2'),
        // U3200
        pdfRect(320, 220, 210, 200),
        pdfText(400, 395, 'U3200', 14, 'F2'),
        pdfText(392, 376, 'CD3217B12', 10, 'F1'),
        pdfText(332, 345, 'A4: PP3V3_UPC_XA_LDO', 9, 'F2'),
        pdfText(332, 322, 'A8: PP1V5_UPC_XA_LDO_CORE', 9, 'F2'),
        pdfText(332, 292, 'C1: I2C_SMC_SDA', 9, 'F2'),
        pdfText(332, 270, 'C2: I2C_SMC_SCL', 9, 'F2'),
        pdfText(332, 244, 'D1: GND', 9, 'F2'),
      ],
    },
  ]);

  return {
    board,
    diagnostics,
    pdfBytes,
    pdfName: '820-02020-A_Demo_Schematic.pdf',
  };
}
