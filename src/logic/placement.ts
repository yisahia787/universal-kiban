import type { Part, Placement, Project } from '../model/types';
import { isHole, partShift } from './boardLayout';
import { boundsAt, holeKey, holeLabel, inBoard, partGeometry, pinsAt, rectsOverlap, shiftRect } from './geometry';

export interface PlacementResult {
  ok: boolean;
  errors: string[];
  warnings: string[];
  /** 外形が重なっている同じ面の部品 ID */
  overlaps: string[];
}

/**
 * 部品を指定位置に置けるか判定する（仕様書 §5.3.3）。
 * 置けないのは、基板の外にはみ出す場合と使用禁止穴に入る場合だけ。
 * 別の部品のピンと同じ穴に入ることは許す（1 つの穴に 2 本のリードを挿して小型化するため）。
 * ignore に含まれる部品 ID は判定から除く（移動中の部品自身など）。
 */
export function checkPlacement(project: Project, part: Part, pl: Placement, ignore: Set<string> = new Set()): PlacementResult {
  const b = project.board;
  const errors: string[] = [];
  const warnings: string[] = [];
  const overlaps: string[] = [];
  const geo = partGeometry(part);
  const pins = pinsAt(part, pl, geo);
  const disabled = new Set(b.disabledHoles.map(([x, y]) => holeKey(x, y)));

  for (const p of pins) {
    const lbl = `${part.ref}.${p.num}`;
    if (!inBoard(b, p.x, p.y)) {
      errors.push(`${lbl} が基板の外にはみ出しています`);
      continue;
    }
    if (!isHole(b, p.x, p.y)) {
      errors.push(`${lbl} の位置（${holeLabel(p.x, p.y)}）には穴がありません`);
      continue;
    }
    const k = holeKey(p.x, p.y);
    if (disabled.has(k)) errors.push(`${lbl} が使用禁止穴 ${holeLabel(p.x, p.y)} に入っています`);
  }

  const shift = partShift(b, part, pl, pins);
  // 抵抗などの曲げられるリードは合わせられるが、それ以外は間隔が合わないと挿さらない
  if (shift.spread > 0.1 && geo.shape.type !== 'axial') warnings.push(`${part.ref} のピンの間隔が、格子からずれた穴と合いません`);
  const myBounds = shiftRect(boundsAt(pl, geo.bounds), shift);
  for (const other of project.parts) {
    if (other.id === part.id || ignore.has(other.id) || !other.placement) continue;
    if (other.placement.side !== pl.side) continue;
    const og = partGeometry(other);
    const ob = shiftRect(boundsAt(other.placement, og.bounds), partShift(b, other, other.placement));
    if (rectsOverlap(myBounds, ob)) {
      warnings.push(`${part.ref} と ${other.ref} の外形が重なっています`);
      overlaps.push(other.id);
    }
  }

  return { ok: errors.length === 0, errors, warnings, overlaps };
}

/** 複数部品をまとめて移動する場合の判定（グループ内同士の重複も見る） */
export function checkGroupPlacement(project: Project, moves: { part: Part; pl: Placement }[]): PlacementResult {
  // 移動後の状態を仮に作って 1 つずつ判定する
  const temp: Project = {
    ...project,
    parts: project.parts.map((p) => {
      const m = moves.find((mm) => mm.part.id === p.id);
      return m ? { ...p, placement: m.pl } : p;
    }),
  };
  const errors: string[] = [];
  const warnings: string[] = [];
  const overlaps: string[] = [];
  for (const m of moves) {
    const r = checkPlacement(temp, m.part, m.pl);
    errors.push(...r.errors);
    warnings.push(...r.warnings);
    overlaps.push(...r.overlaps);
  }
  return { ok: errors.length === 0, errors: [...new Set(errors)], warnings: [...new Set(warnings)], overlaps: [...new Set(overlaps)] };
}
