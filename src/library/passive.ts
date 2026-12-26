import { box, colorParam, COLORS, geometry, hex, intParam, int, mm, num, pin, pinNames, pitchFor, rowPins, selectParam, spanParam, str, twoPins, namesParam } from './helpers';
import type { BodyShape, FootprintDef, FpGeometry, Params } from './types';

// 寸法は KiCad の標準フットプリントの外形に合わせている

const RESISTOR = '抵抗・可変抵抗';
const CAPACITOR = 'コンデンサ・コイル';

const STANDING = (p: Params): boolean => p.mount === 'standing';
const mountParam = selectParam('mount', '取り付け方', [['flat', '寝かせる'], ['standing', '立てる']], 'flat');

/** 両側からリードが出る円筒形の部品。立てた場合は 1 番ピンの上に本体が立つ */
export function axialGeometry(span: number, lengthMm: number, diaMm: number, standing: boolean, fill: string, opts: { names?: [string, string]; band?: string } = {}): FpGeometry {
  const pins = twoPins(span, ...(opts.names ?? ['', '']));
  if (standing) {
    const shapes: BodyShape[] = [
      { type: 'circle', cx: 0, cy: 0, r: mm(diaMm) / 2, fill },
      { type: 'lead', from: [0, 0], to: [span, 0] },
    ];
    return geometry(pins, { type: 'multi', shapes });
  }
  return geometry(pins, { type: 'axial', rect: box(span / 2, 0, lengthMm, diaMm), fill, band: opts.band });
}

/** 寝かせるときは、本体がリードの間に収まる間隔にする */
export const axialSpan = (p: Params, lengthMm: number, def: number): number => {
  const span = int(p, 'span', def, 1, 12);
  return STANDING(p) ? span : Math.max(span, pitchFor(lengthMm + 0.6));
};

const RES_SIZE: Record<string, [string, number, number]> = {
  '1/8': ['1/8W（3.6×1.6mm）', 3.6, 1.6],
  '1/4': ['1/4W（6.3×2.5mm）', 6.3, 2.5],
  '1/2': ['1/2W（9×3.2mm）', 9, 3.2],
  '1': ['1W（11.9×4.5mm）', 11.9, 4.5],
  '2': ['2W（17×6mm）', 17, 6],
};
const RES_BODY: Record<string, [string, string]> = {
  carbon: ['カーボン（肌色）', '#d8b98a'],
  metal: ['金属皮膜（水色）', '#8fc1d9'],
  oxide: ['酸化金属（灰色）', '#a9acb0'],
  cement: ['セメント（白）', '#ecebe4'],
};
const resSize = (p: Params) => RES_SIZE[str(p, 'watt', '1/4')] ?? RES_SIZE['1/4'];

const capSpan: Record<string, number> = { '4': 1, '5': 1, '6.3': 1, '8': 1, '10': 2, '12.5': 2, '16': 3, '18': 3 };
const FILM: Record<string, [string, number, number, number]> = {
  '7.2x2.5': ['7.2×2.5mm（足 5mm）', 7.2, 2.5, 2],
  '7.2x3.5': ['7.2×3.5mm（足 5mm）', 7.2, 3.5, 2],
  '10x4': ['10×4mm（足 7.5mm）', 10, 4, 3],
  '13x5': ['13×5mm（足 10mm）', 13, 5, 4],
  '18x6': ['18×6mm（足 15mm）', 18, 6, 6],
};
const CERAMIC: Record<string, [string, number, number]> = {
  '4x2.5': ['積層 4×2.5mm', 4, 2.5],
  '5x2.5': ['積層・円板 5×2.5mm', 5, 2.5],
  '7x2.5': ['円板 φ7×2.5mm', 7, 2.5],
  '10x3': ['円板 φ10×3mm', 10, 3],
};
const TRIMMER: Record<string, { label: string; w: number; h: number; pins: [number, number][]; cx: number; cy: number; many?: boolean }> = {
  inline: { label: '1 回転 9.5×4.8mm・直線', w: 9.53, h: 4.83, pins: [[0, 0], [1, 0], [2, 0]], cx: 1, cy: 0 },
  multi: { label: '多回転 9.5×4.8mm・直線（3296W 型）', w: 9.53, h: 4.83, pins: [[0, 0], [1, 0], [2, 0]], cx: 1, cy: 0, many: true },
  square: { label: '1 回転 9.5×9.5mm・三角（3386P 型）', w: 9.53, h: 9.53, pins: [[0, 0], [1, -1], [2, 0]], cx: 1, cy: 0 },
  triangle: { label: '1 回転 6.4×7mm・三角（RM-065 型）', w: 6.4, h: 7, pins: [[0, 0], [1, -2], [2, 0]], cx: 1, cy: -0.87 },
};

