import { renderFootprintIcon } from '../canvas/render';
import { CATEGORIES, FOOTPRINTS, type FootprintDef } from '../library/footprints';
import { itemName, paramSummary, shortSummary } from '../library/summary';
import type { Store } from '../model/store';
import type { HandItem, Part } from '../model/types';
import { removeFromHand } from './actions';
import { download, esc, html } from './dom';
import { openPartDialog } from './partDialog';

type SortKey = 'ref' | 'type';
let filterText = '';
let sortKey: SortKey = 'ref';

const refCompare = (a: string, b: string) => a.localeCompare(b, 'ja', { numeric: true });

export function sortedParts(parts: Part[], key: SortKey = 'ref'): Part[] {
  return [...parts].sort((a, b) =>
    key === 'type' ? a.footprint.localeCompare(b.footprint) || refCompare(a.ref, b.ref) : refCompare(a.ref, b.ref),
  );
}

export function placementLabel(part: Part): string {
  if (!part.placement) return '';
  return part.placement.side === 'top' ? '<span class="badge top">部品面</span>' : '<span class="badge bottom">はんだ面</span>';
}

/** 同じ種類・仕様・値の部品をまとめる */
export function bomGroups(parts: Part[]): Part[][] {
  const groups = new Map<string, Part[]>();
  for (const p of sortedParts(parts)) {
    const k = `${p.footprint}\u0000${JSON.stringify(p.params)}\u0000${p.value}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  return [...groups.values()];
}

export function bomCsv(parts: Part[]): string {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = [['Ref', '種類', '仕様', '値', '数量', 'メモ'].map(q).join(',')];
  for (const g of bomGroups(parts)) {
    const p = g[0];
    rows.push(
      [g.map((x) => x.ref).join(' '), itemName(p), paramSummary(p), p.value, String(g.length), g.map((x) => x.note).filter(Boolean).join(' / ')]
        .map(q)
        .join(','),
    );
  }
  return '﻿' + rows.join('\r\n') + '\r\n';
}

/** 棚のカード。押すとサイズや色を選ぶウィンドウが開く */
function shelfCard(def: FootprintDef, inHand: number): string {
  return `<button type="button" class="part-card" data-fp="${def.id}" title="クリックでサイズや色を選んで手元に置く">
    ${renderFootprintIcon(def.id)}
    <span class="name">${esc(def.name)}</span>
    ${inHand ? `<span class="in-hand-mark">手元に ${inHand}</span>` : ''}
  </button>`;
}

/** 手元のカード。設計画面の左パネルでも使う */
export function handCard(item: HandItem, opts: { title: string; count: number; draggable?: boolean; active?: boolean }): string {
  const spec = shortSummary(item);
  return `<div class="hand-card"><button type="button" class="part-card in-hand${opts.active ? ' active' : ''}" data-hand="${esc(item.id)}" title="${esc(opts.title)}"${opts.draggable ? ' draggable="true"' : ''}>
    ${renderFootprintIcon(item.footprint, item.params, item.value)}
    <span class="name">${esc(itemName(item))}${item.value ? ` <b>${esc(item.value)}</b>` : ''}</span>
    ${spec ? `<span class="spec">${esc(spec)}</span>` : ''}
    ${opts.count ? `<span class="count" title="配置済みの数">${opts.count}</span>` : ''}
  </button><button type="button" class="card-edit" data-edit="${esc(item.id)}" title="サイズや色を変える" aria-label="${esc(itemName(item))} の設定">⚙</button></div>`;
}

/** 手元の部品ごとの、配置済みの数 */
export function placedCounts(parts: Part[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const p of parts) if (p.handId) counts.set(p.handId, (counts.get(p.handId) ?? 0) + 1);
  return counts;
}

let category = CATEGORIES[0];

export function renderPartsTab(store: Store, el: HTMLElement): void {
  el.innerHTML = '';
  const hand = store.project.hand;
  const counts = placedCounts(store.project.parts);
  const shelf = FOOTPRINTS.filter((f) => category === 'all' || f.category === category);
  const wrap = html(`<div class="parts-tab">
    <div class="shelf-row">
      <section class="card shelf">
        <div class="row-between"><h2>部品棚</h2>
          <select class="category" aria-label="カテゴリ">
            ${CATEGORIES.map((c) => `<option value="${esc(c)}"${c === category ? ' selected' : ''}>${esc(c)}</option>`).join('')}
            <option value="all"${category === 'all' ? ' selected' : ''}>すべて</option>
          </select>
        </div>
        <p class="muted">使いそうな部品をクリックし、サイズや色を選んで手元に置きます。同じ種類をサイズ違いでいくつも置けます。</p>
        <div class="cards">${shelf.map((d) => shelfCard(d, hand.filter((h) => h.footprint === d.id).length)).join('')}</div>
      </section>
      <section class="card hand">
        <div class="row-between"><h2>手元（${hand.length} 種類）</h2></div>
        <p class="muted">手元の部品は設計画面の左に並び、何個でも配置できます。クリックすると棚に戻し、⚙ でサイズや色を変えられます。</p>
        <div class="cards">${hand.map((h) => handCard(h, { title: 'クリックで棚に戻す', count: counts.get(h.id) ?? 0 })).join('') || '<p class="empty">まだありません。左の棚から選んでください</p>'}</div>
      </section>
    </div>
    <section class="card">
      <div class="row-between"><h2>配置済みの部品（${store.project.parts.length} 個）</h2>
        <div class="tools">
          <input type="search" class="filter" placeholder="絞り込み" value="${esc(filterText)}">
          <select class="sort"><option value="ref"${sortKey === 'ref' ? ' selected' : ''}>Ref 順</option><option value="type"${sortKey === 'type' ? ' selected' : ''}>種類順</option></select>
          <button class="bom">部品表 CSV</button>
        </div>
      </div>
      <table class="parts-table"><thead><tr><th>Ref</th><th>種類</th><th>仕様</th><th>値</th><th>メモ</th><th>面</th><th></th></tr></thead><tbody></tbody></table>
    </section>
  </div>`);
  wrap.querySelectorAll('.cards').forEach((c) =>
    c.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('button');
      const edit = store.project.hand.find((h) => h.id === btn?.dataset.edit);
      if (edit) openPartDialog(store, edit.footprint, edit);
      else if (btn?.dataset.fp) openPartDialog(store, btn.dataset.fp);
      else if (btn?.dataset.hand) removeFromHand(store, btn.dataset.hand);
    }),
  );
  wrap.querySelector<HTMLSelectElement>('.category')!.addEventListener('change', (e) => {
    category = (e.target as HTMLSelectElement).value;
    renderPartsTab(store, el);
  });
  const tbody = wrap.querySelector('tbody')!;
  const refs = new Map<string, number>();
  for (const p of store.project.parts) refs.set(p.ref, (refs.get(p.ref) ?? 0) + 1);
  const f = filterText.trim().toLowerCase();
  const parts = sortedParts(store.project.parts, sortKey).filter((p) => {
    if (!f) return true;
    const name = itemName(p);
    return [p.ref, p.value, p.note, name].some((s) => s.toLowerCase().includes(f));
  });
  for (const p of parts) {
    const dup = (refs.get(p.ref) ?? 0) > 1;
    const tr = html<HTMLTableRowElement>(`<table><tbody><tr data-id="${esc(p.id)}">
      <td><input class="ref${dup ? ' invalid' : ''}" value="${esc(p.ref)}" title="${dup ? 'Ref が重複しています' : ''}"></td>
      <td>${esc(itemName(p))}</td>
      <td class="muted">${esc(paramSummary(p))}</td>
      <td><input class="value" value="${esc(p.value)}"></td>
      <td><input class="note" value="${esc(p.note)}"></td>
      <td>${placementLabel(p)}</td>
      <td><button class="danger small del" title="部品を基板から取り除く">削除</button></td>
    </tr></tbody></table>`).querySelector('tr')!;
    tbody.appendChild(tr);
  }
  if (!parts.length) tbody.innerHTML = `<tr><td colspan="7" class="empty">${store.project.parts.length ? '該当する部品がありません' : 'まだ配置した部品はありません（③ 設計で手元の部品を配置します）'}</td></tr>`;

  tbody.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    const id = t.closest('tr')?.dataset.id;
    if (!id) return;
    const field = t.classList.contains('ref') ? 'ref' : t.classList.contains('value') ? 'value' : t.classList.contains('note') ? 'note' : null;
    if (!field) return;
    const v = t.value.trim();
    if (field === 'ref' && !v) {
      store.emit('panel');
      return;
    }
    store.update((p) => {
      const part = p.parts.find((pp) => pp.id === id);
      if (part) part[field] = v;
    });
  });
  tbody.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (!t.classList.contains('del')) return;
    const id = t.closest('tr')?.dataset.id;
    const part = store.project.parts.find((p) => p.id === id);
    if (!part || !confirm(`${part.ref} を基板から取り除きますか？（配線は残ります）`)) return;
    store.update((p) => {
      p.parts = p.parts.filter((pp) => pp.id !== id);
    });
  });
  const filter = wrap.querySelector<HTMLInputElement>('.filter')!;
  filter.addEventListener('input', () => {
    filterText = filter.value;
    renderPartsTab(store, el);
    const nf = el.querySelector<HTMLInputElement>('.filter')!;
    nf.focus();
    nf.setSelectionRange(nf.value.length, nf.value.length);
  });
  wrap.querySelector<HTMLSelectElement>('.sort')!.addEventListener('change', (e) => {
    sortKey = (e.target as HTMLSelectElement).value as SortKey;
    renderPartsTab(store, el);
  });
  wrap.querySelector('.bom')!.addEventListener('click', () => {
    download(`${store.project.meta.name || 'project'}-BOM.csv`, bomCsv(store.project.parts), 'text/csv');
  });
  el.appendChild(wrap);
}
