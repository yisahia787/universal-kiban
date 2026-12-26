import type { Board, BoardTerminal, Hole, HoleOffset, Part, Placement, Side } from '../model/types';
import { holeKey, inBoard, pinsAt, viewX } from './geometry';

interface Cache {
  missing: Board['missing'];
  offsets: Board['offsets'];
  terminals: Board['terminals'];
  missingSet: Set<string>;
  offsetMap: Map<string, HoleOffset>;
  terminalMap: Map<string, BoardTerminal>;
}

const caches = new WeakMap<Board, Cache>();

function cacheOf(b: Board): Cache {
  let c = caches.get(b);
  if (!c || c.missing !== b.missing || c.offsets !== b.offsets || c.terminals !== b.terminals) {
    c = {
      missing: b.missing,
      offsets: b.offsets,
      terminals: b.terminals,
      missingSet: new Set((b.missing ?? []).map(([x, y]) => holeKey(x, y))),
      offsetMap: new Map((b.offsets ?? []).map((o) => [holeKey(o.x, o.y), o])),
      terminalMap: new Map((b.terminals ?? []).map((t) => [holeKey(t.x, t.y), t])),
    };
    caches.set(b, c);
  }
  return c;
}

/** 実物に穴がある位置か */
export const isHole = (b: Board, x: number, y: number): boolean => inBoard(b, x, y) && !(b.missing?.length && cacheOf(b).missingSet.has(holeKey(x, y)));

/** 格子からずれている穴か */
export const isOffset = (b: Board, x: number, y: number): boolean => !!b.offsets?.length && cacheOf(b).offsetMap.has(holeKey(x, y));

/** 穴の実際の位置（部品面から見た座標。格子どおりなら整数） */
export function holePos(b: Board, x: number, y: number): [number, number] {
  const o = b.offsets?.length ? cacheOf(b).offsetMap.get(holeKey(x, y)) : undefined;
  return o ? [x + o.dx, y + o.dy] : [x, y];
}

/** その面から見た、穴の実際の位置 */
export function viewPos(b: Board, side: Side, x: number, y: number): [number, number] {
  const [px, py] = holePos(b, x, y);
  return [viewX(b, side, px), py];
}

/** 指した位置にいちばん近い穴。近くに穴がなければ格子の位置をそのまま返す */
export function nearestHole(b: Board, px: number, py: number): Hole {
  const rx = Math.round(px);
  const ry = Math.round(py);
  if (!b.offsets?.length && !b.missing?.length) return [rx, ry];
  let best: Hole = [rx, ry];
  let dist = isHole(b, rx, ry) && !isOffset(b, rx, ry) ? Math.hypot(rx - px, ry - py) : 0.75;
  for (let y = ry - 1; y <= ry + 1; y++) {
    for (let x = rx - 1; x <= rx + 1; x++) {
      if (!isHole(b, x, y)) continue;
      const [hx, hy] = holePos(b, x, y);
      const d = Math.hypot(hx - px, hy - py);
      if (d < dist) [best, dist] = [[x, y], d];
    }
  }
  return best;
}

export const terminalAt = (b: Board, x: number, y: number): BoardTerminal | undefined => (b.terminals?.length ? cacheOf(b).terminalMap.get(holeKey(x, y)) : undefined);

/** 格子からずれた穴に挿した部品の、格子に対する位置のずれと、ピンごとのずれの差 */
export function partShift(b: Board, part: Part, pl: Placement, given?: { x: number; y: number }[]): { dx: number; dy: number; spread: number } {
  if (!b.offsets?.length) return { dx: 0, dy: 0, spread: 0 };
  const pins = given ?? pinsAt(part, pl);
  if (!pins.length) return { dx: 0, dy: 0, spread: 0 };
  const ds = pins.map((p) => {
    const o = cacheOf(b).offsetMap.get(holeKey(p.x, p.y));
    return o ? [o.dx, o.dy] : [0, 0];
  });
  const [fx, fy] = ds[0];
  if (ds.every(([x, y]) => Math.abs(x - fx) < 1e-9 && Math.abs(y - fy) < 1e-9)) return { dx: fx, dy: fy, spread: 0 };
  const dx = ds.reduce((n, d) => n + d[0], 0) / ds.length;
  const dy = ds.reduce((n, d) => n + d[1], 0) / ds.length;
  return { dx, dy, spread: Math.max(...ds.map(([x, y]) => Math.hypot(x - dx, y - dy))) };
}

/** 基板の端（部品面から見た座標、ピッチ単位） */
export function boardRect(b: Board): { x0: number; y0: number; x1: number; y1: number } {
  const mx = b.marginMm / b.pitchMm;
  const my = (b.marginYMm ?? b.marginMm) / b.pitchMm;
  return {
    x0: -mx,
    y0: -my,
    x1: b.widthMm !== undefined ? b.widthMm / b.pitchMm - mx : b.cols - 1 + mx,
    y1: b.heightMm !== undefined ? b.heightMm / b.pitchMm - my : b.rows - 1 + my,
  };
}

/** その面から見た基板の端 */
export function viewRect(b: Board, side: Side): { x0: number; y0: number; x1: number; y1: number } {
  const r = boardRect(b);
  return side === 'top' ? r : { ...r, x0: b.cols - 1 - r.x1, x1: b.cols - 1 - r.x0 };
}

/** プリセットを外して普通の長方形の基板に戻すときに消す項目 */
export const PLAIN_BOARD: Partial<Board> = {
  preset: undefined,
  mountingHoles: [],
  widthMm: undefined,
  heightMm: undefined,
  outlineMm: undefined,
  missing: undefined,
  offsets: undefined,
  tracks: undefined,
  exposedTracks: undefined,
  terminals: undefined,
};
