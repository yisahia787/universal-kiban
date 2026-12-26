import type { Analysis } from '../logic/analysis';
import type { Project } from '../model/types';
import { download, esc, html, safeName } from '../ui/dom';
import { boardSvg, sidesOf, type DrawingOptions, type SideChoice } from './boardSvg';
import { GAP_MM, PAGE_MARGIN_MM, planPrint, type Paper, type PrintPlan } from './printLayout';

export const SIDE_SUFFIX: Record<SideChoice, string> = { both: '両面', top: '部品面', bottom: 'はんだ面' };

const SHAPE_PROPS: [string, string][] = [
  ['fill', ''],
  ['fill-opacity', '1'],
  ['stroke', 'none'],
  ['stroke-width', ''],
  ['stroke-opacity', '1'],
  ['stroke-dasharray', 'none'],
  ['stroke-linecap', 'butt'],
  ['stroke-linejoin', 'miter'],
  ['opacity', '1'],
];
const TEXT_PROPS: [string, string][] = [
  ['font-size', ''],
  ['font-weight', '400'],
  ['text-anchor', 'start'],
];

/** 画面の CSS で決まる見た目を属性として書き込み、CSS なしで（他のソフトでも）同じに見える SVG にする */
function inlineStyles(svgText: string): SVGSVGElement {
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden';
  host.innerHTML = svgText;
  document.body.appendChild(host);
  const svg = host.firstElementChild as SVGSVGElement;
  svg.querySelectorAll('.hit').forEach((e) => e.remove());
  const els = [...svg.querySelectorAll<SVGElement>('*')];
  // 途中で書き換えると後の要素の計算に影響するので、先にすべて読み取る
  const values = els.map((el) => {
    const cs = getComputedStyle(el);
    const tag = el.tagName.toLowerCase();
    const isText = tag === 'text';
    const isShape = isText || ['rect', 'circle', 'path', 'polyline', 'line'].includes(tag);
    const props = isText ? [...SHAPE_PROPS, ...TEXT_PROPS] : isShape ? SHAPE_PROPS : tag === 'g' ? ([['opacity', '1']] as [string, string][]) : [];
    const attrs = new Map<string, string>();
    for (const [p, def] of props) {
      let v = cs.getPropertyValue(p).trim();
      const m = v.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)$/);
      if (m) {
        if (m[4] !== undefined) {
          const op = Number(m[4]) * Number(cs.getPropertyValue(`${p}-opacity`) || 1);
          attrs.set(`${p}-opacity`, String(op));
        }
        v = '#' + [m[1], m[2], m[3]].map((n) => Number(n).toString(16).padStart(2, '0')).join('');
      }
      if (attrs.has(p)) continue; // 色の透明度から決めた値を優先
      if (/^[\d.]+px$/.test(v)) v = v.slice(0, -2);
      if (v !== def) attrs.set(p, v.replace(/px/g, ''));
    }
    if (attrs.get('stroke') === undefined) for (const p of [...attrs.keys()]) if (p.startsWith('stroke')) attrs.delete(p);
    return { attrs, halo: isText && attrs.has('stroke') && cs.getPropertyValue('paint-order').startsWith('stroke') };
  });
  els.forEach((el, i) => {
    for (const a of [...el.attributes]) if (a.name === 'class' || a.name === 'style' || a.name.startsWith('data-')) el.removeAttribute(a.name);
    for (const [k, v] of values[i].attrs) el.setAttribute(k, v);
    if (values[i].halo) {
      // 文字の白い縁取り。paint-order に対応しないソフトのため、縁だけの文字を下に敷く
      const under = el.cloneNode(true) as SVGElement;
      under.setAttribute('fill', 'none');
      el.before(under);
      for (const p of ['stroke', 'stroke-width', 'stroke-opacity', 'stroke-linejoin']) el.removeAttribute(p);
    }
  });
  svg.setAttribute('font-family', getComputedStyle(document.documentElement).fontFamily.replace(/"/g, "'"));
  host.remove();
  return svg;
}

const serialize = (svg: SVGSVGElement): string => new XMLSerializer().serializeToString(svg);

const fileName = (project: Project, choice: SideChoice, ext: string) => `${safeName(project.meta.name)}-${SIDE_SUFFIX[choice]}.${ext}`;

export function exportSvg(project: Project, a: Analysis, choice: SideChoice, o: DrawingOptions): string {
  const { svg } = boardSvg(project, a, choice, o, { background: true });
  const name = fileName(project, choice, 'svg');
  download(name, `<?xml version="1.0" encoding="UTF-8"?>\n${serialize(inlineStyles(svg))}`, 'image/svg+xml');
  return name;
}

/** PNG の大きさ。1 ピッチ 40px（約 400dpi）を基本に、大きい基板ではブラウザの上限に収まるよう下げる */
export function pngScale(w: number, h: number): number {
  return Math.min(40, 8000 / Math.max(w, h), Math.sqrt(40e6 / (w * h)));
}

export async function exportPng(project: Project, a: Analysis, choice: SideChoice, o: DrawingOptions): Promise<string> {
  const { svg } = boardSvg(project, a, choice, o, { background: true });
  const el = inlineStyles(svg);
  const [, , w, h] = el.getAttribute('viewBox')!.split(' ').map(Number);
  const k = pngScale(w, h);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * k);
  canvas.height = Math.round(h * k);
  el.setAttribute('width', String(canvas.width));
  el.setAttribute('height', String(canvas.height));
  const url = URL.createObjectURL(new Blob([serialize(el)], { type: 'image/svg+xml' }));
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('画像に変換できませんでした'));
      img.src = url;
    });
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
  } finally {
    URL.revokeObjectURL(url);
  }
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('PNG を作れませんでした');
  const name = fileName(project, choice, 'png');
  download(name, blob);
  return name;
}

