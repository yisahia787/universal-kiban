import { renderBoard, renderContents } from '../canvas/render';
import type { Analysis } from '../logic/analysis';
import { partShift, viewRect } from '../logic/boardLayout';
import { boundsAt, partGeometry, shiftRect, viewX } from '../logic/geometry';
import type { Project, Side } from '../model/types';

/** 出力する面 */
export type SideChoice = 'both' | Side;

export interface DrawingOptions {
  /** 反対面の部品・配線を薄く描く */
  opposite: boolean;
  labels: boolean;
  coords: boolean;
}

/** ピッチ単位の表示範囲 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const sidesOf = (c: SideChoice): Side[] => (c === 'both' ? ['top', 'bottom'] : [c]);

const f = (n: number): string => (Math.round(n * 1000) / 1000).toString();

/** 基板・座標・見出しと、基板からはみ出した部品の外形まで入る範囲 */
export function drawingBox(project: Project, side: Side, o: DrawingOptions): Box {
  const b = project.board;
  const e = viewRect(b, side);
  let x0 = e.x0 - (o.coords ? 1.9 : 0.4);
  let y0 = e.y0 - (o.coords ? 1.2 : 0.4);
  let x1 = e.x1 + 0.4;
  let y1 = e.y1 + 1.4;
  // 小さい基板でも「はんだ面（裏）から見た図・左右反転」の見出しが切れないようにする
  x0 = Math.min(x0, x1 - 10);
  for (const part of project.parts) {
    const pl = part.placement;
    if (!pl || (pl.side !== side && !o.opposite)) continue;
    const r = shiftRect(boundsAt(pl, partGeometry(part).bounds), partShift(b, part, pl));
    const vx = [viewX(b, side, r.x0), viewX(b, side, r.x1)];
    x0 = Math.min(x0, Math.min(...vx) - 0.4);
    x1 = Math.max(x1, Math.max(...vx) + 0.4);
    y0 = Math.min(y0, r.y0 - 0.4);
    y1 = Math.max(y1, r.y1 + 0.4);
  }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

function drawing(project: Project, a: Analysis, side: Side, o: DrawingOptions): string {
  const layers = { topParts: true, topWires: true, bottomParts: true, bottomWires: true, opposite: o.opposite, labels: o.labels };
  return renderBoard(project.board, side, null, o.coords) + renderContents(project, a, side, layers);
}

const GAP = 1.5;

/** 選んだ面を左右に並べた 1 つの SVG。width / height は実寸（mm） */
export function boardSvg(
  project: Project,
  a: Analysis,
  choice: SideChoice,
  o: DrawingOptions,
  opts: { background?: boolean; scale?: number } = {},
): { svg: string; widthMm: number; heightMm: number } {
  const items = sidesOf(choice).map((side) => ({ side, box: drawingBox(project, side, o) }));
  const w = items.reduce((n, i) => n + i.box.w, 0) + GAP * (items.length - 1);
  const top = Math.min(...items.map((i) => i.box.y));
  const h = Math.max(...items.map((i) => i.box.y + i.box.h)) - top;
  let x = 0;
  let body = '';
  for (const { side, box } of items) {
    body += `<g transform="translate(${f(x - box.x)} ${f(-top)})">${drawing(project, a, side, o)}</g>`;
    x += box.w + GAP;
  }
  const k = project.board.pitchMm * (opts.scale ?? 1);
  const widthMm = w * k;
  const heightMm = h * k;
  const bg = opts.background ? `<rect x="0" y="0" width="${f(w)}" height="${f(h)}" fill="#ffffff"/>` : '';
  // XML で使えない制御文字が名前などに混ざっていても、壊れた SVG にしない
  // eslint-disable-next-line no-control-regex
  const safe = body.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${f(w)} ${f(h)}" width="${f(widthMm)}mm" height="${f(heightMm)}mm">${bg}${safe}</svg>`,
    widthMm,
    heightMm,
  };
}
