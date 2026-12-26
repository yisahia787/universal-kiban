import { box, colorParam, geometry, hex, int, intParam, mm, namesParam, num, pin, pinNames, rowPins, selectParam } from './helpers';
import type { BodyShape, FootprintDef, FpPin, Rect } from './types';

const CONNECTOR = 'コネクタ';

const HEADER_COLORS = ['black', 'white', 'red', 'blue', 'yellow', 'green'] as const;

/** ピンヘッダ・ピンソケット（端をドラッグして長さを変えられる） */
function headerDef(id: string, name: string, socket: boolean): FootprintDef {
  return {
    id,
    name,
    category: CONNECTOR,
    refPrefix: 'J',
    resizable: true,
    params: [
      intParam('count', '1 列のピン数', 1, 40, 4),
      selectParam('rows', '列数', [[1, '1 列'], [2, '2 列'], [3, '3 列']], 1),
      ...(socket ? [] : [selectParam('style', '形', [['straight', 'まっすぐ'], ['angle', 'L 型（横向き）']], 'straight')]),
      colorParam([...HEADER_COLORS]),
      namesParam(),
    ],
    generate: (p) => {
      const rows = int(p, 'rows', 1, 1, 3);
      const count = int(p, 'count', 4, 1, 40);
      const names = pinNames(String(p.pinNames ?? ''), rows * count);
      const pins: FpPin[] = [];
      for (let i = 0; i < count; i++) for (let r = 0; r < rows; r++) pins.push(pin(i * rows + r + 1, i, r, names[i * rows + r]));
      const fill = hex(p, 'black');
      const x = { x0: -0.5, x1: count - 0.5 };
      if (!socket && p.style === 'angle') {
        const lead = (i: number, from: number, to: number): BodyShape => ({ type: 'lead', from: [i, from], to: [i, to], gold: true });
        const shapes: BodyShape[] = [];
        for (let i = 0; i < count; i++) shapes.push(lead(i, rows - 1, -mm(1.5)), lead(i, -mm(4.04), -mm(10.04)));
        shapes.push({ type: 'rect', rect: { ...x, y0: -mm(4.04), y1: -mm(1.5) }, fill });
        return geometry(pins, { type: 'multi', shapes });
      }
      return geometry(pins, { type: 'rect', rect: { ...x, y0: -0.5, y1: rows - 0.5 }, fill });
    },
  };
}

/** 本体の外形と、両端のピンの X（どれもピッチ単位）から、壁の内側・切り欠きなどの形を決める */
type BoxDetail = (r: Rect, first: number, last: number, count: number) => Omit<Extract<BodyShape, { type: 'boxed' }>, 'type' | 'rect' | 'fill'>;

/** 箱型コネクタ。back / front はピンの中心から本体の端まで（mm） */
function boxedDef(o: {
  id: string;
  name: string;
  pitchMm: number;
  /** 両端のピンの外側に出る長さの合計 */
  extraMm: number;
  back: number;
  front: number;
  side?: { back: number; front: number };
  detail: BoxDetail;
  note?: string;
}): FootprintDef {
  return {
    id: o.id,
    name: o.name,
    category: CONNECTOR,
    refPrefix: 'CN',
    resizable: true,
    note: o.note,
    params: [
      intParam('count', '極数', 2, 16, 2),
      ...(o.side ? [selectParam('style', '向き', [['top', 'トップ型（上から挿す）'], ['side', 'サイド型（横から挿す）']], 'top')] : []),
      colorParam(['natural', 'black', 'red', 'blue', 'yellow', 'green']),
      namesParam('', [
        { value: 'GND,VCC', label: '電源' },
        { value: 'GND,VCC,SIG', label: 'センサ' },
        { value: 'GND,VCC,SDA,SCL', label: 'I2C' },
      ]),
    ],
    generate: (p) => {
      const n = int(p, 'count', 2, 2, 16);
      const w = (n - 1) * o.pitchMm + o.extraMm;
      const cx = (n - 1) / 2;
      const d = o.side && p.style === 'side' ? o.side : o;
      const rect = { x0: cx - mm(w) / 2, y0: -mm(d.back), x1: cx + mm(w) / 2, y1: mm(d.front) };
      const pins = rowPins(n, pinNames(String(p.pinNames ?? ''), n));
      const fill = hex(p, 'natural');
      if (d !== o) return geometry(pins, { type: 'rect', rect, fill });
      const half = mm(((n - 1) * o.pitchMm) / 2);
      return geometry(pins, { type: 'boxed', rect, ...o.detail(rect, cx - half, cx + half, n), fill });
    },
  };
}

// 以下の形は KiCad の公開データ（各社の図面に基づく）の寸法。y はピンの中心が 0 で、負が back 側

/** 切り欠きは、ピンから近い側（2.35mm 側）の壁の両端のピンの正面と、左右の壁にある */
const xhDetail: BoxDetail = (r, first, last) => {
  const w = mm(0.65);
  const end = (x0: number, x1: number): Rect => ({ x0, y0: -mm(1.7), x1, y1: -mm(0.2) });
  const back = (x: number): Rect => ({ x0: x - mm(0.75), y0: r.y0, x1: x + mm(0.75), y1: r.y0 + w });
  return {
    inner: { x0: r.x0 + w, y0: r.y0 + w, x1: r.x1 - w, y1: r.y1 - w },
    slots: [back(first), back(last), end(r.x0, r.x0 + w), end(r.x1 - w, r.x1)],
  };
};