export interface PrintOptions extends DrawingOptions {
  paper: Paper;
  /** 倍率補正（%） */
  scalePercent: number;
}

function printItems(project: Project, a: Analysis, choice: SideChoice, o: PrintOptions) {
  return sidesOf(choice).map((side) => boardSvg(project, a, side, o, { scale: o.scalePercent / 100 }));
}

export function printPlan(project: Project, a: Analysis, choice: SideChoice, o: PrintOptions): PrintPlan {
  return planPrint(
    printItems(project, a, choice, o).map((i) => ({ w: i.widthMm, h: i.heightMm })),
    o.paper,
  );
}

/** 原寸の印刷用ページを作って、ブラウザの印刷画面を開く */
export function printBoard(project: Project, a: Analysis, choice: SideChoice, o: PrintOptions): void {
  document.querySelector('.print-root')?.remove();
  const items = printItems(project, a, choice, o);
  const plan = printPlan(project, a, choice, o);
  const b = project.board;
  // 目盛りにも補正をかけるので、補正が正しければちょうど 50mm で印刷される
  const k = o.scalePercent / 100;
  const ticks = [0, 10, 20, 30, 40, 50].map((t) => `<path d="M${t + 0.5} ${t % 50 ? 2.5 : 1}V5"/>`).join('');
  const header = `<header>
      <div><h1>${esc(project.meta.name)}</h1><p>${b.cols} × ${b.rows} 穴・ピッチ ${b.pitchMm}mm・原寸（1:1）</p></div>
      <figure><svg viewBox="0 0 51 5.5" width="${51 * k}mm" height="${5.5 * k}mm" fill="none" stroke="#000" stroke-width="0.2">${ticks}<path d="M0.5 5H50.5"/></svg><figcaption>定規で測って 50mm なら原寸です</figcaption></figure>
    </header>`;
  const groups = plan.arrangement === 'pages' ? items.map((i) => [i]) : [items];
  const root = html(`<div class="print-root">
    <style>@page { size: ${o.paper} ${plan.orientation}; margin: ${PAGE_MARGIN_MM}mm; }</style>
    ${groups.map((g) => `<section class="print-page">${header}<div class="print-boards ${plan.arrangement}" style="gap:${GAP_MM}mm">${g.map((i) => i.svg).join('')}</div></section>`).join('')}
  </div>`);
  document.body.appendChild(root);
  document.body.classList.add('printing');
  const title = document.title;
  document.title = `${safeName(project.meta.name)}-原寸印刷`; // PDF に保存するときのファイル名になる
  window.addEventListener(
    'afterprint',
    () => {
      root.remove();
      document.body.classList.remove('printing');
      document.title = title;
    },
    { once: true },
  );
  window.print();
}
