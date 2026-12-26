import { completeParams, generateFootprint, getFootprint, type BodyShape, type FpGeometry, type Rect } from '../library/footprints';
import type { Analysis } from '../logic/analysis';
import type { Board, Hole, Part, Placement, Project, Side, Wire } from '../model/types';
import { parseResistance, resistorBands } from '../logic/colorCode';
import { isHole, isOffset, partShift, viewPos, viewRect } from '../logic/boardLayout';
import { trackPoints } from '../logic/contact';
import type { PathStep } from '../logic/shortPath';
import { colLabel, localToTop, partGeometry, viewX } from '../logic/geometry';

export const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

const f = (n: number): string => (Math.round(n * 1000) / 1000).toString();

/** 穴の位置に半径 r の円を描く 1 本のパス。offsetOnly なら格子からずれた穴だけ */
function holesPath(b: Board, side: Side, r: number, offsetOnly: boolean): string {
  let d = '';
  const at = (x: number, y: number) => {
    const [vx, vy] = viewPos(b, side, x, y);
    d += `M${f(vx - r)} ${f(vy)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
  };
  if (offsetOnly) for (const o of b.offsets ?? []) at(o.x, o.y);
  else for (let y = 0; y < b.rows; y++) for (let x = 0; x < b.cols; x++) if (isHole(b, x, y)) at(x, y);
  return d;
}

/** 格子どおりの穴があるマスをつないだ領域（穴の模様で塗る範囲） */
function gridCells(b: Board, side: Side): string {
  if (!b.missing?.length && !b.offsets?.length) return `M-0.5 -0.5h${b.cols}v${b.rows}h${-b.cols}z`;
  let d = '';
  for (let y = 0; y < b.rows; y++) {
    for (let x = 0; x < b.cols; x++) {
      const from = x;
      while (x < b.cols && isHole(b, x, y) && !isOffset(b, x, y)) x++;
      if (x > from) d += `M${side === 'top' ? from - 0.5 : b.cols - x - 0.5} ${y - 0.5}h${x - from}v1h${from - x}z`;
    }
  }
  return d;
}

function outlineSvg(b: Board, side: Side): string {
  if (!b.outlineMm) {
    const r = viewRect(b, side);
    return `<rect class="board board-${side}" x="${f(r.x0)}" y="${f(r.y0)}" width="${f(r.x1 - r.x0)}" height="${f(r.y1 - r.y0)}" rx="0.3"/>`;
  }
  const p = b.outlineMm.map(([x, y]) => `${f(viewX(b, side, (x - b.marginMm) / b.pitchMm))} ${f((y - (b.marginYMm ?? b.marginMm)) / b.pitchMm)}`);
  return `<path class="board board-${side}" d="M${p.join('L')}Z"/>`;
}

/** 基板に最初からある銅箔。反対の面のものは薄く描く */
function tracksSvg(b: Board, side: Side): string {
  let s = '';
  for (const back of [true, false]) {
    for (const t of b.tracks ?? []) {
      if ((t.side !== side) !== back) continue;
      const pts = trackPoints(b, t).map(([x, y]) => `${f(viewX(b, side, x))},${f(y)}`);
      if (pts.length > 1) s += `<polyline class="track${back ? ' track-back' : ''}" points="${pts.join(' ')}" stroke-width="${t.w ?? 0.2}"/>`;
    }
  }
  return s;
}

/** 端子の名前（読めるよう、裏面でも反転させない） */
function terminalsSvg(b: Board, side: Side): string {
  let s = '';
  for (const t of b.terminals ?? []) {
    if (t.labelDy === undefined) continue;
    const [vx, vy] = viewPos(b, side, t.x, t.y);
    const size = Math.min(0.4, 0.95 / (t.name.length * 0.62));
    s += `<text x="${f(vx)}" y="${f(vy + t.labelDy + size * 0.36)}" font-size="${f(size)}">${esc(t.name)}</text>`;
  }
  return s ? `<g class="terminal-label">${s}</g>` : '';
}

/**
 * 基板・穴・座標ラベル。
 * uid を渡すと穴を模様（pattern）で描く（画面用。穴が多くても軽い）。
 * null なら輪郭で描く（画像・印刷用。模様は印刷や PDF でぼやけるため）。
 */
export function renderBoard(b: Board, side: Side, uid: string | null, coords: boolean): string {
  const m = b.marginMm / b.pitchMm;
  const my = (b.marginYMm ?? b.marginMm) / b.pitchMm;
  const rect = viewRect(b, side);
  const hasLand = side === 'bottom' || b.type === 'double';
  const rings: [string, number][] = [hasLand ? ['land', 0.34] : ['hole-ring', 0.17], ['hole', 0.15]];
  let s = '';
  if (uid !== null) {
    const pat = rings.map(([c, r]) => `<circle cx="0.5" cy="0.5" r="${r}" class="${c}"/>`).join('');
    s += `<defs><pattern id="hp-${uid}" x="-0.5" y="-0.5" width="1" height="1" patternUnits="userSpaceOnUse">${pat}</pattern></defs>`;
  }
  s += outlineSvg(b, side) + tracksSvg(b, side);
  const circles = (offsetOnly: boolean) => rings.map(([c, r]) => `<path class="${c}" d="${holesPath(b, side, r, offsetOnly)}"/>`).join('');
  if (uid === null) s += circles(false);
  else s += `<path d="${gridCells(b, side)}" fill="url(#hp-${uid})"/>${b.offsets?.length ? circles(true) : ''}`;
  s += terminalsSvg(b, side);
  for (const mh of b.mountingHoles ?? []) {
    const cx = mh.xMm / b.pitchMm - m;
    const vx = side === 'top' ? cx : b.cols - 1 - cx;
    s += `<circle class="mounting-hole" cx="${f(vx)}" cy="${f(mh.yMm / b.pitchMm - my)}" r="${f(mh.dMm / 2 / b.pitchMm)}"/>`;
  }
  for (const [x, y] of b.disabledHoles) {
    const [vx, vy] = viewPos(b, side, x, y);
    s += `<g class="disabled-hole"><path d="M${f(vx - 0.3)} ${f(vy - 0.3)}L${f(vx + 0.3)} ${f(vy + 0.3)}M${f(vx + 0.3)} ${f(vy - 0.3)}L${f(vx - 0.3)} ${f(vy + 0.3)}"/></g>`;
  }
  if (coords) {
    s += '<g class="coord-label">';
    for (let x = 0; x < b.cols; x++) s += `<text x="${viewX(b, side, x)}" y="${f(rect.y0 - 0.45)}">${colLabel(x)}</text>`;
    for (let y = 0; y < b.rows; y++) s += `<text x="${f(rect.x0 - 0.6)}" y="${f(y + 0.17)}" text-anchor="end">${y + 1}</text>`;
    s += '</g>';
  }
  s += `<text class="side-label" x="${f(rect.x1)}" y="${f(rect.y1 + 0.9)}" text-anchor="end">${side === 'top' ? '部品面（表）から見た図' : 'はんだ面（裏）から見た図・左右反転'}</text>`;
  return s;
}

/** 部品ローカル座標 → ビュー座標への SVG transform */
export function partTransform(b: Board, pl: Placement, viewSide: Side): string {
  const vx = viewX(b, viewSide, pl.x);
  const mirror = pl.side !== viewSide ? ' scale(-1,1)' : '';
  return `translate(${vx} ${pl.y})${mirror} rotate(${pl.rot})`;
}

const rectAttrs = (r: Rect): string => `x="${f(r.x0)}" y="${f(r.y0)}" width="${f(r.x1 - r.x0)}" height="${f(r.y1 - r.y0)}"`;

function shapeSvg(shape: BodyShape, footprint: string): string {
  const fill = 'fill' in shape && shape.fill ? ` style="fill:${esc(shape.fill)}"` : '';
  const cls = `body body-${footprint}`;
  switch (shape.type) {
    case 'rect': {
      const r = shape.rect;
      let s = `<rect class="${cls}" ${rectAttrs(r)} rx="0.08"${fill}/>`;
      if (shape.notch) {
        const cx = (r.x0 + r.x1) / 2;
        s += `<path class="notch" d="M${f(cx - 0.3)} ${f(r.y0)} A0.3 0.3 0 0 0 ${f(cx + 0.3)} ${f(r.y0)}"/>`;
      }
      return s;
    }
    case 'axial': {
      const r = shape.rect;
      const h = r.y1 - r.y0;
      let s = `<rect class="${cls}" ${rectAttrs(r)} rx="${f(Math.min(0.3, h * 0.35))}"${fill}/>`;
      if (shape.band) {
        const w = Math.min(0.3, (r.x1 - r.x0) * 0.13);
        s += `<rect class="band" x="${f(r.x1 - w * 2)}" y="${f(r.y0)}" width="${f(w)}" height="${f(h)}" style="fill:${esc(shape.band)}"/>`;
      }
      return s;
    }
    case 'circle': {
      let s = `<circle class="${cls}" cx="${f(shape.cx)}" cy="${f(shape.cy)}" r="${f(shape.r)}"${fill}/>`;
      if (shape.flat) s += `<line class="flat" x1="${f(shape.cx + shape.r * 0.8)}" y1="${f(-shape.r * 0.6)}" x2="${f(shape.cx + shape.r * 0.8)}" y2="${f(shape.r * 0.6)}"/>`;
      return s;
    }
    case 'to92': {
      // 円の下側を平らに切った形
      const r = shape.rect;
      const cx = (r.x0 + r.x1) / 2;
      const rad = -r.y0;
      const half = Math.sqrt(rad * rad - r.y1 * r.y1);
      return `<path class="${cls}" d="M${f(cx - half)} ${f(r.y1)} A${f(rad)} ${f(rad)} 0 1 1 ${f(cx + half)} ${f(r.y1)} Z"${fill}/>`;
    }
    case 'to220': {
      const r = shape.rect;
      return `<rect class="${cls}" ${rectAttrs(r)}${fill}/><rect class="tab" x="${f(r.x0)}" y="${f(r.y0)}" width="${f(r.x1 - r.x0)}" height="0.35"/>`;
    }
    case 'boxed': {
      let s = `<rect class="${cls}" ${rectAttrs(shape.rect)} rx="0.04"${fill}/>`;
      if (shape.inner) s += `<rect class="xh-inner" ${rectAttrs(shape.inner)}/>`;
      s += shape.slots.map((r) => `<rect class="xh-slot" ${rectAttrs(r)}/>`).join('');
      if (shape.lock) s += `<rect class="xh-lock" ${rectAttrs(shape.lock)}/>`;
      return s;
    }
    case 'outline':
      return `<rect class="outline" ${rectAttrs(shape.rect)} rx="0.15"/>`;
    case 'button':
      return `<circle class="btn-ring" cx="${f(shape.cx)}" cy="${f(shape.cy)}" r="${f(shape.r * 1.18)}"/><circle class="btn" cx="${f(shape.cx)}" cy="${f(shape.cy)}" r="${f(shape.r)}"${fill}/>`;
    case 'lead':
      return `<line class="lead${shape.gold ? ' gold' : ''}" x1="${f(shape.from[0])}" y1="${f(shape.from[1])}" x2="${f(shape.to[0])}" y2="${f(shape.to[1])}"/>`;
    case 'mark': {
      const r = shape.rect;
      const rx = shape.round ? Math.min(r.x1 - r.x0, r.y1 - r.y0) / 2 : 0.04;
      return `<rect class="mark" ${rectAttrs(r)} rx="${f(rx)}"${fill}/>`;
    }
    case 'text': {
      const style = [shape.fill && `fill:${shape.fill}`, shape.size && `font-size:${f(shape.size)}px`].filter(Boolean).join(';');
      return `<text class="fp-text" x="${f(shape.x)}" y="${f(shape.y)}"${style ? ` style="${esc(style)}"` : ''}>${esc(shape.text)}</text>`;
    }
    case 'multi':
      return shape.shapes.map((sh) => shapeSvg(sh, footprint)).join('');
  }
}

/** 抵抗のカラーコードの帯（値から決める） */
function resistorBandsSvg(shape: BodyShape, value: string): string {
  if (shape.type !== 'axial') return '';
  const ohms = parseResistance(value);
  const bands = ohms ? resistorBands(ohms) : null;
  if (!bands) return '';
  const r = shape.rect;
  const w = r.x1 - r.x0;
  const bw = w * 0.085;
  const xs = bands.length === 4 ? [0.17, 0.31, 0.45, 0.8] : [0.14, 0.26, 0.38, 0.5, 0.8];
  return bands
    .map((c, i) => `<rect class="cband" x="${f(r.x0 + w * xs[i] - bw / 2)}" y="${f(r.y0 + 0.02)}" width="${f(bw)}" height="${f(r.y1 - r.y0 - 0.04)}" style="fill:${c}"/>`)
    .join('');
}

export interface PartRenderOpts {
  opposite: boolean;
  selected: boolean;
  state: 'ok' | 'warn' | 'bad';
  ghost?: boolean;
  /** 部品棚のアイコン用（操作対象にしない） */
  icon?: boolean;
  labels: boolean;
}

/** 部品の描画（本体 + ピン）。ラベルは読みやすいよう反転させずに別に描く */
export function renderPart(b: Board, part: Part, pl: Placement, geo: FpGeometry, viewSide: Side, o: PartRenderOpts): string {
  const classes = ['part', `fp-${part.footprint}`, `state-${o.state}`];
  if (getFootprint(part.footprint)?.category === 'マイコンボード' && part.params.mount !== 'direct') classes.push('in-socket');
  if (o.opposite) classes.push('opposite');
  if (o.selected) classes.push('selected');
  if (o.ghost) classes.push('ghost');
  const data = o.opposite || o.ghost || o.icon ? '' : ` data-part="${esc(part.id)}"`;
  // 格子からずれた穴に挿した部品は、実際の穴の位置に合わせてずらす
  const shift = partShift(b, part, pl);
  const move = shift.dx || shift.dy ? ` transform="translate(${f(viewSide === 'top' ? shift.dx : -shift.dx)} ${f(shift.dy)})"` : '';
  let s = `<g class="${classes.join(' ')}"${data}${move}><g transform="${partTransform(b, pl, viewSide)}">`;
  s += shapeSvg(geo.shape, part.footprint);
  if (part.footprint === 'resistor-axial' && part.params.body !== 'cement') s += resistorBandsSvg(geo.shape, part.value);
  for (const p of geo.pins) {
    s += p.num === '1' || p.num.endsWith('-1')
      ? `<rect class="pin pin1" x="${f(p.x - 0.2)}" y="${f(p.y - 0.2)}" width="0.4" height="0.4"/>`
      : `<circle class="pin" cx="${f(p.x)}" cy="${f(p.y)}" r="0.2"/>`;
  }
  if (geo.plusPin) {
    const pp = geo.pins.find((p) => p.num === geo.plusPin);
    if (pp) s += `<g class="plus" transform="translate(${f(pp.x)} ${f(pp.y - 0.62)}) rotate(${-pl.rot})"><path d="M-0.18 0H0.18M0 -0.18V0.18"/></g>`;
  }
  s += '</g>';
  // 常に表示するピン名（ESP32 用ソケットなど）。読めるよう反転させずに描く
  if (!o.icon && geo.pins.some((p) => p.labelDir)) {
    s += '<g class="pin-names">';
    for (const p of geo.pins) {
      if (!p.labelDir) continue;
      const name = part.pinNames?.[p.num] ?? p.name;
      if (!name) continue;
      const [px, py] = localToTop(pl, p.x, p.y);
      const [lx, ly] = localToTop(pl, p.x + p.labelDir * 0.42, p.y);
      const vpx = viewX(b, viewSide, px);
      const vlx = viewX(b, viewSide, lx);
      const anchor = vlx - vpx > 0.1 ? 'start' : vlx - vpx < -0.1 ? 'end' : 'middle';
      const dy = anchor === 'middle' ? (ly > py ? 0.45 : -0.25) : 0.13;
      s += `<text x="${f(vlx)}" y="${f(ly + dy)}" text-anchor="${anchor}">${esc(name)}</text>`;
    }
    s += '</g>';
  }
  if (o.labels && !o.ghost) {
    const r = geo.bounds;
    const [cx, cy] = localToTop(pl, (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2);
    let vx = viewX(b, viewSide, cx);
    let vy = cy + 0.15;
    let anchor = '';
    // アキシャル部品（抵抗のカラーコードなど）は本体を隠さないよう、ラベルを本体の外に出す
    if (geo.shape.type === 'axial') {
      const out = (geo.shape.rect.y1 - geo.shape.rect.y0) / 2;
      if (pl.rot === 0 || pl.rot === 180) vy = cy - out - 0.2;
      else {
        vx += out + 0.2;
        anchor = ' text-anchor="start"';
      }
    }
    const text = part.value ? `${part.ref} ${part.value}` : part.ref;
    s += `<text class="part-label" x="${f(vx)}" y="${f(vy)}"${anchor}>${esc(text)}</text>`;
  }
  s += '</g>';
  return s;
}

const pts = (b: Board, side: Side, points: Hole[]): string => points.map(([x, y]) => viewPos(b, side, x, y).map(f).join(',')).join(' ');

export interface WireRenderOpts {
  opposite: boolean;
  selected: boolean;
  bad: boolean;
  netHighlight: boolean;
  conducting: Hole[];
}

export function renderWire(b: Board, w: Wire, viewSide: Side, o: WireRenderOpts): string {
  const p = pts(b, viewSide, w.points);
  const classes = ['wire', `wire-${w.kind}`];
  if (o.opposite) classes.push('opposite');
  if (o.selected) classes.push('selected');
  if (o.bad) classes.push('bad');
  if (o.netHighlight) classes.push('net-hl');
  let s = `<g class="${classes.join(' ')}"${o.opposite ? '' : ` data-wire="${esc(w.id)}"`}>`;
  if (o.selected || o.netHighlight) s += `<polyline class="halo" points="${p}"/>`;
  if (w.kind !== 'bridge') s += `<polyline class="outline" points="${p}"/>`;
  // 色を選べるのは被覆線だけ。すずめっき線・ブリッジは見やすい既定の色で描く
  s += w.kind === 'insulated' ? `<polyline class="core" points="${p}" style="stroke:${esc(w.color)}"/>` : `<polyline class="core" points="${p}"/>`;
  if (!o.opposite && w.kind !== 'bridge') {
    for (const [x, y] of o.conducting) {
      const [vx, vy] = viewPos(b, viewSide, x, y);
      s += `<circle class="solder" cx="${f(vx)}" cy="${f(vy)}" r="0.17"/>`;
    }
  }
  if (!o.opposite) s += `<polyline class="hit" points="${p}"/>`;
  s += '</g>';
  return s;
}

/** 絶縁した穴の印。線の下に敷くので、すずめっき線は上を通って見える。反対の面の絶縁は点線の輪だけにする */
export function renderInsulation(b: Board, x: number, y: number, viewSide: Side, opposite: boolean): string {
  const [vx, vy] = viewPos(b, viewSide, x, y);
  return `<circle class="insulation${opposite ? ' opposite' : ''}" cx="${f(vx)}" cy="${f(vy)}" r="0.44"/>`;
}

/** 短絡の経路。この面を通るところは実線、反対の面などを通るところは点線 */
export function renderShortPath(project: Project, path: PathStep[], viewSide: Side): string {
  const b = project.board;
  if (!path.length) return '';
  const lines = path
    .map((s) => {
      const wire = project.wires.find((w) => w.id === s.link.wireId);
      const points = wire && wire.points.length > 2 ? wire.points : [s.from, s.to];
      return `<polyline class="${s.link.side === viewSide ? 'here' : 'there'}" points="${pts(b, viewSide, points)}"/>`;
    })
    .join('');
  const ends = [path[0].from, path[path.length - 1].to]
    .map(([x, y]) => viewPos(b, viewSide, x, y))
    .map(([vx, vy]) => `<circle cx="${f(vx)}" cy="${f(vy)}" r="0.5"/>`)
    .join('');
  return `<g class="short-path">${lines}${ends}</g>`;
}

export interface ContentLayers {
  topParts: boolean;
  topWires: boolean;
  bottomParts: boolean;
  bottomWires: boolean;
  opposite: boolean;
  labels: boolean;
}

export interface ContentMarks {
  selParts: string[];
  selWires: string[];
  /** 強調表示するネットの配線 */
  netWires?: Set<string>;
}

/**
 * 基板上の部品と配線を描く（設計画面と画像・印刷で共通）。
 * marks を省略すると、選択・警告などの編集用の印を付けずに描く。
 */
export function renderContents(project: Project, a: Analysis, side: Side, layers: ContentLayers, marks?: ContentMarks): string {
  const b = project.board;
  const draw = (opposite: boolean): string => {
    let s = '';
    for (const part of project.parts) {
      const pl = part.placement;
      if (!pl || (pl.side !== side) !== opposite || !(pl.side === 'top' ? layers.topParts : layers.bottomParts)) continue;
      s += renderPart(b, part, pl, partGeometry(part), side, {
        opposite,
        selected: !opposite && !!marks?.selParts.includes(part.id),
        state: !marks ? 'ok' : a.badParts.has(part.id) ? 'bad' : a.warnParts.has(part.id) ? 'warn' : 'ok',
        labels: layers.labels,
      });
    }
    for (const i of project.insulation) {
      if ((i.side !== side) === opposite && isHole(b, i.x, i.y) && (i.side === 'top' ? layers.topWires : layers.bottomWires)) s += renderInsulation(b, i.x, i.y, side, opposite);
    }
    for (const wire of project.wires) {
      if ((wire.side !== side) !== opposite || !(wire.side === 'top' ? layers.topWires : layers.bottomWires)) continue;
      s += renderWire(b, wire, side, {
        opposite,
        selected: !opposite && !!marks?.selWires.includes(wire.id),
        bad: !!marks && a.badWires.has(wire.id),
        netHighlight: !!marks?.netWires?.has(wire.id),
        conducting: a.wireHoles.get(wire.id) ?? [],
      });
    }
    return s;
  };
  return (layers.opposite ? `<g class="opposite-layer">${draw(true)}</g>` : '') + draw(false);
}

export function renderHandles(b: Board, w: Wire, viewSide: Side): string {
  return w.points
    .map(([x, y], i) => {
      const [vx, vy] = viewPos(b, viewSide, x, y);
      return `<circle class="handle" data-handle="${i}" data-wire-handle="${esc(w.id)}" cx="${f(vx)}" cy="${f(vy)}" r="0.24"/>`;
    })
    .join('');
}

export function renderDraft(b: Board, side: Side, points: Hole[], kind: Wire['kind'], color: string): string {
  if (points.length === 0) return '';
  const p = pts(b, side, points);
  const ends = points.map(([x, y]) => viewPos(b, side, x, y)).map(([vx, vy]) => `<circle cx="${f(vx)}" cy="${f(vy)}" r="0.15"/>`).join('');
  return `<g class="draft draft-${kind}"><polyline points="${p}" style="stroke:${esc(color)}"/>${ends}</g>`;
}

/** 部品棚・手元に並べるイメージ（部品面から見た図） */
export function renderFootprintIcon(footprint: string, given: Part['params'] = {}, value = ''): string {
  const def = getFootprint(footprint);
  const params = def ? completeParams(def, given) : given;
  const geo = generateFootprint(footprint, params);
  const r = geo.bounds;
  const pad = 0.35;
  const x0 = Math.min(r.x0, ...geo.pins.map((p) => p.x - 0.3)) - pad;
  const y0 = Math.min(r.y0, ...geo.pins.map((p) => p.y - 0.3), geo.plusPin ? -0.9 : 0) - pad;
  const x1 = Math.max(r.x1, ...geo.pins.map((p) => p.x + 0.3)) + pad;
  const y1 = Math.max(r.y1, ...geo.pins.map((p) => p.y + 0.3)) + pad;
  // 小さい部品が大きく見えすぎないよう、最小の表示範囲をとる
  const w = Math.max(x1 - x0, 4);
  const h = Math.max(y1 - y0, 2.4);
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const board: Board = { cols: 1, rows: 1, pitchMm: 2.54, marginMm: 0, type: 'single', disabledHoles: [] };
  const part: Part = { id: '', ref: '', footprint, params, value, note: '', placement: null };
  const body = renderPart(board, part, { side: 'top', x: 0, y: 0, rot: 0 }, geo, 'top', {
    opposite: false,
    selected: false,
    state: 'ok',
    labels: false,
    icon: true,
  });
  return `<svg class="fp-icon" viewBox="${f(cx - w / 2)} ${f(cy - h / 2)} ${f(w)} ${f(h)}" aria-hidden="true">${body}</svg>`;
}
