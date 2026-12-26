import { box, colorParam, COLORS, geometry, hex, int, intParam, mm, namesParam, pin, pinNames, rowPins, selectParam, spanParam, str, twoPins } from './helpers';
import type { BodyShape, FootprintDef } from './types';

const SWITCH = 'スイッチ・ブザー・リレー';
const SENSOR = '発振子・センサ';

const TACT: Record<string, { label: string; size: number; x: number; y: number; knob: number }> = {
  '6': { label: '6×6mm', size: 6, x: 3, y: 2, knob: 3.5 },
  '12': { label: '12×12mm', size: 12, x: 5, y: 2, knob: 6.8 },
};
const BUZZER: Record<string, { label: string; d: number; span: number }> = {
  '12-7.6': { label: 'φ12mm（足 7.6mm）', d: 12, span: 3 },
  '12-5': { label: 'φ12.2mm（足 5mm）', d: 12.2, span: 2 },
  '17-10': { label: 'φ17mm（足 10mm）', d: 17, span: 4 },
};

export const ELECTROMECH: FootprintDef[] = [
  {
    id: 'tact-switch',
    name: 'タクトスイッチ',
    category: SWITCH,
    refPrefix: 'SW',
    params: [selectParam('size', 'サイズ', Object.entries(TACT).map(([k, v]) => [k, v.label]), '6'), colorParam(['black', 'white', 'red', 'blue', 'yellow', 'green', 'orange'], { label: 'ボタンの色' })],
    note: '図の横に並ぶ 1-2 番、3-4 番は、中でつながっています。',
    generate: (p) => {
      const t = TACT[str(p, 'size', '6')] ?? TACT['6'];
      const [cx, cy] = [t.x / 2, t.y / 2];
      return geometry(
        [pin(1, 0, 0), pin(2, t.x, 0), pin(3, 0, t.y), pin(4, t.x, t.y)],
        {
          type: 'multi',
          shapes: [
            { type: 'rect', rect: box(cx, cy, t.size, t.size), fill: '#a3a8af' },
            { type: 'button', cx, cy, r: mm(t.knob) / 2, fill: hex(p, 'black') },
          ],
        },
        { internal: [['1', '2'], ['3', '4']] },
      );
    },
  },
  {
    id: 'slide-switch',
    name: 'スライドスイッチ',
    category: SWITCH,
    refPrefix: 'SW',
    params: [selectParam('size', 'サイズ', [['10x2.5', '10×2.5mm'], ['8.6x3.7', '8.6×3.7mm']], '10x2.5')],
    note: '中央の 2 番ピンが共通端子です。',
    generate: (p) => {
      const [w, h] = p.size === '8.6x3.7' ? [8.6, 3.7] : [10, 2.5];
      return geometry(rowPins(3, ['', 'COM']), {
        type: 'multi',
        shapes: [
          { type: 'rect', rect: box(1, 0, w, h), fill: '#a3a8af' },
          { type: 'mark', rect: box(0.6, 0, 2, 1.6), fill: '#24272b' },
        ],
      });
    },
  },
  {
    id: 'toggle-switch',
    name: 'トグルスイッチ',
    category: SWITCH,
    refPrefix: 'SW',
    params: [selectParam('poles', '回路数', [[1, '1 回路（3 端子）'], [2, '2 回路（6 端子）']], 1)],
    note: '端子の間隔は約 4.7mm です。2.54mm の穴 2 つ分に合わせて置きます。外形は目安です。',
    generate: (p) => {
      const two = Number(p.poles) === 2;
      const pins = rowPins(3, ['', 'COM'], 2);
      if (two) pins.push(...[0, 1, 2].map((i) => pin(i + 4, i * 2, 2, i === 1 ? 'COM' : '')));
      const cy = two ? 1 : 0;
      return geometry(pins, {
        type: 'multi',
        shapes: [
          { type: 'rect', rect: box(2, cy, 13, two ? 12 : 7), fill: '#3f6fb0' },
          { type: 'button', cx: 2, cy, r: mm(3), fill: COLORS.silver[1] },
        ],
      });
    },
  },
  {
    id: 'dip-switch',
    name: 'DIP スイッチ',
    category: SWITCH,
    refPrefix: 'SW',
    params: [intParam('count', '回路数', 1, 12, 4), colorParam(['red', 'blue', 'black'])],
    generate: (p) => {
      const n = int(p, 'count', 4, 1, 12);
      const cx = (n - 1) / 2;
      const pins = Array.from({ length: n * 2 }, (_, i) => pin(i + 1, i < n ? i : 2 * n - 1 - i, i < n ? 0 : -3));
      const levers = Array.from({ length: n }, (_, i): BodyShape => ({ type: 'mark', rect: box(i, -1.25, 1.2, 1.6), fill: '#f3f3ef' }));
      return geometry(pins, { type: 'multi', shapes: [{ type: 'rect', rect: box(cx, -1.5, (n - 1) * 2.54 + 4.72, 9.78), fill: hex(p, 'red') }, ...levers] });
    },
  },
  {
    id: 'rotary-encoder',
    name: 'ロータリーエンコーダ',
    category: SWITCH,
    refPrefix: 'SW',
    params: [],
    note: 'スイッチ側の足は 14.5mm の位置なので、少し曲げて挿します。固定用の足は穴に合いません。',
    generate: () =>
      geometry([pin(1, 0, 0, 'A'), pin(2, 1, 0, 'C'), pin(3, 2, 0, 'B'), pin(4, 0, -6, 'SW1'), pin(5, 2, -6, 'SW2')], {
        type: 'multi',
        shapes: [
          { type: 'rect', rect: { x0: 1 - mm(6.2), y0: -mm(14.1), x1: 1 + mm(6.2), y1: -mm(0.9) }, fill: '#a3a8af' },
          { type: 'button', cx: 1, cy: -mm(7.5), r: mm(3), fill: '#dfe2e6' },
        ],
      }),
  },
  {
    id: 'buzzer',
    name: 'ブザー',
    category: SWITCH,
    refPrefix: 'BZ',
    params: [selectParam('size', 'サイズ', Object.entries(BUZZER).map(([k, v]) => [k, v.label]), '12-7.6')],
    generate: (p) => {
      const z = BUZZER[str(p, 'size', '12-7.6')] ?? BUZZER['12-7.6'];
      const cx = z.span / 2;
      return geometry(
        twoPins(z.span, '+', '-'),
        { type: 'multi', shapes: [{ type: 'circle', cx, cy: 0, r: mm(z.d) / 2, fill: '#33363b' }, { type: 'button', cx, cy: 0, r: 0.35, fill: '#0f1012' }] },
        { plusPin: '1' },
      );
    },
  },
  {
    id: 'relay-2c',
    name: 'リレー 2 回路（DIP 型）',
    category: SWITCH,
    refPrefix: 'K',
    values: ['5V', '12V'],
    note: 'G5V-2 型の端子配置です。',
    params: [colorParam(['black', 'white', 'orange', 'blue'])],
    generate: (p) => {
      const left: [number, number, string][] = [[1, 0, 'COIL'], [4, 3, 'COM1'], [6, 5, 'NC1'], [8, 7, 'NO1']];
      const right: [number, number, string][] = [[9, 7, 'NO2'], [11, 5, 'NC2'], [13, 3, 'COM2'], [16, 0, 'COIL']];
      const pins = [...left.map(([n, y, s]) => pin(n, 0, y, s)), ...right.map(([n, y, s]) => pin(n, 3, y, s))];
      return geometry(pins, { type: 'rect', rect: box(1.5, 3.5, 10.1, 20.3), notch: true, fill: hex(p, 'black') });
    },
  },
  {
    id: 'crystal',
    name: '水晶発振子・セラロック',
    category: SENSOR,
    refPrefix: 'X',
    values: ['32.768kHz', '8MHz', '12MHz', '16MHz', '20MHz'],
    params: [selectParam('kind', '種類', [['hc49', '水晶 HC-49（11×4.7mm）'], ['cylinder', '水晶 円筒 φ3×8mm（寝かせる）'], ['resonator', 'セラロック 3 本足（8×3mm）']], 'hc49')],
    generate: (p) => {
      const kind = str(p, 'kind', 'hc49');
      if (kind === 'resonator') return geometry(rowPins(3, ['', 'GND']), { type: 'rect', rect: box(1, 0, 8, 3), fill: '#d98a3a' });
      if (kind === 'cylinder') {
        const y1 = -mm(2.5);
        const rect = { x0: 0.5 - mm(1.5), y0: y1 - mm(8), x1: 0.5 + mm(1.5), y1 };
        return geometry(twoPins(1), { type: 'multi', shapes: [{ type: 'lead', from: [0, 0], to: [0.3, y1] }, { type: 'lead', from: [1, 0], to: [0.7, y1] }, { type: 'rect', rect, fill: COLORS.silver[1] }] });
      }
      return geometry(twoPins(2), { type: 'rect', rect: box(1, 0, 11.05, 4.65), fill: COLORS.silver[1] });
    },
  },
  {
    id: 'oscillator',
    name: '発振モジュール（4 ピン）',
    category: SENSOR,
    refPrefix: 'X',
    values: ['1MHz', '8MHz', '16MHz', '20MHz', '50MHz'],
    params: [selectParam('size', 'サイズ', [['full', 'DIP-14 サイズ（20.7×12.7mm）'], ['half', 'DIP-8 サイズ（12.7×12.7mm）']], 'full')],
    generate: (p) => {
      const half = p.size === 'half';
      const w = half ? 3 : 6;
      const nums = half ? [1, 4, 5, 8] : [1, 7, 8, 14];
      const pins = [pin(nums[0], 0, 0, 'NC/OE'), pin(nums[1], w, 0, 'GND'), pin(nums[2], w, -3, 'OUT'), pin(nums[3], 0, -3, 'VCC')];
      return geometry(pins, { type: 'rect', rect: box(w / 2, -1.5, half ? 12.7 : 20.7, 12.7), fill: COLORS.silver[1] });
    },
  },
  {
    id: 'cds',
    name: 'CdS（光センサ）',
    category: SENSOR,
    refPrefix: 'CDS',
    params: [spanParam(1, 2, 1)],
    generate: (p) => {
      const span = int(p, 'span', 1, 1, 2);
      return geometry(twoPins(span), {
        type: 'multi',
        shapes: [{ type: 'circle', cx: span / 2, cy: 0, r: mm(5.1) / 2, fill: '#e2a27a' }, { type: 'mark', rect: box(span / 2, 0, 3.2, 0.7), fill: '#a8402c' }],
      });
    },
  },
  {
    id: 'ir-receiver',
    name: '赤外線リモコン受信モジュール',
    category: SENSOR,
    refPrefix: 'U',
    note: '図の下側が受光面です。端子の並びは型番によって違います。',
    params: [namesParam('OUT,GND,VCC', [{ value: 'OUT,GND,VCC', label: 'TSOP382 系など' }, { value: 'OUT,VCC,GND', label: '別の並び' }])],
    generate: (p) =>
      geometry(rowPins(3, pinNames(str(p, 'pinNames', 'OUT,GND,VCC'), 3)), {
        type: 'multi',
        shapes: [{ type: 'rect', rect: { x0: 1 - mm(2.5), y0: -mm(1.4), x1: 1 + mm(2.5), y1: mm(3.4) }, fill: '#2b2d31' }, { type: 'mark', rect: box(1, mm(2.1), 3, 2.4), fill: '#4a4d54', round: true }],
      }),
  },
  {
    id: 'dht',
    name: '温湿度センサ（DHT）',
    category: SENSOR,
    refPrefix: 'U',
    params: [selectParam('kind', '種類', [['11', 'DHT11（12×5.5mm）'], ['22', 'DHT22 / AM2302（15.4×7.8mm）']], '11')],
    generate: (p) => {
      const big = p.kind === '22';
      return geometry(rowPins(4, ['VDD', 'DATA', 'NC', 'GND']), { type: 'rect', rect: box(1.5, big ? mm(1.4) : 0, big ? 15.4 : 12, big ? 7.8 : 5.5), fill: big ? '#f1f1ec' : '#5aa9dd' });
    },
  },
];
