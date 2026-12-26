import { getFootprint } from '../library/footprints';
import type { Hole, Project } from '../model/types';
import type { Net } from './analysis';
import { holeKey, partGeometry, type PlacedPin } from './geometry';
import { UnionFind } from './unionFind';

/** つながっているもの: 2 つ以上のピンや基板の端子が、互いに導通している */
export interface Connection {
  net: Net;
  pins: PlacedPin[];
}

/** つながっていないもの */
export interface Open {
  /** pin: 配線がないピン / dangling: 配線はあるが、その先に何もない */
  kind: 'pin' | 'dangling';
  /** 部品の内部でつながっているピンは、まとめて 1 件にする。配線だけのときは空 */
  pins: PlacedPin[];
  terminals: string[];
  wireIds: string[];
  /** 図で示す穴。dangling では配線の行き止まりの穴 */
  holes: Hole[];
}

export interface Connections {
  connected: Connection[];
  open: Open[];
}

/** この本数以上のピンがある部品は、使わないピンがあるのが普通とみなす */
export const MANY_PINS = 14;

const parseKey = (k: string): Hole => k.split(',').map(Number) as Hole;

export function findConnections(project: Project, nets: Map<string, Net>, pinsByPart: Map<string, PlacedPin[]>, wireHoles: Map<string, Hole[]>): Connections {
  // 部品の内部でつながっているピン（タクトスイッチの足など）は、1 つの相手として数える
  const groupOf = new Map<string, string>();
  const pinId = (p: PlacedPin) => `${p.partId}/${p.num}`;
  const spare = new Set<string>();
  for (const part of project.parts) {
    const pins = pinsByPart.get(part.id);
    if (!pins) continue;
    for (const g of partGeometry(part).internal ?? []) for (const num of g) groupOf.set(`${part.id}/${num}`, `${part.id}/${g[0]}`);
    if (pins.length >= MANY_PINS || getFootprint(part.footprint)?.category === 'マイコンボード') spare.add(part.id);
  }
  const group = (p: PlacedPin) => groupOf.get(pinId(p)) ?? pinId(p);

  // 基板のパターンで最初からつながっている端子は、1 つの相手として数える
  const copper = new UnionFind();
  for (const t of project.board.tracks ?? []) for (const h of t.holes) copper.union(holeKey(...t.holes[0]), holeKey(...h));
  const terminals = (project.board.terminals ?? []).map((t) => holeKey(t.x, t.y));

  const connected: Connection[] = [];
  const open: Open[] = [];
  for (const net of nets.values()) {
    const groups = new Set(net.pins.map(group));
    const ends = new Set(terminals.filter((k) => net.holes.has(k)).map((k) => copper.find(k)));
    if (groups.size + ends.size >= 2) {
      connected.push({ net, pins: net.pins });
      continue;
    }
    const wireIds = [...net.wires];
    if (!wireIds.length) {
      const used = net.pins.filter((p) => !spare.has(p.partId) && p.name.trim().toUpperCase() !== 'NC');
      if (used.length) open.push({ kind: 'pin', pins: used, terminals: [], wireIds, holes: used.map((p) => [p.x, p.y]) });
      continue;
    }
    // 行き止まり: 1 本の配線の端だけがある穴
    const count = new Map<string, number>();
    for (const id of wireIds) for (const h of wireHoles.get(id) ?? []) count.set(holeKey(...h), (count.get(holeKey(...h)) ?? 0) + 1);
    const taken = new Set([...net.pins.map((p) => holeKey(p.x, p.y)), ...terminals]);
    const tips = project.wires
      .filter((w) => net.wires.has(w.id))
      .flatMap((w) => [w.points[0], w.points[w.points.length - 1]])
      .map((p) => holeKey(...p))
      .filter((k) => count.get(k) === 1 && !taken.has(k));
    const holes = [...new Set(tips)].map(parseKey);
    open.push({ kind: 'dangling', pins: net.pins, terminals: net.terminals, wireIds, holes: holes.length ? holes : [...count.keys()].map(parseKey) });
  }
  return { connected, open };
}
