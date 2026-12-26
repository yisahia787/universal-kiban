import type { Board, BoardType, Hole, Wire } from '../model/types';
import { holePos, isHole } from './boardLayout';
import { gcd, holeKey } from './geometry';

/** 線分 a→b 上にちょうど乗っている格子点（両端を含む） */
export function latticePointsOnSegment(a: Hole, b: Hole): Hole[] {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const g = gcd(dx, dy);
  if (g === 0) return [[a[0], a[1]]];
  const sx = dx / g;
  const sy = dy / g;
  const out: Hole[] = [];
  for (let i = 0; i <= g; i++) out.push([a[0] + sx * i, a[1] + sy * i]);
  return out;
}

/** 配線材が使えるかどうか（使えない場合は理由を返す） */
export function wireUsable(wire: Pick<Wire, 'kind' | 'side'>, boardType: BoardType): string | null {
  if (wire.kind === 'bridge' && wire.side === 'top' && boardType === 'single') {
    return '片面基板の部品面にはランドがないため、はんだブリッジは使えません';
  }
  return null;
}

export function isAdjacent(a: Hole, b: Hole): boolean {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) === 1;
}

/**
 * 配線材が導通する穴の一覧（仕様書 §5.4.3）
 * - すずめっき線: 始点・終点・折れ点、および中心の真上を通る穴
 *   （片面基板の部品面では、差し込んだ点＝始点・終点・折れ点のみ）
 * - はんだブリッジ: 両端の 2 穴
 * - 被覆線: 始点・終点のみ
 */
export function conductingHoles(wire: Wire, boardType: BoardType, board?: Board): Hole[] {
  const pts = wire.points;
  if (pts.length === 0) return [];
  if (wireUsable(wire, boardType)) return [];
  if (wire.kind === 'insulated' || wire.kind === 'bridge') {
    return pts.length === 1 ? [pts[0]] : [pts[0], pts[pts.length - 1]];
  }
  // bare
  if (wire.side === 'top' && boardType === 'single') return dedupe(pts);
  const out: Hole[] = [];
  if (board && (board.offsets?.length || board.missing?.length)) {
    // 格子からずれた穴や、穴のない位置がある基板: 実際の穴の位置で調べる
    for (let i = 1; i < pts.length; i++) {
      out.push(pts[i - 1]);
      out.push(...holesNearSegment(board, pts[i - 1], pts[i], 1e-6).map((h) => h.hole));
      out.push(pts[i]);
    }
    return dedupe(out);
  }
  for (let i = 1; i < pts.length; i++) out.push(...latticePointsOnSegment(pts[i - 1], pts[i]));
  if (pts.length === 1) out.push(pts[0]);
  return dedupe(out);
}

/**
 * 絶縁した穴を除いた、導通する穴。masked は配線と同じ面で絶縁した穴のキー。
 * 線の端と折れ点は穴に差してはんだ付けするので、絶縁していても導通する。
 */
export function withoutInsulated(wire: Wire, holes: Hole[], masked: Set<string>): Hole[] {
  if (!masked.size || wire.kind !== 'bare') return holes;
  const fixed = new Set(wire.points.map((p) => holeKey(...p)));
  return holes.filter((h) => fixed.has(holeKey(...h)) || !masked.has(holeKey(...h)));
}

/** 線分から reach（ピッチ単位）以内にある穴と、その距離。始点に近い順 */
function holesNearSegment(b: Board, from: Hole, to: Hole, reach: number): { hole: Hole; dist: number }[] {
  const [ax, ay] = holePos(b, ...from);
  const [bx, by] = holePos(b, ...to);
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  const found: { hole: Hole; dist: number; t: number }[] = [];
  for (let x = Math.floor(Math.min(ax, bx)) - 1; x <= Math.ceil(Math.max(ax, bx)) + 1; x++) {
    for (let y = Math.floor(Math.min(ay, by)) - 1; y <= Math.ceil(Math.max(ay, by)) + 1; y++) {
      if (!isHole(b, x, y)) continue;
      const [px, py] = holePos(b, x, y);
      const t = len2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
      const dist = Math.hypot(px - ax - dx * t, py - ay - dy * t);
      if (dist <= reach) found.push({ hole: [x, y], dist, t });
    }
  }
  return found.sort((p, q) => p.t - q.t);
}

function dedupe(holes: Hole[]): Hole[] {
  const seen = new Set<string>();
  const out: Hole[] = [];
  for (const h of holes) {
    const k = `${h[0]},${h[1]}`;
    if (!seen.has(k)) {
      seen.add(k);
      out.push([h[0], h[1]]);
    }
  }
  return out;
}

/**
 * 斜めのすずめっき線が、真上ではないが穴の中心の近く（threshold ピッチ未満）を通る穴。
 * ランドに触れるおそれがある箇所として警告に使う。
 */
export function nearMissHoles(wire: Wire, threshold = 0.35, board?: Board): Hole[] {
  if (wire.kind !== 'bare') return [];
  const out: Hole[] = [];
  const pts = wire.points;
  if (board && (board.offsets?.length || board.missing?.length)) {
    for (let i = 1; i < pts.length; i++) {
      for (const { hole, dist } of holesNearSegment(board, pts[i - 1], pts[i], threshold)) {
        if (dist > 1e-6 && dist < threshold) out.push(hole);
      }
    }
    return dedupe(out);
  }
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1];
    const [bx, by] = pts[i];
    const dx = bx - ax;
    const dy = by - ay;
    if (dx === 0 || dy === 0) continue;
    const len = Math.hypot(dx, dy);
    for (let x = Math.min(ax, bx); x <= Math.max(ax, bx); x++) {
      for (let y = Math.min(ay, by); y <= Math.max(ay, by); y++) {
        const cross = Math.abs((x - ax) * dy - (y - ay) * dx);
        if (cross === 0) continue; // 真上（導通）
        const dist = cross / len;
        if (dist < threshold) out.push([x, y]);
      }
    }
  }
  return dedupe(out);
}