/** ピンから遠い側（2.2mm 側）の壁が大きく開いていて、左右の壁にも切り欠きがある */
const ehDetail: BoxDetail = (r) => ({
  inner: { x0: r.x0 + mm(0.4), y0: r.y0 + mm(0.4), x1: r.x1 - mm(0.4), y1: mm(0.8) },
  slots: [
    { x0: r.x0, y0: 0, x1: r.x0 + mm(0.4), y1: mm(0.8) },
    { x0: r.x1 - mm(0.4), y0: 0, x1: r.x1, y1: mm(0.8) },
    { x0: r.x0 + mm(0.9), y0: mm(0.8), x1: r.x1 - mm(0.9), y1: r.y1 },
  ],
});

/** 2.88mm 側に抜け止めの壁があり、反対側にはピンごとに浅い切り欠きがある */
const kkDetail: BoxDetail = (r, first, last, n) => ({
  slots: Array.from({ length: n }, (_, i) => {
    const x = first + ((last - first) * i) / (n - 1);
    return { x0: x - mm(0.8), y0: r.y0, x1: x + mm(0.8), y1: r.y0 + mm(0.5) };
  }),
  lock: { x0: first, y0: mm(1.46), x1: last, y1: r.y1 },
});

export const CONNECTORS: FootprintDef[] = [
  headerDef('pin-header', 'ピンヘッダ', false),
  headerDef('pin-socket', 'ピンソケット', true),
  {
    id: 'terminal-block',
    name: '端子台',
    category: CONNECTOR,
    refPrefix: 'CN',
    params: [
      intParam('count', '極数', 2, 16, 2),
      selectParam('step', 'ピッチ', [[1, '2.54mm（奥行 6.2mm）'], [2, '5.08mm（奥行 9.8mm）']], 2),
      colorParam(['blue', 'green', 'black', 'gray']),
      namesParam(),
    ],
    generate: (p) => {
      const n = int(p, 'count', 2, 2, 16);
      const step = num(p, 'step', 2) === 1 ? 1 : 2;
      const cx = ((n - 1) * step) / 2;
      const [back, front] = step === 1 ? [3.1, 3.1] : [5.2, 4.6];
      const half = (n * step) / 2;
      const screws = Array.from({ length: n }, (_, i): BodyShape => ({ type: 'mark', rect: box(i * step, 0, step === 1 ? 1.8 : 3.4, step === 1 ? 1.8 : 3.4), fill: '#c3c8ce', round: true }));
      const rect = { x0: cx - half, y0: -mm(back), x1: cx + half, y1: mm(front) };
      return geometry(rowPins(n, pinNames(String(p.pinNames ?? ''), n), step), { type: 'multi', shapes: [{ type: 'rect', rect, fill: hex(p, 'blue') }, ...screws] });
    },
  },
  boxedDef({
    id: 'xh',
    name: 'XH コネクタ',
    pitchMm: 2.5,
    extraMm: 4.9,
    back: 2.35,
    front: 3.4,
    side: { back: 2.3, front: 9.2 },
    detail: xhDetail,
    note: 'ピッチは 2.5mm です。2.54mm の穴に合わせて置くので、極数が多いと少しきつくなります。',
  }),
  boxedDef({ id: 'eh', name: 'EH コネクタ', pitchMm: 2.5, extraMm: 5, back: 1.6, front: 2.2, detail: ehDetail, note: 'ピッチは 2.5mm です。2.54mm の穴に合わせて置くので、極数が多いと少しきつくなります。' }),
  boxedDef({ id: 'kk254', name: '2.54mm コネクタ（KK 254 型）', pitchMm: 2.54, extraMm: 2.54, back: 2.92, front: 2.88, detail: kkDetail }),
  {
    id: 'dc-jack',
    name: 'DC ジャック（2.1mm）',
    category: CONNECTOR,
    refPrefix: 'J',
    note: '端子が太く位置も 2.54mm からずれているため、穴を広げる必要があります。場所を確保する目安として使ってください。',
    params: [],
    generate: () =>
      geometry([pin(1, 0, 0, 'センター'), pin(2, 0, 2, 'スリーブ'), pin(3, 2, 1, 'スイッチ')], {
        type: 'multi',
        shapes: [
          { type: 'rect', rect: { x0: -mm(4.5), y0: -mm(0.8), x1: mm(4.5), y1: mm(13.7) }, fill: '#33363b' },
          { type: 'mark', rect: box(0, mm(12.4), 6.4, 2.4), fill: '#111315' },
        ],
      }),
  },
  {
    id: 'fuse-holder',
    name: 'ヒューズホルダ（5×20mm）',
    category: CONNECTOR,
    refPrefix: 'F',
    values: ['500mA', '1A', '2A', '3A'],
    params: [],
    generate: () =>
      geometry([pin(1, 0, 0), pin(2, 9, 0)], {
        type: 'multi',
        shapes: [
          { type: 'rect', rect: box(4.5, 0, 22.4, 9.4), fill: '#3b3f45' },
          { type: 'mark', rect: box(4.5, 0, 20, 5), fill: '#dfe6ea' },
        ],
      }),
  },
  {
    id: 'test-pin',
    name: 'テストピン（1 ピン）',
    category: CONNECTOR,
    refPrefix: 'TP',
    params: [colorParam(['white', 'red', 'black', 'yellow', 'green', 'blue'])],
    generate: (p) => geometry([pin(1, 0, 0)], { type: 'circle', cx: 0, cy: 0, r: 0.4, fill: hex(p, 'white') }),
  },
];
