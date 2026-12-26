import type { Hole, Project, Side, WireKind } from '../model/types';
import { holePos, isHole, nearestHole, partShift } from './boardLayout';
import { conductingHoles, nearMissHoles, wireUsable, withoutInsulated } from './conduction';
import { boundsTouch, placedBody, runsUnderBody, wireBounds, wireContact, trackPoints, type PlacedBody } from './contact';
import { holeKey, holeLabel, inBoard, partGeometry, pinsAt, type PlacedPin } from './geometry';
import { checkPlacement } from './placement';
import { findPath, type Link, type PathStep } from './shortPath';

const WIRE_NAMES: Record<WireKind, string> = { bare: 'すずめっき線', bridge: 'はんだブリッジ', insulated: '被覆線' };

export class UnionFind {
  private parent = new Map<string, string>();
  find(a: string): string {
    let p = this.parent.get(a);
    if (p === undefined) {
      this.parent.set(a, a);
      return a;
    }
    if (p === a) return a;
    p = this.find(p);
    this.parent.set(a, p);
    return p;
  }
  union(a: string, b: string): void {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}

export interface Net {
  id: string;
  name?: string;
  holes: Set<string>;
  pins: PlacedPin[];
  wires: Set<string>;
  /** 基板に決められている端子の名前（D13, GND など） */
  terminals: string[];
}

/** 直接つながると困る電源の端子。同じ文字列なら同じ電源 */
const RAILS = new Set(['GND', '5V', '3V3', 'VIN']);

export type Severity = 'error' | 'warning';

export interface Issue {
  severity: Severity;
  message: string;
  holes: Hole[];
  partId?: string;
  wireIds?: string[];
  /** 短絡のときの、つながっている経路 */
  path?: PathStep[];
}

export interface Analysis {
  pinsByHole: Map<string, PlacedPin[]>;
  pinsByPart: Map<string, PlacedPin[]>;
  /** 穴キー → ネット ID（何かが接続している穴のみ） */
  netOfHole: Map<string, string>;
  nets: Map<string, Net>;
  /** 配線 ID → 導通する穴 */
  wireHoles: Map<string, Hole[]>;
  issues: Issue[];
  /** 配置エラーのある部品 ID */
  badParts: Set<string>;
  warnParts: Set<string>;
  badWires: Set<string>;
  /** 短絡している位置（部品面から見た座標。穴の間もあるので小数） */
  shorts: { side: Side; x: number; y: number }[];
}

export function analyze(project: Project): Analysis {
  const b = project.board;
  const uf = new UnionFind();
  const pinsByHole = new Map<string, PlacedPin[]>();
  const pinsByPart = new Map<string, PlacedPin[]>();
  const issues: Issue[] = [];
  const badParts = new Set<string>();
  const warnParts = new Set<string>();
  const badWires = new Set<string>();
  const shorts: Analysis['shorts'] = [];
  const bodies: PlacedBody[] = [];
  /** 部品の内部と基板のパターンのつながり（短絡の経路を調べるときに使う） */
  const links: Link[] = [];
  const masked: Record<Side, Set<string>> = { top: new Set(), bottom: new Set() };
  for (const i of project.insulation) masked[i.side].add(holeKey(i.x, i.y));
  const disabled = new Set(b.disabledHoles.map(([x, y]) => holeKey(x, y)));

  for (const part of project.parts) {
    if (!part.placement) continue;
    const geo = partGeometry(part);
    const pins = pinsAt(part, part.placement, geo);
    pinsByPart.set(part.id, pins);
    const phys = b.offsets?.length ? pins.map((p) => holePos(b, p.x, p.y)).map(([x, y]) => ({ x, y })) : pins;
    bodies.push(placedBody(part, part.placement, phys, partShift(b, part, part.placement, pins)));
    for (const p of pins) {
      const k = holeKey(p.x, p.y);
      uf.find(k);
      const arr = pinsByHole.get(k) ?? [];
      arr.push(p);
      pinsByHole.set(k, arr);
    }
    for (const group of geo.internal ?? []) {
      const hs = group.map((n) => pins.find((p) => p.num === n)).filter((p): p is PlacedPin => !!p);
      for (let i = 1; i < hs.length; i++) uf.union(holeKey(hs[0].x, hs[0].y), holeKey(hs[i].x, hs[i].y));
      links.push({ holes: hs.map((p) => [p.x, p.y]), name: `${part.ref} の内部` });
    }
    const r = checkPlacement(project, part, part.placement);
    const holes = pins.map((p) => [p.x, p.y] as Hole);
    for (const e of r.errors) issues.push({ severity: 'error', message: e, holes, partId: part.id });
    for (const otherId of r.overlaps) {
      if (otherId < part.id) continue; // 同じ組み合わせを 2 回報告しない
      const other = project.parts.find((pp) => pp.id === otherId)!;
      issues.push({ severity: 'warning', message: `${part.ref} と ${other.ref} の外形が重なっています`, holes, partId: part.id });
    }
    const other = r.warnings.filter((w) => !w.endsWith('の外形が重なっています'));
    for (const w of other) issues.push({ severity: 'warning', message: w, holes, partId: part.id });
    if (!r.ok) badParts.add(part.id);
    else if (r.warnings.length) warnParts.add(part.id);
  }

  // 基板に最初からある配線と端子
  const tracks = b.tracks ?? [];
  for (const t of tracks) {
    for (const h of t.holes) uf.union(holeKey(...t.holes[0]), holeKey(...h));
    links.push({ holes: t.holes, side: t.side, name: '基板のパターン' });
  }

  /** 穴の実際の位置で表した配線（接触の判定に使う） */
  const physical = new Map(project.wires.map((w) => [w.id, b.offsets?.length ? { ...w, points: w.points.map(([x, y]) => holePos(b, x, y)) } : w]));
  const wireHoles = new Map<string, Hole[]>();
  for (const w of project.wires) {
    const why = wireUsable(w, b.type);
    if (why) {
      issues.push({ severity: 'error', message: why, holes: w.points, wireIds: [w.id] });
      badWires.add(w.id);
    }
    if (w.points.some(([x, y]) => !inBoard(b, x, y))) {
      issues.push({ severity: 'error', message: '配線が基板の外にはみ出しています', holes: w.points, wireIds: [w.id] });
      badWires.add(w.id);
    }
    const nowhere = w.points.filter(([x, y]) => inBoard(b, x, y) && !isHole(b, x, y));
    if (nowhere.length) {
      issues.push({
        severity: 'error',
        message: `${WIRE_NAMES[w.kind]}の端が、穴のない位置 ${nowhere.map(([x, y]) => holeLabel(x, y)).join(', ')} にあります`,
        holes: nowhere,
        wireIds: [w.id],
      });
      badWires.add(w.id);
    }
    const hs = withoutInsulated(w, conductingHoles(w, b.type, b), masked[w.side]).filter(([x, y]) => isHole(b, x, y));
    wireHoles.set(w.id, hs);
    const banned = hs.filter(([x, y]) => disabled.has(holeKey(x, y)));
    if (banned.length) {
      issues.push({
        severity: 'error',
        message: `${WIRE_NAMES[w.kind]}が使用禁止穴 ${banned.map(([x, y]) => holeLabel(x, y)).join(', ')} を使っています`,
        holes: banned,
        wireIds: [w.id],
      });
      badWires.add(w.id);
    }
    const under = bodies.filter((body) => runsUnderBody(physical.get(w.id)!, body)).map((body) => body.part);
    if (under.length) {
      issues.push({
        severity: 'warning',
        message: `すずめっき線が ${under.map((p) => p.ref).join(', ')} の下を通っています（リードや金属部に触れるおそれがあります）`,
        holes: w.points,
        wireIds: [w.id],
      });
    }
    for (let i = 0; i < hs.length; i++) {
      uf.find(holeKey(hs[i][0], hs[i][1]));
      if (i > 0) uf.union(holeKey(hs[0][0], hs[0][1]), holeKey(hs[i][0], hs[i][1]));
    }
    const near = nearMissHoles(w, 0.35, b).filter((h) => !masked[w.side].has(holeKey(...h)));
    if (near.length) {
      issues.push({
        severity: 'warning',
        message: `すずめっき線が ${near.map(([x, y]) => holeLabel(x, y)).join(', ')} の近くを通っています（真上ではないため導通しませんが、ランドに触れるおそれがあります）`,
        holes: near,
        wireIds: [w.id],
      });
    }
  }

  // ネットを組み立てる
  const nets = new Map<string, Net>();
  const netOfHole = new Map<string, string>();
  const getNet = (k: string): Net => {
    const root = uf.find(k);
    netOfHole.set(k, root);
    let n = nets.get(root);
    if (!n) {
      n = { id: root, holes: new Set(), pins: [], wires: new Set(), terminals: [] };
      nets.set(root, n);
    }
    n.holes.add(k);
    return n;
  };
  for (const [k, pins] of pinsByHole) getNet(k).pins.push(...pins);
  for (const t of tracks) for (const [x, y] of t.holes) getNet(holeKey(x, y));
  for (const t of b.terminals ?? []) {
    const net = getNet(holeKey(t.x, t.y));
    if (!net.terminals.includes(t.name)) net.terminals.push(t.name);
  }
  for (const [id, hs] of wireHoles) for (const [x, y] of hs) getNet(holeKey(x, y)).wires.add(id);

  // 裸の配線どうしの短絡（C2）。導通する穴を共有していれば同じネットなので、
  // 別のネットの配線が触れているなら、意図しない接触とみなせる
  const naked = project.wires
    .filter((w) => w.kind !== 'insulated' && wireHoles.get(w.id)!.length > 0)
    .map((w) => ({ w: physical.get(w.id)!, net: uf.find(holeKey(...wireHoles.get(w.id)![0])), box: wireBounds(physical.get(w.id)!) }));
  for (let i = 0; i < naked.length; i++) {
    for (let j = i + 1; j < naked.length; j++) {
      const { w: u, net, box } = naked[i];
      const { w: v } = naked[j];
      if (u.side !== v.side || net === naked[j].net || !boundsTouch(box, naked[j].box)) continue;
      const p = wireContact(u, v);
      if (!p) continue;
      const near = nearestHole(b, p[0], p[1]);
      const pair = u.kind === v.kind ? `${WIRE_NAMES[u.kind]}どうし` : 'すずめっき線とはんだブリッジ';
      issues.push({
        severity: 'error',
        message: `${u.side === 'top' ? '部品面' : 'はんだ面'}の${pair}が ${holeLabel(...near)} 付近で接触しています（短絡）`,
        holes: [near],
        wireIds: [u.id, v.id],
      });
      badWires.add(u.id).add(v.id);
      shorts.push({ side: u.side, x: p[0], y: p[1] });
    }
  }

  // むき出しの銅箔パターンに、別のネットのすずめっき線が触れている
  if (b.exposedTracks) {
    const copper = tracks.map((t) => {
      const points = trackPoints(b, t);
      return { t, points, net: uf.find(holeKey(...t.holes[0])), box: wireBounds({ points }) };
    });
    for (const { w, net, box } of naked) {
      if (w.kind !== 'bare') continue;
      for (const c of copper) {
        if (c.t.side !== w.side || c.net === net || !boundsTouch(box, c.box)) continue;
        const p = wireContact(w, c, ([x, y]) => {
          const h = nearestHole(b, x, y);
          const [hx, hy] = holePos(b, ...h);
          return masked[w.side].has(holeKey(...h)) && Math.hypot(x - hx, y - hy) < 0.5;
        });
        if (!p) continue;
        const near = nearestHole(b, p[0], p[1]);
        issues.push({ severity: 'error', message: `すずめっき線が ${holeLabel(...near)} 付近で、基板の銅箔パターンに接触しています（短絡）`, holes: [near], wireIds: [w.id] });
        badWires.add(w.id);
        shorts.push({ side: w.side, x: p[0], y: p[1] });
      }
    }
  }

  const pathBetween = (from: Hole[], to: Hole[]): PathStep[] => {
    const wires = project.wires.map((w): Link => ({ holes: wireHoles.get(w.id)!, side: w.side, wireId: w.id, name: w.side === 'top' ? '部品面' : 'はんだ面' }));
    return findPath([...links, ...wires], from, to);
  };
  const pathHoles = (path: PathStep[]): Hole[] => (path.length ? [path[0].from, ...path.map((s) => s.to)] : []);
  const pathWires = (path: PathStep[]): string[] => [...new Set(path.flatMap((s) => s.link.wireId ?? []))];

  // 基板の端子どうしの電源の短絡
  for (const net of nets.values()) {
    const rails = net.terminals.filter((t) => RAILS.has(t));
    if (rails.length < 2) continue;
    const holesOf = (names: string[]): Hole[] => (b.terminals ?? []).filter((t) => names.includes(t.name) && net.holes.has(holeKey(t.x, t.y))).map((t) => [t.x, t.y]);
    for (let i = 1; i < rails.length; i++) {
      // 3 種類以上つながっているときは、どれか 1 つと、残りのそれぞれとの経路を示す
      const path = pathBetween(holesOf([rails[0]]), holesOf([rails[i]]));
      issues.push({
        severity: 'error',
        message: `基板の端子 ${rails[0]} と ${rails[i]} がつながっています（短絡）`,
        holes: pathHoles(path),
        wireIds: pathWires(path),
        path,
      });
    }
  }

  // ネット名の割り当て
  const named = new Map<string, Hole>();
  for (const nn of project.nets) {
    const k = holeKey(nn.anchor[0], nn.anchor[1]);
    const id = netOfHole.get(k);
    if (!id) continue;
    const net = nets.get(id)!;
    if (net.name && net.name !== nn.name) {
      const path = pathBetween([named.get(id)!], [nn.anchor]);
      issues.push({
        severity: 'error',
        message: `名前の違うネット「${net.name}」と「${nn.name}」がつながっています`,
        holes: path.length ? pathHoles(path) : [nn.anchor],
        wireIds: pathWires(path),
        path,
      });
    } else {
      net.name = nn.name;
      named.set(id, nn.anchor);
    }
  }

  // 未接続ピン（C1）
  for (const [, pins] of pinsByPart) {
    for (const p of pins) {
      const net = nets.get(netOfHole.get(holeKey(p.x, p.y))!);
      if (!net) continue;
      if (net.wires.size === 0 && net.pins.length <= 1 && !net.terminals.length) {
        const part = project.parts.find((pp) => pp.id === p.partId);
        issues.push({
          severity: 'warning',
          message: `${part?.ref ?? '?'}.${p.num}${p.name ? `（${p.name}）` : ''} はどこにも接続されていません`,
          holes: [[p.x, p.y]],
          partId: p.partId,
        });
      }
    }
  }

  return { pinsByHole, pinsByPart, netOfHole, nets, wireHoles, issues, badParts, warnParts, badWires, shorts };
}
