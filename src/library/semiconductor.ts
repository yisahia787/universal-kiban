import { box, colorParam, COLORS, dualPins, geometry, hex, int, intParam, mm, namesParam, num, pin, pinNames, pitchFor, rowPins, selectParam, spanParam, str, twoPins } from './helpers';
import { axialGeometry, axialSpan } from './passive';
import type { BodyShape, FootprintDef, Params } from './types';

const DIODE = 'ダイオード・LED';
const IC = 'トランジスタ・IC';

const DIODES: Record<string, { label: string; l: number; d: number; fill: string; band: string }> = {
  'do-35': { label: '小信号 DO-35（3.8×2mm、1N4148 など）', l: 3.8, d: 2, fill: '#c98a5a', band: '#1d1d1d' },
  'do-41': { label: '整流 DO-41（5.2×2.7mm、1N4007 など）', l: 5.2, d: 2.7, fill: '#3a3a3a', band: '#d5d7da' },
  'do-201': { label: '大電流 DO-201（9.5×5.2mm、1N5408 など）', l: 9.5, d: 5.2, fill: '#3a3a3a', band: '#d5d7da' },
};
const diode = (p: Params) => DIODES[str(p, 'package', 'do-41')] ?? DIODES['do-41'];

const LED_COLORS = ['red', 'green', 'yellow', 'orange', 'blue', 'white', 'pink', 'purple', 'clear', 'black'] as const;

const POWER: Record<string, { label: string; w: number; back: number; front: number; step: number; lie: number }> = {
  // back: ピンから放熱板側の面まで、front: ピンから手前の面まで、lie: 寝かせたときの本体の長さ（放熱板を含む）
  'to-220': { label: 'TO-220（10×4.4mm）', w: 10, back: 3.15, front: 1.25, step: 1, lie: 15.7 },
  'to-126': { label: 'TO-126（8×3.3mm）', w: 8, back: 2, front: 1.25, step: 1, lie: 11 },
  'to-247': { label: 'TO-247 / TO-3P（15.9×5mm）', w: 15.9, back: 2.33, front: 2.7, step: 2, lie: 21 },
};

const SEGMENT: Record<string, { label: string; digits: number; perRow: number; rowSpan: number; w: number; h: number }> = {
  '1-0.56': { label: '1 桁 0.56 インチ（10 ピン）', digits: 1, perRow: 5, rowSpan: 6, w: 12.6, h: 19 },
  '4-0.56': { label: '4 桁 0.56 インチ（12 ピン）', digits: 4, perRow: 6, rowSpan: 6, w: 50.3, h: 19 },
};

const TO92_PINS = [
  { value: 'E,C,B', label: '2SC1815, 2SA1015 など' },
  { value: 'E,B,C', label: '2N3904, 2N3906 など' },
  { value: 'S,G,D', label: '2N7000 など' },
  { value: 'D,G,S', label: 'BS170 など' },
  { value: 'OUT,GND,IN', label: '78L05 など' },
  { value: 'V+,OUT,GND', label: 'LM35 など' },
  { value: 'GND,DQ,VDD', label: 'DS18B20' },
];
const POWER_PINS = [
  { value: 'IN,GND,OUT', label: '7805 など' },
  { value: 'GND,IN,OUT', label: '7905 など' },
  { value: 'ADJ,OUT,IN', label: 'LM317 など' },
  { value: 'GND,OUT,IN', label: 'LM1117 系など' },
  { value: 'G,D,S', label: 'MOSFET' },
  { value: 'B,C,E', label: 'トランジスタ' },
];

