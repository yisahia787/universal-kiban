import type { BodyShape, FpGeometry, FpPin, ParamSpec, Params, Rect } from './types';

export const num = (p: Params, k: string, d: number): number => {
  const v = Number(p[k]);
  return Number.isFinite(v) ? v : d;
};
export const int = (p: Params, k: string, d: number, min: number, max: number): number => Math.max(min, Math.min(max, Math.round(num(p, k, d))));
export const str = (p: Params, k: string, d: string): string => (p[k] === undefined || p[k] === '' ? d : String(p[k]));

/** mm → ピッチ単位 */
export const mm = (v: number): number => v / 2.54;

/** mm の長さを収めるのに必要な穴の間隔 */
export const pitchFor = (lengthMm: number): number => Math.ceil(mm(lengthMm) - 0.02);

export const pinNames = (text: string, count: number): string[] => {
  const names = text.split(',').map((s) => s.trim());
  return Array.from({ length: count }, (_, i) => names[i] ?? '');
};

/** 中心と大きさ（mm）から矩形を作る */
export const box = (cx: number, cy: number, wMm: number, hMm: number): Rect => ({
  x0: cx - mm(wMm) / 2,
  y0: cy - mm(hMm) / 2,
  x1: cx + mm(wMm) / 2,
  y1: cy + mm(hMm) / 2,
});

const union = (a: Rect | null, b: Rect): Rect =>
  a ? { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1) } : b;

function shapeBounds(s: BodyShape): Rect | null {
  switch (s.type) {
    case 'multi':
      return s.shapes.reduce<Rect | null>((r, c) => {
        const b = shapeBounds(c);
        return b ? union(r, b) : r;
      }, null);
    case 'circle':
      return { x0: s.cx - s.r, y0: s.cy - s.r, x1: s.cx + s.r, y1: s.cy + s.r };
    case 'lead': {
      const [xs, ys] = [0, 1].map((i) => [s.from[i], s.to[i]]);
      return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
    }
    case 'text':
    case 'button':
    case 'mark':
      return null;
    default:
      return s.rect;
  }
}

/** 本体とピンを囲む範囲を求めて、フットプリントにまとめる */
export function geometry(pins: FpPin[], shape: BodyShape, extra: Partial<FpGeometry> = {}): FpGeometry {
  let bounds = shapeBounds(shape);
  for (const p of pins) bounds = union(bounds, { x0: p.x - 0.3, y0: p.y - 0.3, x1: p.x + 0.3, y1: p.y + 0.3 });
  return { pins, bounds: bounds!, shape, ...extra };
}

export const pin = (n: number | string, x: number, y: number, name = ''): FpPin => ({ num: String(n), name, x, y });

/** 2 本足。1 番ピンが原点、2 番ピンが右 */
export const twoPins = (span: number, a = '', b = ''): FpPin[] => [pin(1, 0, 0, a), pin(2, span, 0, b)];

/** 1 列に並ぶピン */
export const rowPins = (count: number, names: string[] = [], step = 1): FpPin[] => Array.from({ length: count }, (_, i) => pin(i + 1, i * step, 0, names[i]));

/** DIP と同じ並び（左列を下へ、右列を上へ） */
export function dualPins(count: number, rowSpan: number, names: string[] = []): FpPin[] {
  const half = count / 2;
  return Array.from({ length: count }, (_, i) => pin(i + 1, i < half ? 0 : rowSpan, i < half ? i : count - 1 - i, names[i]));
}

// ---- よく使う項目 ----

export const COLORS = {
  red: ['赤', '#d9403a'],
  green: ['緑', '#3aa655'],
  yellow: ['黄', '#f2c81e'],
  orange: ['橙', '#f28a1e'],
  blue: ['青', '#2f7bd9'],
  white: ['白', '#f3f3ef'],
  black: ['黒', '#2b2b2b'],
  gray: ['灰', '#9aa0a6'],
  brown: ['茶', '#8a5a33'],
  purple: ['紫', '#8450b8'],
  pink: ['ピンク', '#ef8fb5'],
  clear: ['透明', '#e3eaee'],
  natural: ['ナチュラル（白）', '#f4f1e6'],
  gold: ['金', '#c9a43a'],
  silver: ['銀', '#c3c8ce'],
} as const satisfies Record<string, readonly [string, string]>;

export type ColorName = keyof typeof COLORS;

export function colorParam(names: ColorName[], opts: { key?: string; label?: string; showIf?: ParamSpec['showIf'] } = {}): ParamSpec {
  return {
    key: opts.key ?? 'color',
    label: opts.label ?? '色',
    type: 'color',
    options: names.map((n) => ({ value: n, label: COLORS[n][0], hex: COLORS[n][1] })),
    default: names[0],
    showIf: opts.showIf,
  };
}

export const hex = (p: Params, fallback: ColorName, key = 'color'): string => (COLORS as Record<string, readonly [string, string]>)[String(p[key])]?.[1] ?? COLORS[fallback][1];

export const intParam = (key: string, label: string, min: number, max: number, def: number, step?: number): ParamSpec => ({ key, label, type: 'int', min, max, default: def, step });

export const spanParam = (min: number, max: number, def: number): ParamSpec => intParam('span', 'リード間隔（穴）', min, max, def);

export const selectParam = (key: string, label: string, options: [string | number, string][], def: string | number, showIf?: ParamSpec['showIf']): ParamSpec => ({
  key,
  label,
  type: 'select',
  options: options.map(([value, l]) => ({ value, label: l })),
  default: def,
  showIf,
});

export const namesParam = (def = '', suggestions?: { value: string; label: string }[]): ParamSpec => ({
  key: 'pinNames',
  label: 'ピン名（カンマ区切り）',
  type: 'text',
  default: def,
  suggestions,
});
