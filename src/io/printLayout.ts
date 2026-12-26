export type Paper = 'A4' | 'A3';
export const PAPER_MM: Record<Paper, [number, number]> = { A4: [210, 297], A3: [297, 420] };

export const PAGE_MARGIN_MM = 10;
/** 見出しと 50mm の目盛りに使う高さ */
export const HEADER_MM = 24;
export const GAP_MM = 5;

export interface PrintPlan {
  orientation: 'portrait' | 'landscape';
  arrangement: 'row' | 'column' | 'pages';
  pages: number;
  /** 原寸で用紙に収まるか */
  fits: boolean;
}

/**
 * 図（mm）を原寸のまま用紙に収める置き方を選ぶ。縮小はしない。
 * 左右に並べる → 上下に並べる → 1 面ずつ別のページ の順に試す。
 */
export function planPrint(items: { w: number; h: number }[], paper: Paper): PrintPlan {
  const [short, long] = PAPER_MM[paper];
  const maxW = Math.max(...items.map((i) => i.w));
  const maxH = Math.max(...items.map((i) => i.h));
  const gap = GAP_MM * (items.length - 1);
  const sizes: [PrintPlan['arrangement'], number, number][] = [['row', items.reduce((n, i) => n + i.w, 0) + gap, maxH]];
  if (items.length > 1) {
    sizes.push(['column', maxW, items.reduce((n, i) => n + i.h, 0) + gap]);
    sizes.push(['pages', maxW, maxH]);
  }
  const area = (o: PrintPlan['orientation']) => {
    const [w, h] = o === 'portrait' ? [short, long] : [long, short];
    return [w - 2 * PAGE_MARGIN_MM, h - 2 * PAGE_MARGIN_MM - HEADER_MM];
  };
  for (const [arrangement, w, h] of sizes) {
    for (const orientation of ['portrait', 'landscape'] as const) {
      const [aw, ah] = area(orientation);
      if (w <= aw && h <= ah) return { orientation, arrangement, pages: arrangement === 'pages' ? items.length : 1, fits: true };
    }
  }
  return {
    orientation: maxW > maxH ? 'landscape' : 'portrait',
    arrangement: items.length > 1 ? 'pages' : 'row',
    pages: items.length,
    fits: false,
  };
}

/** 倍率補正（%）。範囲外や数値でない場合は 100 */
export function normalizeScale(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 80 && n <= 120 ? Math.round(n * 100) / 100 : 100;
}