const E = ['10', '22', '47', '100', '220', '330', '470', '1k', '2.2k', '3.3k', '4.7k', '10k', '22k', '47k', '100k', '220k', '470k', '1M'];

export const PASSIVE: FootprintDef[] = [
  {
    id: 'resistor-axial',
    name: '抵抗',
    category: RESISTOR,
    refPrefix: 'R',
    values: E,
    params: [
      selectParam('watt', 'サイズ', Object.entries(RES_SIZE).map(([k, v]) => [k, v[0]]), '1/4'),
      selectParam('body', '種類', Object.entries(RES_BODY).map(([k, v]) => [k, v[0]]), 'carbon'),
      mountParam,
      spanParam(1, 12, 4),
    ],
    normalize: (p, changed) => {
      const min = STANDING(p) ? 1 : 0;
      // 立てると決めたときは、いちばん小さく収まる間隔から始める
      if (changed === 'mount' && min) return { ...p, span: pitchFor(resSize(p)[2] / 2 + 1) };
      return { ...p, span: axialSpan(p, resSize(p)[1], 4) };
    },
    generate: (p) => axialGeometry(axialSpan(p, resSize(p)[1], 4), resSize(p)[1], resSize(p)[2], STANDING(p), (RES_BODY[str(p, 'body', 'carbon')] ?? RES_BODY.carbon)[1]),
  },
  {
    id: 'resistor-array',
    name: '集合抵抗',
    category: RESISTOR,
    refPrefix: 'RN',
    resizable: true,
    values: ['330', '1k', '4.7k', '10k'],
    note: '1 番ピンが共通端子のタイプです。',
    params: [intParam('count', 'ピン数', 3, 14, 9), colorParam(['black', 'blue', 'yellow', 'red'])],
    generate: (p) => {
      const n = int(p, 'count', 9, 3, 14);
      return geometry(rowPins(n, ['COM']), { type: 'rect', rect: box((n - 1) / 2, 0, (n - 1) * 2.54 + 2.55, 2.5), fill: hex(p, 'black') });
    },
  },
  {
    id: 'trimmer',
    name: '半固定抵抗',
    category: RESISTOR,
    refPrefix: 'VR',
    values: ['1k', '5k', '10k', '20k', '50k', '100k'],
    params: [
      selectParam('layout', '形', Object.entries(TRIMMER).map(([k, v]) => [k, v.label]), 'inline'),
      colorParam(['blue', 'white', 'yellow', 'black']),
    ],
    generate: (p) => {
      const t = TRIMMER[str(p, 'layout', 'inline')] ?? TRIMMER.inline;
      const knob: BodyShape = t.many
        ? { type: 'button', cx: t.cx + 1.3, cy: t.cy - 0.45, r: mm(1.2), fill: COLORS.gold[1] }
        : { type: 'button', cx: t.cx, cy: t.cy, r: mm(Math.min(t.w, t.h) * 0.3), fill: '#e9e6da' };
      return geometry(
        t.pins.map(([x, y], i) => pin(i + 1, x, y, i === 1 ? 'W' : '')),
        { type: 'multi', shapes: [{ type: 'rect', rect: box(t.cx, t.cy, t.w, t.h), fill: hex(p, 'blue') }, knob] },
      );
    },
  },
  {
    id: 'potentiometer',
    name: 'ボリューム（基板用 9mm 角）',
    category: RESISTOR,
    refPrefix: 'VR',
    values: ['1k', '10k', '50k', '100k'],
    note: '固定用の足は 2.54mm の穴に合わないため、曲げるか切って使います。',
    params: [],
    generate: () =>
      // RK09K 型: 端子から本体まで 1mm、本体 12×9.8mm
      geometry(rowPins(3, ['', 'W']), {
        type: 'multi',
        shapes: [
          { type: 'rect', rect: { x0: 1 - mm(4.9), y0: -mm(13), x1: 1 + mm(4.9), y1: -mm(1) }, fill: '#a3a8af' },
          { type: 'button', cx: 1, cy: -mm(7.5), r: mm(3), fill: '#2f3338' },
        ],
      }),
  },
  {
    id: 'ceramic-cap',
    name: 'セラミックコンデンサ',
    category: CAPACITOR,
    refPrefix: 'C',
    values: ['10pF', '22pF', '100pF', '1nF', '10nF', '100nF', '1uF', '10uF'],
    params: [
      selectParam('size', 'サイズ', Object.entries(CERAMIC).map(([k, v]) => [k, v[0]]), '5x2.5'),
      colorParam(['orange', 'blue', 'yellow', 'brown']),
      spanParam(1, 4, 2),
    ],
    generate: (p) => {
      const [, w, h] = CERAMIC[str(p, 'size', '5x2.5')] ?? CERAMIC['5x2.5'];
      const span = int(p, 'span', 2, 1, 4);
      return geometry(twoPins(span), { type: 'rect', rect: box(span / 2, 0, w, h), fill: hex(p, 'orange') });
    },
  },
  {
    id: 'film-cap',
    name: 'フィルムコンデンサ',
    category: CAPACITOR,
    refPrefix: 'C',
    values: ['1nF', '10nF', '47nF', '100nF', '220nF', '470nF', '1uF'],
    params: [
      selectParam('size', 'サイズ', Object.entries(FILM).map(([k, v]) => [k, v[0]]), '7.2x2.5'),
      colorParam(['red', 'yellow', 'blue', 'green', 'gray']),
      spanParam(1, 8, 2),
    ],
    normalize: (p, changed) => (changed === 'size' ? { ...p, span: (FILM[str(p, 'size', '')] ?? FILM['7.2x2.5'])[3] } : p),
    generate: (p) => {
      const [, w, h] = FILM[str(p, 'size', '7.2x2.5')] ?? FILM['7.2x2.5'];
      const span = int(p, 'span', 2, 1, 8);
      return geometry(twoPins(span), { type: 'rect', rect: box(span / 2, 0, w, h), fill: hex(p, 'red') });
    },
  },
  {
    id: 'electrolytic-cap',
    name: '電解コンデンサ',
    category: CAPACITOR,
    refPrefix: 'C',
    values: ['1uF', '4.7uF', '10uF', '22uF', '47uF', '100uF', '220uF', '470uF', '1000uF', '2200uF'],
    params: [
      selectParam('diameter', '直径', Object.keys(capSpan).map((d): [number, string] => [Number(d), `φ${d}mm`]).sort((a, b) => a[0] - b[0]), 5),
      colorParam(['blue', 'black', 'green', 'gold', 'purple']),
      selectParam('mount', '取り付け方', [['standing', '立てる'], ['flat', '寝かせる']], 'standing'),
      { ...intParam('length', '高さ（mm）', 5, 50, 11), showIf: (p) => p.mount === 'flat' },
      spanParam(1, 4, 1),
    ],
    normalize: (p, changed) => (changed === 'diameter' ? { ...p, span: capSpan[String(p.diameter)] ?? 1 } : p),
    generate: (p) => {
      const span = int(p, 'span', 1, 1, 4);
      const d = num(p, 'diameter', 5);
      const fill = hex(p, 'blue');
      const pins = twoPins(span, '+', '-');
      if (p.mount === 'flat') {
        // 足を根元で曲げて、本体を奥（上）に倒す
        const y1 = -mm(2);
        const rect = { x0: span / 2 - mm(d) / 2, y0: y1 - mm(int(p, 'length', 11, 5, 50)), x1: span / 2 + mm(d) / 2, y1 };
        return geometry(
          pins,
          { type: 'multi', shapes: [{ type: 'lead', from: [0, 0], to: [0, y1] }, { type: 'lead', from: [span, 0], to: [span, y1] }, { type: 'rect', rect, fill }] },
          { plusPin: '1' },
        );
      }
      return geometry(pins, { type: 'circle', cx: span / 2, cy: 0, r: mm(d) / 2, fill }, { plusPin: '1' });
    },
  },
  {
    id: 'tantalum-cap',
    name: 'タンタルコンデンサ',
    category: CAPACITOR,
    refPrefix: 'C',
    values: ['1uF', '4.7uF', '10uF', '22uF', '47uF'],
    params: [colorParam(['orange', 'yellow', 'blue']), spanParam(1, 2, 1)],
    generate: (p) => {
      const span = int(p, 'span', 1, 1, 2);
      return geometry(twoPins(span, '+', '-'), { type: 'circle', cx: span / 2, cy: 0, r: mm(4.5) / 2, fill: hex(p, 'orange') }, { plusPin: '1' });
    },
  },
  {
    id: 'inductor-axial',
    name: 'インダクタ（抵抗型）',
    category: CAPACITOR,
    refPrefix: 'L',
    values: ['10uH', '22uH', '47uH', '100uH', '220uH', '1mH'],
    params: [
      selectParam('watt', 'サイズ', [['1/4', '6.3×2.5mm'], ['1/2', '9×3.2mm'], ['1', '11.9×4.5mm']], '1/4'),
      mountParam,
      spanParam(1, 12, 4),
    ],
    normalize: (p) => ({ ...p, span: axialSpan(p, resSize(p)[1], 4) }),
    generate: (p) => axialGeometry(axialSpan(p, resSize(p)[1], 4), resSize(p)[1], resSize(p)[2], STANDING(p), '#6aa06a'),
  },
  {
    id: 'inductor-radial',
    name: 'インダクタ（円筒型）',
    category: CAPACITOR,
    refPrefix: 'L',
    values: ['10uH', '22uH', '47uH', '100uH', '220uH', '470uH', '1mH'],
    params: [
      selectParam('diameter', '直径', [6, 8, 8.7, 10, 13, 16, 20].map((d): [number, string] => [d, `φ${d}mm`]), 8),
      colorParam(['green', 'black', 'gray']),
      spanParam(1, 6, 2),
    ],
    generate: (p) => {
      const span = int(p, 'span', 2, 1, 6);
      return geometry(twoPins(span), { type: 'circle', cx: span / 2, cy: 0, r: mm(num(p, 'diameter', 8)) / 2, fill: hex(p, 'green') });
    },
  },
  {
    id: 'generic-1row',
    name: '自由に作る（1 列）',
    category: '自由に作る',
    refPrefix: 'M',
    resizable: true,
    note: '一覧にない部品やセンサ基板などを、ピン数と実寸を入れて作れます。',
    params: [
      { key: 'title', label: '名前', type: 'text', default: '' },
      intParam('count', 'ピン数', 1, 40, 4),
      { key: 'width', label: '本体の幅（mm）', type: 'mm', min: 1, max: 200, default: 12 },
      { key: 'depth', label: '本体の奥行（mm）', type: 'mm', min: 1, max: 200, default: 8 },
      { key: 'offset', label: 'ピンから本体の手前の端まで（mm）', type: 'mm', min: -200, max: 200, default: 2 },
      colorParam(['blue', 'green', 'black', 'red', 'white', 'yellow', 'purple', 'gray']),
      namesParam(),
    ],
    generate: (p) => {
      const n = int(p, 'count', 4, 1, 40);
      const w = Math.max(1, num(p, 'width', 12));
      const y1 = mm(num(p, 'offset', 2));
      const cx = (n - 1) / 2;
      const rect = { x0: cx - mm(w) / 2, y0: y1 - mm(Math.max(1, num(p, 'depth', 8))), x1: cx + mm(w) / 2, y1 };
      const title = str(p, 'title', '');
      const shapes: BodyShape[] = [{ type: 'rect', rect, fill: hex(p, 'blue') }];
      if (title) shapes.push({ type: 'text', x: cx, y: rect.y0 + 0.55, text: title, fill: '#ffffff' });
      return geometry(rowPins(n, pinNames(str(p, 'pinNames', ''), n)), { type: 'multi', shapes });
    },
  },
  {
    id: 'generic-2row',
    name: '自由に作る（2 列）',
    category: '自由に作る',
    refPrefix: 'M',
    note: '一覧にないモジュールやマイコンボードなどを作れます。ピン番号は左列の上から下、右列の下から上（IC と同じ）です。',
    params: [
      { key: 'title', label: '名前', type: 'text', default: '' },
      intParam('count', '片側のピン数', 1, 40, 8),
      intParam('rowSpan', '列の間隔（穴）', 1, 30, 6),
      { key: 'width', label: '本体の幅（mm）', type: 'mm', min: 1, max: 200, default: 18 },
      { key: 'depth', label: '本体の長さ（mm）', type: 'mm', min: 1, max: 200, default: 21 },
      colorParam(['blue', 'green', 'black', 'red', 'white', 'yellow', 'purple', 'gray']),
      namesParam(),
    ],
    generate: (p) => {
      const n = int(p, 'count', 8, 1, 40);
      const span = int(p, 'rowSpan', 6, 1, 30);
      const names = pinNames(str(p, 'pinNames', ''), n * 2);
      const pins = Array.from({ length: n * 2 }, (_, i) => ({
        ...pin(i + 1, i < n ? 0 : span, i < n ? i : 2 * n - 1 - i, names[i]),
        labelDir: (i < n ? 1 : -1) as 1 | -1,
      }));
      const rect = box(span / 2, (n - 1) / 2, Math.max(1, num(p, 'width', 18)), Math.max(1, num(p, 'depth', 21)));
      const title = str(p, 'title', '');
      const shapes: BodyShape[] = [{ type: 'rect', rect, fill: hex(p, 'blue') }];
      if (title) shapes.push({ type: 'text', x: span / 2, y: rect.y0 + 0.55, text: title, fill: '#ffffff' });
      return geometry(pins, { type: 'multi', shapes });
    },
  },
];
