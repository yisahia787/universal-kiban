import type { Store } from '../model/store';
import type { Hole } from '../model/types';
import { holeLabel } from '../logic/geometry';
import { pathText } from '../logic/shortPath';
import { MANY_PINS } from '../logic/connections';
import { connectedRows, openRows } from './connectionList';
import { esc, html } from './dom';
import { getViews } from './designTab';
import { createExportCard } from './exportCard';
import { getViewerViews } from './viewerTab';
import { showOnDiagram } from './viewMode';

export function renderCheckTab(store: Store, el: HTMLElement): void {
  const { connected, open } = store.analysis.connections;
  const issues = store.analysis.issues.filter((i) => !i.open).sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'error' ? -1 : 1));
  const p = store.project;
  const placed = p.parts.filter((x) => x.placement).length;
  el.innerHTML = '';
  const wrap = html(`<div class="check-tab">
    <div class="check-side"><section class="card">
      <h2>概要</h2>
      <ul class="summary">
        <li>基板: ${p.board.cols} × ${p.board.rows} 穴（${p.board.type === 'single' ? '片面' : '両面スルーホール'}）</li>
        <li>部品: ${p.parts.length} 個（配置済み ${placed} 個）</li>
        <li>配線: ${p.wires.length} 本（部品面 ${p.wires.filter((w) => w.side === 'top').length} 本・はんだ面 ${p.wires.filter((w) => w.side === 'bottom').length} 本）</li>
        <li>つながり: ${connected.length} 組、つながっていないもの: ${open.length} 件</li>
      </ul>
    </section></div>
    <div class="check-main"><section class="card">
      <h2>チェック結果（${issues.length} 件）</h2>
      <p class="muted">項目をクリックすると図の該当箇所へ移動します。</p>
      <ul class="issues">${
        issues
          .map(
            (i, idx) =>
              `<li class="issue ${i.severity}" data-idx="${idx}"><span class="badge ${i.severity}">${i.severity === 'error' ? 'エラー' : '警告'}</span> ${esc(i.message)} ${i.path?.length ? `<div class="route">経路: ${esc(pathText(i.path))}</div>` : `<small>${i.holes
                .slice(0, 4)
                .map(([x, y]) => holeLabel(x, y))
                .join(', ')}${i.holes.length > 4 ? '…' : ''}</small>`}</li>`,
          )
          .join('') || '<li class="empty">問題は見つかりませんでした</li>'
      }</ul>
    </section>
    <section class="card">
      <h2>つながっていないもの（${open.length} 件）</h2>
      <p class="muted">マイコンボードと ${MANY_PINS} ピン以上の部品の使っていないピン、NC（未接続）のピン、使っていない基板の端子は載せていません。</p>
      <ul class="issues open-list">${openRows(store) || '<li class="empty">ありません</li>'}</ul>
    </section>
    <section class="card">
      <h2>つながっているもの（${connected.length} 組）</h2>
      <p class="muted">同じ行のピンと基板の端子が、互いにつながっています。クリックすると図で強調します。</p>
      <ul class="issues net-rows">${connectedRows(store) || '<li class="empty">まだありません</li>'}</ul>
    </section></div>
  </div>`);
  wrap.querySelector('.issues')!.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLLIElement>('.issue');
    if (!li) return;
    const issue = issues[Number(li.dataset.idx)];
    showOnDiagram(store, { parts: issue.partId ? [issue.partId] : [], wires: issue.wireIds, holes: issue.holes }, () => (store.ui.viewOnly ? getViewerViews() : getViews()));
  });
  const views = () => (store.ui.viewOnly ? getViewerViews() : getViews());
  wrap.querySelector('.open-list')!.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('[data-open]');
    if (!li) return;
    const items = li.dataset.open!.split(',').map((i) => open[Number(i)]);
    const unwired = items.filter((o) => o.kind === 'pin').flatMap((o) => o.pins.map((p) => p.partId));
    showOnDiagram(store, { parts: [...new Set(unwired)], wires: items.flatMap((o) => o.wireIds), holes: items.flatMap((o) => o.holes) }, views);
  });
  wrap.querySelector('.net-rows')!.addEventListener('click', (e) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('[data-net]');
    const net = li && store.analysis.nets.get(li.dataset.net!);
    if (!net) return;
    const holes = [...net.holes].map((k) => k.split(',').map(Number) as Hole);
    showOnDiagram(store, { holes, net: holes[0] }, views);
  });
  wrap.querySelector('.check-side')!.appendChild(createExportCard(store));
  el.appendChild(wrap);
}
