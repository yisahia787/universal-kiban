import { BoardView } from '../canvas/boardView';
import { holeKey, holeLabel, pinsAt, polylineLength, type PlacedPin } from '../logic/geometry';
import type { Net } from '../logic/analysis';
import type { Store } from '../model/store';
import type { Hole, Part, Side } from '../model/types';
import { TOOL_LABELS } from './actions';
import { esc, html } from './dom';
import { itemName, paramSummary } from '../library/summary';
import { bomGroups } from './partsTab';
import { showOnDiagram } from './viewMode';

let views: BoardView[] = [];
let viewsKey = '';
let shell: HTMLElement | null = null;

export const getViewerViews = (): BoardView[] => views;

export function renderViewerViews(): void {
  for (const v of views) v.render();
}

export function closeViewer(): void {
  for (const v of views) v.destroy();
  views = [];
  viewsKey = '';
  shell = null;
}

const sideName = (s: Side) => (s === 'top' ? '部品面' : 'はんだ面');
const partOf = (store: Store, id: string): Part | undefined => store.project.parts.find((p) => p.id === id);

/** 「R1.2（K）」のような書き方。押すとその部品の情報に切り替わる */
function pinChip(store: Store, p: PlacedPin): string {
  return `<button class="chip" data-part-id="${esc(p.partId)}">${esc(partOf(store, p.partId)?.ref ?? '?')}.${esc(p.num)}${p.name ? ` ${esc(p.name)}` : ''}</button>`;
}

function netBlock(store: Store, net: Net | undefined): string {
  if (!net || (net.pins.length < 2 && !net.wires.size)) return '<p class="muted">ほかの部品とはつながっていません</p>';
  return `<h3>つながり${net.name ? `：${esc(net.name)}` : ''}</h3>
    <div class="chips">${net.pins.map((p) => pinChip(store, p)).join('') || '<span class="muted">部品のピンはありません</span>'}</div>
    ${net.terminals.length ? `<p>基板の端子: ${net.terminals.map(esc).join(', ')}</p>` : ''}
    <p class="muted">配線 ${net.wires.size} 本</p>`;
}

function holeInfo(store: Store, hole: Hole): string {
  const a = store.analysis;
  const k = holeKey(hole[0], hole[1]);
  const pins = a.pinsByHole.get(k) ?? [];
  const net = a.nets.get(a.netOfHole.get(k) ?? '');
  const rows = pins
    .map((p) => {
      const part = partOf(store, p.partId);
      return `<p><b>${esc(part?.ref ?? '?')}</b> ${esc(part ? part.value || itemName(part) : '')}<br>ピン ${esc(p.num)}${p.name ? `「${esc(p.name)}」` : ''}・${sideName(part?.placement?.side ?? 'top')}</p>`;
    })
    .join('');
  const covered = store.project.insulation.filter((i) => i.x === hole[0] && i.y === hole[1]).map((i) => `<p>${sideName(i.side)}は絶縁（すずめっき線は触れないように通す）</p>`);
  return `<h2>穴 ${holeLabel(hole[0], hole[1])}</h2>${rows}${covered.join('')}${pins.length || net ? netBlock(store, net) : '<p class="muted">何もつながっていません</p>'}`;
}

function partInfo(store: Store, part: Part): string {
  const a = store.analysis;
  const spec = paramSummary(part);
  const pins = part.placement ? pinsAt(part, part.placement) : [];
  return `<h2>${esc(part.ref)}${part.value ? ` <small>${esc(part.value)}</small>` : ''}</h2>
    <p>${esc(itemName(part))}・${sideName(part.placement?.side ?? 'top')}</p>
    ${spec ? `<p class="muted">${esc(spec)}</p>` : ''}${part.note ? `<p>${esc(part.note)}</p>` : ''}
    <table class="pins"><thead><tr><th>ピン</th><th>穴</th><th>つながる先</th></tr></thead><tbody>${pins
      .map((p) => {
        const net = a.nets.get(a.netOfHole.get(holeKey(p.x, p.y)) ?? '');
        const others = (net?.pins ?? []).filter((q) => !(q.partId === part.id && q.num === p.num));
        return `<tr><td>${esc(p.num)}${p.name ? ` ${esc(p.name)}` : ''}</td><td><button class="chip" data-hole="${p.x},${p.y}">${holeLabel(p.x, p.y)}</button></td><td>${net?.name ? `<b>${esc(net.name)}</b> ` : ''}${esc([...(net?.terminals ?? []).map((t) => `基板 ${t}`), ...others.map((q) => `${partOf(store, q.partId)?.ref ?? '?'}.${q.num}`)].join(', ')) || '—'}</td></tr>`;
      })
      .join('')}</tbody></table>`;
}

function info(store: Store): string {
  const ui = store.ui;
  const parts = store.project.parts.filter((p) => ui.selParts.includes(p.id));
  if (parts.length === 1) return partInfo(store, parts[0]);
  if (parts.length) return `<h2>${parts.length} 個の部品</h2><div class="chips">${parts.map((p) => `<button class="chip" data-part-id="${esc(p.id)}">${esc(p.ref)}</button>`).join('')}</div>`;
  const wires = store.project.wires.filter((w) => ui.selWires.includes(w.id));
  if (wires.length)
    return wires
      .map((w) => {
        const e = w.points[w.points.length - 1];
        const mm = (polylineLength(w.points) * store.project.board.pitchMm).toFixed(1);
        return `<h2>${TOOL_LABELS[w.kind]} <small>${sideName(w.side)}</small></h2><p>${holeLabel(...w.points[0])} → ${holeLabel(...e)}・約 ${mm}mm</p>`;
      })
      .join('');
  if (ui.netHole) return holeInfo(store, ui.netHole);
  if (!store.project.parts.length && !store.project.wires.length)
    return '<h2>プロジェクトを開いてください</h2><p>PC の「保存」で作ったファイル（.ukb.json）を、上の「開く」から選びます。</p>';
  const named = [...store.analysis.nets.values()].filter((n) => n.name);
  return `<h2>${esc(store.project.meta.name)}</h2><p class="muted">部品や穴を押すと、名前とつながりを表示します。</p>
    ${named.length ? `<h3>名前付きネット</h3><div class="chips">${named.map((n) => `<button class="chip" data-hole="${esc([...n.holes][0])}">${esc(n.name!)}</button>`).join('')}</div>` : ''}`;
}

