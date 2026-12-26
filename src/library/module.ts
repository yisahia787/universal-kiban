import { geometry, mm, selectParam } from './helpers';
import type { BodyShape, FootprintDef, FpPin } from './types';

interface ModuleSpec {
  id: string;
  name: string;
  /** 部品面から見た左列・右列のピン名（どちらも上から下） */
  left: string[];
  right: string[];
  rowSpan: number;
  /** ピン番号の付け方。省略時は IC と同じ（左列を下へ、右列を上へ） */
  headers?: [string, string];
  /** 基板の幅、1 番上のピンから上端まで、1 番下のピンから下端まで（mm） */
  widthMm: number;
  topMm: number;
  bottomMm: number;
  topText: string;
  bottomText: string;
  fill: string;
  note?: string;
}

const split = (s: string): string[] => s.split(' ');

function moduleDef(m: ModuleSpec): FootprintDef {
  const n = m.left.length;
  return {
    id: m.id,
    name: m.name,
    category: 'マイコンボード',
    refPrefix: 'U',
    note: m.note,
    params: [selectParam('mount', '取り付け方', [['socket', 'ピンソケットに挿す'], ['direct', '直接はんだ付けする']], 'socket')],
    generate: (p) => {
      const pins: FpPin[] = [
        ...m.left.map((name, i) => ({ num: m.headers ? `${m.headers[0]}-${i + 1}` : String(i + 1), name, x: 0, y: i, labelDir: 1 as const })),
        ...m.right.map((name, i) => ({ num: m.headers ? `${m.headers[1]}-${i + 1}` : String(2 * n - i), name, x: m.rowSpan, y: i, labelDir: -1 as const })),
      ];
      const cx = m.rowSpan / 2;
      const board = { x0: cx - mm(m.widthMm) / 2, y0: -mm(m.topMm), x1: cx + mm(m.widthMm) / 2, y1: n - 1 + mm(m.bottomMm) };
      const direct = p.mount === 'direct';
      const texts: BodyShape[] = [
        { type: 'text', x: cx, y: 0.6, text: m.topText, fill: direct ? '#ffffff' : undefined },
        { type: 'text', x: cx, y: n - 1.3, text: m.bottomText, fill: direct ? '#ffffff' : undefined },
      ];
      if (direct) return geometry(pins, { type: 'multi', shapes: [{ type: 'rect', rect: board, fill: m.fill }, ...texts] });
      const socket = (x: number): BodyShape => ({ type: 'rect', rect: { x0: x - 0.5, y0: -0.5, x1: x + 0.5, y1: n - 0.5 }, fill: '#1f1f1f' });
      return geometry(pins, { type: 'multi', shapes: [{ type: 'outline', rect: board }, socket(0), socket(m.rowSpan), ...texts] });
    },
  };
}

const APPROX = '基板の外形は目安です。';

// ピン名は、各社の資料または KiCad の標準シンボルと照合したもの
export const MODULES: FootprintDef[] = [
  moduleDef({
    id: 'esp32-devkitc',
    name: 'ESP32-DevKitC（19 ピン×2）',
    left: split('3V3 EN VP VN IO34 IO35 IO32 IO33 IO25 IO26 IO27 IO14 IO12 GND IO13 D2 D3 CMD 5V'),
    right: split('GND IO23 IO22 TX RX IO21 GND IO19 IO18 IO5 IO17 IO16 IO4 IO0 IO2 IO15 D1 D0 CLK'),
    headers: ['J2', 'J3'],
    rowSpan: 10,
    widthMm: 27.9,
    topMm: 6.3,
    bottomMm: 2.38,
    topText: 'アンテナ側',
    bottomText: 'USB 側',
    fill: '#2b2d31',
    note: APPROX,
  }),
  moduleDef({
    id: 'esp32-s3-devkitc',
    name: 'ESP32-S3-DevKitC-1（22 ピン×2）',
    left: split('3V3 3V3 RST IO4 IO5 IO6 IO7 IO15 IO16 IO17 IO18 IO8 IO3 IO46 IO9 IO10 IO11 IO12 IO13 IO14 5V GND'),
    right: split('GND TX RX IO1 IO2 IO42 IO41 IO40 IO39 IO38 IO37 IO36 IO35 IO0 IO45 IO48 IO47 IO21 IO20 IO19 GND GND'),
    headers: ['J1', 'J3'],
    rowSpan: 9,
    widthMm: 25.5,
    topMm: 7.1,
    bottomMm: 2.5,
    topText: 'アンテナ側',
    bottomText: 'USB 側',
    fill: '#2b2d31',
    note: '列の間隔は 9 穴（22.86mm）です。互換品には違うものがあるので、実物を確かめてください。基板の外形は目安です。',
  }),
  moduleDef({
    id: 'esp32-c3-devkitm',
    name: 'ESP32-C3-DevKitM-1（15 ピン×2）',
    left: split('GND 3V3 3V3 IO2 IO3 GND RST GND IO0 IO1 IO10 GND 5V 5V GND'),
    right: split('GND TX RX GND IO9 IO8 GND IO7 IO6 IO5 IO4 GND IO18 IO19 GND'),
    rowSpan: 9,
    widthMm: 25.4,
    topMm: 7.08,
    bottomMm: 1.67,
    topText: 'アンテナ側',
    bottomText: 'USB 側',
    fill: '#2b2d31',
  }),
  moduleDef({
    id: 'rpi-pico',
    name: 'Raspberry Pi Pico / Pico W（20 ピン×2）',
    left: split('GP0 GP1 GND GP2 GP3 GP4 GP5 GND GP6 GP7 GP8 GP9 GND GP10 GP11 GP12 GP13 GND GP14 GP15'),
    right: split('VBUS VSYS GND 3V3_EN 3V3 VREF GP28 AGND GP27 GP26 RUN GP22 GND GP21 GP20 GP19 GP18 GND GP17 GP16'),
    rowSpan: 7,
    widthMm: 21,
    topMm: 1.37,
    bottomMm: 1.37,
    topText: 'USB 側',
    bottomText: '',
    fill: '#2f8a57',
  }),
  moduleDef({
    id: 'arduino-nano',
    name: 'Arduino Nano（15 ピン×2）',
    // 1 番ピン（TX1）が USB と反対側にあるので、USB を下にして描く
    left: split('TX1 RX0 RST GND D2 D3 D4 D5 D6 D7 D8 D9 D10 D11 D12'),
    right: split('VIN GND RST 5V A7 A6 A5 A4 A3 A2 A1 A0 AREF 3V3 D13'),
    rowSpan: 6,
    widthMm: 17.78,
    topMm: 3.81,
    bottomMm: 3.81,
    topText: '',
    bottomText: 'USB 側',
    fill: '#1f6f8b',
  }),
  moduleDef({
    id: 'd1-mini',
    name: 'WEMOS D1 mini（8 ピン×2）',
    left: split('RST A0 D0 D5 D6 D7 D8 3V3'),
    right: split('TX RX D1 D2 D3 D4 GND 5V'),
    rowSpan: 9,
    widthMm: 25.6,
    topMm: 8.21,
    bottomMm: 8.21,
    topText: 'アンテナ側',
    bottomText: 'USB 側',
    fill: '#2f6fb0',
  }),
];