export const SEMICONDUCTOR: FootprintDef[] = [
  {
    id: 'diode-axial',
    name: 'ダイオード',
    category: DIODE,
    refPrefix: 'D',
    values: ['1N4148', '1N4007', '1N5819', '1N5408'],
    params: [
      selectParam('package', 'サイズ', Object.entries(DIODES).map(([k, v]) => [k, v.label]), 'do-41'),
      selectParam('mount', '取り付け方', [['flat', '寝かせる'], ['standing', '立てる']], 'flat'),
      spanParam(1, 12, 4),
    ],
    normalize: (p, changed) => (changed === 'mount' && p.mount === 'standing' ? { ...p, span: pitchFor(diode(p).d / 2 + 1) } : { ...p, span: axialSpan(p, diode(p).l, 4) }),
    generate: (p) => {
      const d = diode(p);
      return axialGeometry(axialSpan(p, d.l, 4), d.l, d.d, p.mount === 'standing', d.fill, { names: ['A', 'K'], band: d.band });
    },
  },
  {
    id: 'diode-bridge',
    name: 'ブリッジダイオード',
    category: DIODE,
    refPrefix: 'DB',
    values: ['W04', 'DB107', 'GBU4J'],
    params: [selectParam('package', '形', [['round', '丸型 φ9mm'], ['dip', 'DIP 4 ピン（6.4×8.4mm）'], ['gbu', '1 列 4 ピン（22×3.4mm、GBU）']], 'round')],
    generate: (p) => {
      const kind = str(p, 'package', 'round');
      const fill = '#2f3338';
      if (kind === 'dip') {
        const pins = [pin(1, 0, 0, '+'), pin(2, 0, 2, '-'), pin(3, 3, 2, '~'), pin(4, 3, 0, '~')];
        return geometry(pins, { type: 'rect', rect: box(1.5, 1, 6.35, 8.4), notch: false, fill }, { plusPin: '1' });
      }
      if (kind === 'gbu') return geometry(rowPins(4, ['+', '~', '~', '-'], 2), { type: 'rect', rect: box(3, 0.24, 22.1, 3.4), fill }, { plusPin: '1' });
      const pins = [pin(1, 0, 0, '+'), pin(2, 0, 2, '~'), pin(3, 2, 2, '-'), pin(4, 2, 0, '~')];
      return geometry(pins, { type: 'circle', cx: 1, cy: 1, r: mm(9) / 2, fill }, { plusPin: '1' });
    },
    note: '端子の並びは型番によって違います。データシートで確かめ、違う場合は配置後にピン名を直してください。',
  },
  {
    id: 'led',
    name: 'LED',
    category: DIODE,
    refPrefix: 'LED',
    params: [
      selectParam('size', 'サイズ', [[3, 'φ3mm'], [5, 'φ5mm'], [8, 'φ8mm'], [10, 'φ10mm'], ['5x2', '角型 5×2mm']], 5),
      colorParam([...LED_COLORS]),
    ],
    generate: (p) => {
      const pins = twoPins(1, 'A', 'K');
      const fill = hex(p, 'red');
      if (p.size === '5x2') return geometry(pins, { type: 'rect', rect: box(0.5, 0, 5, 2), fill }, { plusPin: '1' });
      // つばの分だけ、呼び径より大きい
      return geometry(pins, { type: 'circle', cx: 0.5, cy: 0, r: mm(num(p, 'size', 5) + 0.8) / 2, flat: true, fill }, { plusPin: '1' });
    },
  },
  {
    id: 'led-multi',
    name: 'LED（2 色・フルカラー）',
    category: DIODE,
    refPrefix: 'LED',
    params: [
      selectParam('kind', '種類', [['rgb', 'フルカラー 4 本足'], ['two', '2 色 3 本足']], 'rgb'),
      selectParam('size', 'サイズ', [[5, 'φ5mm'], [8, 'φ8mm'], [10, 'φ10mm']], 5),
      namesParam('', [
        { value: 'R,K,G,B', label: 'フルカラー（カソードコモン）' },
        { value: 'R,A,G,B', label: 'フルカラー（アノードコモン）' },
        { value: 'R,K,G', label: '2 色（カソードコモン）' },
      ]),
    ],
    note: '4 本足は足の間隔が狭いので、広げて 2.54mm の穴に挿します。',
    generate: (p) => {
      const n = p.kind === 'two' ? 3 : 4;
      const cx = (n - 1) / 2;
      const r = mm(num(p, 'size', 5) + 0.8) / 2;
      const dots = (n === 3 ? ['red', 'green'] : ['red', 'green', 'blue']) as ('red' | 'green' | 'blue')[];
      const shapes: BodyShape[] = [
        { type: 'circle', cx, cy: 0, r, flat: true, fill: COLORS.clear[1] },
        ...dots.map((c, i): BodyShape => ({ type: 'button', cx: cx + (i - (dots.length - 1) / 2) * 0.42, cy: -r * 0.55, r: 0.15, fill: COLORS[c][1] })),
      ];
      return geometry(rowPins(n, pinNames(str(p, 'pinNames', n === 3 ? 'R,K,G' : 'R,K,G,B'), n)), { type: 'multi', shapes });
    },
  },
  {
    id: 'segment',
    name: '7 セグメント LED',
    category: DIODE,
    refPrefix: 'DS',
    params: [
      selectParam('kind', '種類', Object.entries(SEGMENT).map(([k, v]) => [k, v.label]), '1-0.56'),
      colorParam(['red', 'green', 'yellow', 'blue', 'white'], { label: '表示の色' }),
      namesParam(),
    ],
    generate: (p) => {
      const s = SEGMENT[str(p, 'kind', '1-0.56')] ?? SEGMENT['1-0.56'];
      const names = pinNames(str(p, 'pinNames', ''), s.perRow * 2);
      // 表示を正面から見て、下の列を左から右、上の列を右から左
      const pins = names.map((name, i) => pin(i + 1, i < s.perRow ? i : 2 * s.perRow - 1 - i, i < s.perRow ? 0 : -s.rowSpan, name));
      const cx = (s.perRow - 1) / 2;
      const digits = Array.from({ length: s.digits }, (_, i): BodyShape => ({
        type: 'text',
        x: cx + (i - (s.digits - 1) / 2) * mm(12.6),
        y: -s.rowSpan / 2 + 1.6,
        text: '8',
        size: 4.6,
        fill: hex(p, 'red'),
      }));
      return geometry(pins, { type: 'multi', shapes: [{ type: 'rect', rect: box(cx, -s.rowSpan / 2, s.w, s.h), fill: '#26282b' }, ...digits] });
    },
  },
  {
    id: 'led-bar',
    name: 'バー LED（10 点）',
    category: DIODE,
    refPrefix: 'DS',
    params: [colorParam(['red', 'green', 'yellow', 'blue'], { label: '表示の色' })],
    generate: (p) => {
      const pins = dualPins(20, 3).map((q, i) => ({ ...q, name: i < 10 ? `A${i + 1}` : `K${20 - i}` }));
      const bars = Array.from({ length: 10 }, (_, i): BodyShape => ({ type: 'mark', rect: box(1.5, i, 5, 1.5), fill: hex(p, 'red') }));
      return geometry(pins, { type: 'multi', shapes: [{ type: 'rect', rect: box(1.5, 4.5, 10.16, 25.4), fill: '#e8e8e4' }, ...bars] });
    },
  },
  {
    id: 'to92',
    name: 'トランジスタ等（TO-92）',
    category: IC,
    refPrefix: 'Q',
    values: ['2SC1815', '2SA1015', '2N3904', '2N7000', '78L05', 'LM35', 'DS18B20'],
    note: '図の下側が平らな面です。平らな面を手前にして、左から 1・2・3 番ピンです。',
    params: [namesParam('E,B,C', TO92_PINS)],
    generate: (p) =>
      geometry(rowPins(3, pinNames(str(p, 'pinNames', 'E,B,C'), 3)), {
        type: 'to92',
        rect: { x0: 1 - mm(2.45), y0: -mm(2.48), x1: 1 + mm(2.45), y1: mm(1.75) },
        fill: '#33363b',
      }),
  },
  {
    id: 'to220',
    name: 'パワー IC・トランジスタ（TO-220 等）',
    category: IC,
    refPrefix: 'U',
    values: ['7805', '7812', 'LM317', '2SK2232'],
    note: '図の上側が放熱板です。文字のある面を手前にして、左から 1・2・3 番ピンです。',
    params: [
      selectParam('package', 'サイズ', Object.entries(POWER).map(([k, v]) => [k, v.label]), 'to-220'),
      selectParam('mount', '取り付け方', [['standing', '立てる'], ['flat', '寝かせる（放熱板が下）']], 'standing'),
      namesParam('IN,GND,OUT', POWER_PINS),
    ],
    generate: (p) => {
      const t = POWER[str(p, 'package', 'to-220')] ?? POWER['to-220'];
      const pins = rowPins(3, pinNames(str(p, 'pinNames', 'IN,GND,OUT'), 3), t.step);
      const cx = t.step;
      const [x0, x1] = [cx - mm(t.w) / 2, cx + mm(t.w) / 2];
      if (p.mount !== 'flat') return geometry(pins, { type: 'to220', rect: { x0, y0: -mm(t.back), x1, y1: mm(t.front) }, fill: '#33363b' });
      const y1 = -mm(3.8);
      const y0 = y1 - mm(t.lie);
      const shapes: BodyShape[] = [
        ...pins.map((q): BodyShape => ({ type: 'lead', from: [q.x, 0], to: [q.x, y1] })),
        { type: 'rect', rect: { x0, y0, x1, y1 }, fill: '#33363b' },
        { type: 'mark', rect: { x0, y0, x1, y1: y0 + mm(t.lie * 0.4) }, fill: '#b8bcc2' },
        { type: 'mark', rect: box(cx, y0 + mm(2.9), 3.6, 3.6), fill: '#eeede9', round: true },
      ];
      return geometry(pins, { type: 'multi', shapes });
    },
  },
  {
    id: 'dip',
    name: 'IC・IC ソケット（DIP）',
    category: IC,
    refPrefix: 'U',
    values: ['NE555', 'LM358', 'LM393', '74HC04', '74HC595', 'ATmega328P', 'PC817'],
    params: [
      selectParam('kind', '種類', [['ic', 'IC'], ['socket', 'IC ソケット']], 'ic'),
      intParam('pins', 'ピン数', 4, 64, 8, 2),
      selectParam('rowSpan', '列の間隔', [[3, '3 穴（300mil）'], [4, '4 穴（400mil）'], [6, '6 穴（600mil）'], [9, '9 穴（900mil）']], 3),
      namesParam(),
    ],
    normalize: (p, changed) => {
      const pins = 2 * Math.ceil(int(p, 'pins', 8, 4, 64) / 2);
      // 28 ピンは 300mil と 600mil の両方があるので、変えずに任せる
      if (changed !== 'pins') return { ...p, pins };
      return { ...p, pins, rowSpan: pins >= 64 ? 9 : pins >= 32 ? 6 : pins <= 20 ? 3 : p.rowSpan };
    },
    generate: (p) => {
      const n = 2 * Math.ceil(int(p, 'pins', 8, 4, 64) / 2);
      const span = num(p, 'rowSpan', 3);
      const half = n / 2;
      const pins = dualPins(n, span, pinNames(str(p, 'pinNames', ''), n));
      if (p.kind === 'socket') {
        const rect = { x0: -0.5, y0: -0.5, x1: span + 0.5, y1: half - 0.5 };
        const shapes: BodyShape[] = [
          { type: 'rect', rect, notch: true, fill: '#3b3f45' },
          { type: 'mark', rect: { x0: 0.6, y0: 0.1, x1: span - 0.6, y1: half - 1.1 }, fill: '#e3e1db' },
        ];
        return geometry(pins, { type: 'multi', shapes: half > 2 ? shapes : shapes.slice(0, 1) });
      }
      return geometry(pins, { type: 'rect', rect: { x0: 0.25, y0: -0.6, x1: span - 0.25, y1: half - 0.4 }, notch: true, fill: '#3c3f44' });
    },
  },
];