/** 図の画面（表示専用モード） */
export function renderViewerTab(store: Store, el: HTMLElement): void {
  const ui = store.ui;
  if (!shell || !el.contains(shell)) {
    closeViewer();
    el.innerHTML = '';
    shell = html('<div class="viewer"><div class="viewer-bar"></div><div class="viewer-body"><div class="views"></div><aside class="viewer-info" aria-live="polite"></aside></div></div>');
    el.appendChild(shell);
    shell.querySelector('.viewer-bar')!.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest('button');
      const v = btn?.dataset.show;
      if (v === 'both') store.setUi({ layout: 'lr', camera: null });
      // 片面どうしの切り替えでは、見ている場所と拡大率を保つ
      else if (v) store.setUi({ layout: 'overlay', overlaySide: v as Side, ...(store.ui.layout === 'overlay' ? {} : { camera: null }) });
      else if (btn?.classList.contains('fit')) store.setUi({ camera: null }, 'view');
    });
    shell.querySelector('.viewer-bar')!.addEventListener('change', (e) => {
      store.setUi({ layers: { ...store.ui.layers, opposite: (e.target as HTMLInputElement).checked } });
    });
    shell.querySelector('.viewer-info')!.addEventListener('click', (e) => {
      const chip = (e.target as HTMLElement).closest<HTMLElement>('.chip');
      if (chip?.dataset.partId) {
        const part = partOf(store, chip.dataset.partId);
        if (part?.placement) showOnDiagram(store, { parts: [part.id], holes: pinsAt(part, part.placement).map((p) => [p.x, p.y]) }, getViewerViews);
      } else if (chip?.dataset.hole) {
        const hole = chip.dataset.hole.split(',').map(Number) as Hole;
        store.setUi({ netHole: hole, selParts: [], selWires: [] });
        views[0]?.focusHoles([hole]);
      }
    });
  }
  const shown = ui.layout === 'overlay' ? ui.overlaySide : 'both';
  shell.querySelector('.viewer-bar')!.innerHTML = `<div class="segmented" role="group" aria-label="表示する面">${(
    [
      ['top', '部品面'],
      ['bottom', 'はんだ面'],
      ['both', '両面'],
    ] as const
  )
    .map(([v, l]) => `<button data-show="${v}" aria-pressed="${shown === v}"${shown === v ? ' class="active"' : ''}>${l}</button>`)
    .join('')}</div>
    <label class="inline"><input type="checkbox"${ui.layers.opposite ? ' checked' : ''}>反対面<span class="wide-only">も薄く表示</span></label>
    <button class="fit">全体表示</button>`;
  const container = shell.querySelector<HTMLElement>('.views')!;
  if (viewsKey !== shown) {
    for (const v of views) v.destroy();
    views = (shown === 'both' ? (['top', 'bottom'] as Side[]) : [shown]).map((s) => new BoardView(store, s, 'view'));
    viewsKey = shown;
    container.className = `views ${shown === 'both' ? 'viewer-both' : ''}`;
    container.replaceChildren(...views.map((v) => v.el));
  }
  const panel = shell.querySelector<HTMLElement>('.viewer-info')!;
  const body = info(store);
  if (panel.innerHTML !== body) {
    panel.innerHTML = body;
    panel.scrollTop = 0;
  }
  requestAnimationFrame(renderViewerViews);
}

/** 部品表（表示専用モード） */
export function renderViewerParts(store: Store, el: HTMLElement): void {
  const groups = bomGroups(store.project.parts);
  const wrap = html(`<div class="viewer-parts"><section class="card"><h2>部品表（${store.project.parts.length} 個）</h2>
    <p class="muted">行を押すと、図の中の位置を表示します。</p>
    <table class="parts-table"><thead><tr><th>Ref</th><th>種類</th><th>値</th><th>数量</th></tr></thead><tbody>${
      groups
        .map((g, i) => {
          const spec = paramSummary(g[0]);
          const notes = g.map((p) => p.note).filter(Boolean).join(' / ');
          return `<tr data-group="${i}"><td><button class="chip">${esc(g.map((p) => p.ref).join(' '))}</button></td><td>${esc(itemName(g[0]))}${spec ? `<br><small class="muted">${esc(spec)}</small>` : ''}${notes ? `<br><small>${esc(notes)}</small>` : ''}</td><td>${esc(g[0].value)}</td><td>${g.length}</td></tr>`;
        })
        .join('') || '<tr><td colspan="4" class="empty">部品がありません</td></tr>'
    }</tbody></table></section></div>`);
  wrap.querySelector('tbody')!.addEventListener('click', (e) => {
    const g = groups[Number((e.target as HTMLElement).closest<HTMLElement>('tr')?.dataset.group ?? -1)];
    if (!g) return;
    const holes = g.flatMap((p) => (p.placement ? pinsAt(p, p.placement).map((q) => [q.x, q.y] as Hole) : []));
    showOnDiagram(store, { parts: g.map((p) => p.id), holes }, getViewerViews);
  });
  el.replaceChildren(wrap);
}
