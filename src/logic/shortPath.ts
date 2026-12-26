import type { Hole, Side } from '../model/types';
import { holeKey, holeLabel } from './geometry';

/** 穴どうしをつないでいるもの（配線・部品の内部・基板のパターン） */
export interface Link {
  holes: Hole[];
  side?: Side;
  wireId?: string;
  /** 経路の文章に出す名前 */
  name: string;
}

export interface PathStep {
  from: Hole;
  to: Hole;
  link: Link;
}

/**
 * from のどれかから to のどれかまでの、いちばん単純なつながり。
 * 通る配線などの数が少ないものを選び、同じ数なら短いものにする。
 */
export function findPath(links: Link[], from: Hole[], to: Hole[]): PathStep[] {
  const byHole = new Map<string, Link[]>();
  for (const l of links) {
    for (const h of l.holes) {
      const k = holeKey(...h);
      const list = byHole.get(k);
      if (list) list.push(l);
      else byHole.set(k, [l]);
    }
  }
  const goal = new Set(to.map((h) => holeKey(...h)));
  const best = new Map<string, { cost: number; hole: Hole; prev?: PathStep }>();
  const open = new Set<string>();
  for (const h of from) {
    best.set(holeKey(...h), { cost: 0, hole: h });
    open.add(holeKey(...h));
  }
  while (open.size) {
    let key = '';
    for (const k of open) if (!key || best.get(k)!.cost < best.get(key)!.cost) key = k;
    open.delete(key);
    const here = best.get(key)!;
    if (goal.has(key)) {
      const steps: PathStep[] = [];
      for (let n = here; n.prev; n = best.get(holeKey(...n.prev.from))!) steps.unshift(n.prev);
      return steps;
    }
    for (const link of byHole.get(key) ?? []) {
      for (const h of link.holes) {
        const k = holeKey(...h);
        const cost = here.cost + 1000 + Math.hypot(h[0] - here.hole[0], h[1] - here.hole[1]);
        if (k === key || cost >= (best.get(k)?.cost ?? Infinity)) continue;
        best.set(k, { cost, hole: h, prev: { from: here.hole, to: h, link } });
        open.add(k);
      }
    }
  }
  return [];
}

/** 経路の説明。面が変わるところで区切る（例: はんだ面 O18→Q15 ／ 部品面 Q15→Q12） */
export function pathText(steps: PathStep[]): string {
  const groups: { name: string; holes: Hole[] }[] = [];
  for (const s of steps) {
    const last = groups[groups.length - 1];
    if (last?.name === s.link.name) last.holes.push(s.to);
    else groups.push({ name: s.link.name, holes: [s.from, s.to] });
  }
  return groups.map((g) => `${g.name} ${g.holes.map(([x, y]) => holeLabel(x, y)).join('→')}`).join(' ／ ');
}
