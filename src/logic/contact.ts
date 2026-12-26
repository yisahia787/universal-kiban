import type { BodyShape, Rect } from '../library/footprints';
import type { Board, BoardTrack, Hole, Part, Placement, Side, Wire } from '../model/types';
import { holePos } from './boardLayout';
import { boundsAt, localToTop, partGeometry, shiftRect } from './geometry';

type Pt = [number, number];

const EPS = 1e-9;

/** 2 つの線分が触れる点（離れていれば null）。同じ直線上で重なる場合は重なりの端の点 */
export function segmentContact(a: Pt, b: Pt, c: Pt, d: Pt): Pt | null {
  const rx = b[0] - a[0];
  const ry = b[1] - a[1];
  const sx = d[0] - c[0];
  const sy = d[1] - c[1];
  const qx = c[0] - a[0];
  const qy = c[1] - a[1];
  const den = rx * sy - ry * sx;
  if (Math.abs(den) > EPS) {
    const t = (qx * sy - qy * sx) / den;
    const u = (qx * ry - qy * rx) / den;
    return t >= -EPS && t <= 1 + EPS && u >= -EPS && u <= 1 + EPS ? [a[0] + rx * t, a[1] + ry * t] : null;
  }
  const len2 = rx * rx + ry * ry;
  if (len2 < EPS || Math.abs(qx * ry - qy * rx) > EPS) return null;
  const t0 = (qx * rx + qy * ry) / len2;
  const t1 = t0 + (sx * rx + sy * ry) / len2;
  const from = Math.max(0, Math.min(t0, t1));
  const to = Math.min(1, Math.max(t0, t1));
  return from <= to + EPS ? [a[0] + rx * from, a[1] + ry * from] : null;
}

/** 配線を囲む四角 */
export function wireBounds(w: Pick<Wire, 'points'>): Rect {
  const xs = w.points.map((p) => p[0]);
  const ys = w.points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** 銅箔パターンの経路（穴の実際の位置） */
export const trackPoints = (b: Board, t: BoardTrack): [number, number][] => t.path ?? t.holes.map(([x, y]) => holePos(b, x, y));

export const boundsTouch = (a: Rect, b: Rect): boolean => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;

/** 2 本の配線が触れる点。insulatedAt を渡すと、絶縁した所を横切るだけの接触は数えない */
export function wireContact(a: Pick<Wire, 'points'>, b: Pick<Wire, 'points'>, insulatedAt?: (p: Pt) => boolean): Pt | null {
  for (let i = 1; i < a.points.length; i++) {
    for (let j = 1; j < b.points.length; j++) {
      const [p0, p1, q0, q1] = [a.points[i - 1], a.points[i], b.points[j - 1], b.points[j]];
      const p = segmentContact(p0, p1, q0, q1);
      if (!p) continue;
      const parallel = Math.abs((p1[0] - p0[0]) * (q1[1] - q0[1]) - (p1[1] - p0[1]) * (q1[0] - q0[0])) < EPS;
      if (parallel || !insulatedAt?.(p)) return p;
    }
  }
  return null;
}

type Solid = { rect: Rect } | { cx: number; cy: number; r: number };

/** 基板に接する本体の形（部品面から見た座標）。上に載るモジュールの外形などは含めない */
function solids(shape: BodyShape, pl: Placement): Solid[] {
  switch (shape.type) {
    case 'multi':
      return shape.shapes.flatMap((s) => solids(s, pl));
    case 'outline':
    case 'text':
    case 'button':
    case 'lead':
    case 'mark':
      return [];
    case 'circle': {
      const [cx, cy] = localToTop(pl, shape.cx, shape.cy);
      return [{ cx, cy, r: shape.r }];
    }
    default:
      return [{ rect: boundsAt(pl, shape.rect) }];
  }
}

/** 配置済みの部品の本体。配線ごとに作り直さないよう、先に求めておく */
export interface PlacedBody {
  part: Part;
  side: Side;
  bounds: Rect;
  solids: Solid[];
  pins: { x: number; y: number }[];
}

/** pins は穴の実際の位置。shift は格子からずれた穴に挿したときの本体のずれ */
export function placedBody(part: Part, pl: Placement, pins: PlacedBody['pins'], shift = { dx: 0, dy: 0 }): PlacedBody {
  const geo = partGeometry(part);
  const moved = solids(geo.shape, pl).map((s) => ('rect' in s ? { rect: shiftRect(s.rect, shift) } : { ...s, cx: s.cx + shift.dx, cy: s.cy + shift.dy }));
  return { part, side: pl.side, bounds: shiftRect(boundsAt(pl, geo.bounds), shift), solids: moved, pins };
}

/** 線分のうち本体の内側にある長さ（ピッチ単位） */
function lengthInside(a: Hole, b: Hole, s: Solid): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  if (len === 0) return 0;
  let t0 = 0;
  let t1 = 1;
  if ('rect' in s) {
    for (const [p, d, lo, hi] of [
      [a[0], dx, s.rect.x0, s.rect.x1],
      [a[1], dy, s.rect.y0, s.rect.y1],
    ]) {
      if (d === 0) {
        if (p <= lo || p >= hi) return 0;
        continue;
      }
      const u = (lo - p) / d;
      const v = (hi - p) / d;
      t0 = Math.max(t0, Math.min(u, v));
      t1 = Math.min(t1, Math.max(u, v));
    }
  } else {
    const fx = a[0] - s.cx;
    const fy = a[1] - s.cy;
    const half = (fx * dx + fy * dy) / len;
    const disc = half * half - (fx * fx + fy * fy - s.r * s.r);
    if (disc <= 0) return 0;
    t0 = Math.max(0, (-half - Math.sqrt(disc)) / len);
    t1 = Math.min(1, (-half + Math.sqrt(disc)) / len);
  }
  return Math.max(0, t1 - t0) * len;
}

const contains = (s: Solid, x: number, y: number): boolean =>
  'rect' in s ? x > s.rect.x0 && x < s.rect.x1 && y > s.rect.y0 && y < s.rect.y1 : Math.hypot(x - s.cx, y - s.cy) < s.r;

/**
 * すずめっき線が同じ面の部品の本体の下を通っているか。
 * ピンが本体の内側にある部品（ピンヘッダなど）では、そのピンから外へ出る線は避けられないので許す。
 * ただし、同じ部品の別のピンの上も通る線は許さない。
 */
export function runsUnderBody(wire: Wire, body: PlacedBody): boolean {
  if (wire.kind !== 'bare' || body.side !== wire.side || !boundsTouch(wireBounds(wire), body.bounds)) return false;
  const touched = body.pins.filter((p) => wire.points.some((q, i) => i > 0 && segmentContact(wire.points[i - 1], q, [p.x, p.y], [p.x, p.y])));
  const ends = [wire.points[0], wire.points[wire.points.length - 1]];
  const own = touched.length === 1 && ends.some(([x, y]) => x === touched[0].x && y === touched[0].y) ? touched[0] : null;
  return body.solids.some((s) => {
    if (own && contains(s, own.x, own.y)) return false;
    let inside = 0;
    for (let i = 1; i < wire.points.length; i++) inside += lengthInside(wire.points[i - 1], wire.points[i], s);
    return inside > 0.05;
  });
}
