import { BoardView, DND_TYPE, setDragItem } from '../canvas/boardView';
import { completeParams, getFootprint } from '../library/footprints';
import { BAND_COLORS, COLOR_NAMES, GOLD, SILVER, parseResistance, resistorBands } from '../logic/colorCode';
import { holeKey, holeLabel, partGeometry, pinsAt, polylineLength } from '../logic/geometry';
import { checkPlacement } from '../logic/placement';
import type { Layers, Store, Tool } from '../model/store';
import type { Part, Rotation, Side } from '../model/types';
import { deleteSelection, flipSelection, rotateSelection, setTool, startPlacing, TOOL_LABELS } from './actions';
import { isHole } from '../logic/boardLayout';
import { conductingHoles } from '../logic/conduction';
import { pathText } from '../logic/shortPath';
import { esc, html } from './dom';
import { itemName } from '../library/summary';
import { openPartDialog } from './partDialog';
import { changedKey, paramFields, readParams } from './partForm';
import { handCard, placedCounts, placementLabel, sortedParts } from './partsTab';

let views: BoardView[] = [];
let viewsKey = '';
let shell: HTMLElement | null = null;

const TOOL_KEYS: Record<Tool, string> = { select: 'V', bare: 'W', bridge: 'B', insulated: 'J', insulate: 'I', net: 'N' };
const LAYER_LABELS: [keyof Layers, string][] = [
  ['topParts', '部品面の部品'],
  ['topWires', '部品面の配線'],
  ['bottomParts', 'はんだ面の部品'],
  ['bottomWires', 'はんだ面の配線'],
  ['opposite', '反対面を半透明で表示'],
  ['labels', '部品ラベル'],
  ['coords', '座標'],
];

export function getViews(): BoardView[] {
  return views;
}

function ensureViews(store: Store, container: HTMLElement): void {
  const { layout, overlaySide } = store.ui;
  const key = layout === 'overlay' ? `overlay-${overlaySide}` : layout;
  if (key !== viewsKey) {
    for (const v of views) v.destroy();
    views = layout === 'overlay' ? [new BoardView(store, overlaySide)] : [new BoardView(store, 'top'), new BoardView(store, 'bottom')];
    viewsKey = key;
  }
  container.className = `views layout-${layout}`;
  for (const v of views) if (v.el.parentElement !== container) container.appendChild(v.el);
}

export function renderDesignViews(): void {
  for (const v of views) v.render();
}

/** 被覆線の色（よく使う 8 色） */
const WIRE_COLORS: [string, string][] = [
  ['#d33b3b', '赤'],
  ['#222222', '黒'],
  ['#1e5bc6', '青'],
  ['#2e8b3e', '緑'],
  ['#f2c200', '黄'],
  ['#f57c00', '橙'],
  ['#f5f5f5', '白'],
  ['#7b3fa0', '紫'],
];

/**
 * 被覆線の色を選ぶ。選択中の被覆線があればその色を変え、
 * なければ被覆線ツールに切り替えて、次に引く被覆線の色にする。
 */
function pickWireColor(store: Store, color: string): void {
  const selected = store.project.wires.filter((w) => store.ui.selWires.includes(w.id) && w.kind === 'insulated');
  if (store.ui.tool === 'select' && selected.length) {
    store.update((p) => {
      for (const w of p.wires) if (selected.some((s) => s.id === w.id)) w.color = color;
    });
    store.setUi({ wireColor: color });
    return;
  }
  store.setUi({ wireColor: color, tool: 'insulated', placing: null, draft: store.ui.draft?.kind === 'insulated' ? store.ui.draft : null });
}

function toolbar(store: Store): HTMLElement {
  const ui = store.ui;
  const tb = html(`<div class="toolbar" style="--wire-color:${esc(ui.wireColor)}">
    <div class="group tools">
      ${(Object.keys(TOOL_LABELS) as Tool[])
        .map((t) => `<button data-tool="${t}" class="tool tool-${t}${ui.tool === t ? ' active' : ''}" title="${TOOL_LABELS[t]}（${TOOL_KEYS[t]}）"><span class="swatch"></span>${TOOL_LABELS[t]}</button>`)
        .join('')}
    </div>
    <div class="group wire-colors" role="group" aria-label="被覆線の色">
      ${WIRE_COLORS.map(([c, n]) => `<button class="color-swatch${ui.wireColor.toLowerCase() === c ? ' active' : ''}" data-color="${c}" title="被覆線：${n}" aria-label="被覆線 ${n}" style="--c:${c}"></button>`).join('')}
      <label class="inline color" title="被覆線：その他の色"><input type="color" name="wireColor" value="${esc(ui.wireColor)}"></label>
    </div>
    <div class="group">
      <label class="inline">表示<select name="layout">
        <option value="lr"${ui.layout === 'lr' ? ' selected' : ''}>左右に並べる</option>
        <option value="tb"${ui.layout === 'tb' ? ' selected' : ''}>上下に並べる</option>
        <option value="overlay"${ui.layout === 'overlay' ? ' selected' : ''}>重ねて表示</option>
      </select></label>
      ${ui.layout === 'overlay' ? `<button class="switch-side" title="操作する面を切り替え（Tab）">操作中: ${ui.overlaySide === 'top' ? '部品面' : 'はんだ面'} ⇄</button>` : ''}
      <details class="layers"><summary>レイヤー</summary><div class="menu">
        ${LAYER_LABELS.map(([k, l]) => `<label class="inline"><input type="checkbox" name="${k}"${ui.layers[k] ? ' checked' : ''}> ${l}</label>`).join('')}
      </div></details>
      <button class="fit" title="全体表示（0）">全体表示</button>
    </div>
  </div>`);
  tb.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest('button');
    if (!btn) return;
    if (btn.dataset.tool) setTool(store, btn.dataset.tool as Tool);
    else if (btn.dataset.color) pickWireColor(store, btn.dataset.color);
    else if (btn.classList.contains('fit')) store.setUi({ camera: null }, 'view');
    else if (btn.classList.contains('switch-side')) toggleOverlaySide(store);
  });
  tb.querySelector<HTMLInputElement>('[name=wireColor]')!.addEventListener('change', (e) => {
    pickWireColor(store, (e.target as HTMLInputElement).value);
  });
  tb.querySelector<HTMLSelectElement>('[name=layout]')!.addEventListener('change', (e) => {
    store.setUi({ layout: (e.target as HTMLSelectElement).value as Store['ui']['layout'], camera: null });
  });
  tb.querySelectorAll<HTMLInputElement>('.layers input').forEach((i) =>
    i.addEventListener('change', () => store.setUi({ layers: { ...store.ui.layers, [i.name]: i.checked } }, 'view')),
  );
  return tb;
}

export function toggleOverlaySide(store: Store): void {
  if (store.ui.layout !== 'overlay') return;
  store.setUi({ overlaySide: store.ui.overlaySide === 'top' ? 'bottom' : 'top', draft: null, selParts: [], selWires: [] });
}

function leftPanel(store: Store): HTMLElement {
  const placed = sortedParts(store.project.parts.filter((p) => p.placement));
  const counts = placedCounts(placed);
  const hand = store.project.hand;
  const item = (p: Part) => {
    const sel = store.ui.selParts.includes(p.id);
    return `<li class="part-item${sel ? ' selected' : ''}" data-id="${esc(p.id)}" title="クリックで選択">
      <span class="ref">${esc(p.ref)}</span><span class="val">${esc(p.value || itemName(p))}</span>${placementLabel(p)}</li>`;
  };
  const panel = html(`<aside class="panel left">
    <div class="row-between"><h3>手元の部品</h3><button class="small goto-shelf" title="② 部品リストで手元の部品を選びます">部品棚</button></div>
    <p class="muted hint">クリック→穴をクリックで配置（続けて置けます）。ビューへドラッグしても置けます。</p>
    <div class="cards compact">${
      hand.map((h) => handCard(h, { title: 'クリックしてから穴をクリックで配置', count: counts.get(h.id) ?? 0, draggable: true, active: store.ui.placing?.item.id === h.id })).join('') ||
      '<p class="empty">手元に部品がありません。「部品棚」から選んでください</p>'
    }</div>
    <h3>配置済み（${placed.length}）</h3>
    <ul class="part-list">${placed.map(item).join('') || '<li class="empty">なし</li>'}</ul>
  </aside>`);
  panel.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.closest('.goto-shelf')) return store.setUi({ tab: 'parts', placing: null, draft: null });
    const btn = t.closest<HTMLElement>('button');
    const item = store.project.hand.find((h) => h.id === (btn?.dataset.hand ?? btn?.dataset.edit));
    if (item && btn?.dataset.edit) return openPartDialog(store, item.footprint, item);
    if (item) {
      if (store.ui.placing?.item.id === item.id) {
        store.setUi({ placing: null });
        store.setMessage('');
      } else startPlacing(store, item);
      return;
    }
    const li = t.closest<HTMLLIElement>('.part-item');
    const part = li && store.project.parts.find((p) => p.id === li.dataset.id);
    if (!part?.placement) return;
    store.setUi({ selParts: [part.id], selWires: [], tool: 'select', placing: null });
    const pins = pinsAt(part, part.placement).map((pin) => [pin.x, pin.y] as [number, number]);
    views[0]?.focusHoles(pins);
  });
  panel.addEventListener('dragstart', (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>('.part-card');
    const item = store.project.hand.find((h) => h.id === card?.dataset.hand);
    if (!item || !e.dataTransfer) return;
    e.dataTransfer.setData(DND_TYPE, item.id);
    e.dataTransfer.effectAllowed = 'copy';
    setDragItem(item);
  });
  panel.addEventListener('dragend', () => {
    setDragItem(null);
    if (store.ui.placing) store.setUi({ placing: null });
  });
  return panel;
}

function colorCodeText(value: string): string {
  const ohms = parseResistance(value);
  const bands = ohms ? resistorBands(ohms) : null;
  if (!bands) return value ? 'カラーコード: 値を読み取れません（例: 10k, 4.7k, 330）' : 'カラーコード: 値を入れると表示します';
  const name = (c: string) => (c === GOLD ? '金' : c === SILVER ? '銀' : COLOR_NAMES[BAND_COLORS.indexOf(c)]);
  return `カラーコード: ${bands.map(name).join(' ')}`;
}

function partProps(store: Store, part: Part): string {
  const fp = getFootprint(part.footprint);
  const pl = part.placement!;
  const geo = partGeometry(part);
  const pins = pinsAt(part, pl, geo);
  const a = store.analysis;
  const pinRows = pins
    .map((p) => {
      const net = a.nets.get(a.netOfHole.get(holeKey(p.x, p.y)) ?? '');
      return `<tr><td>${esc(p.num)}</td><td><input class="pin-name" data-num="${esc(p.num)}" value="${esc(p.name)}" aria-label="ピン ${esc(p.num)} の名前"></td><td>${holeLabel(p.x, p.y)}</td><td>${esc(net?.name ?? net?.terminals.join('/') ?? '')}</td></tr>`;
    })
    .join('');
  return `<section class="props part-props" data-id="${esc(part.id)}">
    <h3>${esc(part.ref)} <small>${esc(itemName(part))}</small></h3>
    <label>Ref<input name="ref" value="${esc(part.ref)}"></label>
    <label>値<input name="value" value="${esc(part.value)}"${part.footprint === 'resistor-axial' ? ' placeholder="例: 10k, 4.7k, 330, 4k7"' : ''}></label>
    ${part.footprint === 'resistor-axial' ? `<p class="muted">${colorCodeText(part.value)}</p>` : ''}
    ${fp ? `<div class="params">${paramFields(fp, part.params)}</div>` : ''}
    <label>面<select name="side"><option value="top"${pl.side === 'top' ? ' selected' : ''}>部品面</option><option value="bottom"${pl.side === 'bottom' ? ' selected' : ''}>はんだ面</option></select></label>
    <label>回転<select name="rot">${[0, 90, 180, 270].map((r) => `<option value="${r}"${pl.rot === r ? ' selected' : ''}>${r}°</option>`).join('')}</select></label>
    <p class="muted">1 番ピン: ${holeLabel(pins[0].x, pins[0].y)}</p>
    <div class="buttons"><button class="small rot">回転（R）</button><button class="small flip">反対面へ（F）</button><button class="small danger unplace">削除（Delete）</button></div>
    <table class="pins"><thead><tr><th>ピン</th><th>名前</th><th>穴</th><th>ネット</th></tr></thead><tbody>${pinRows}</tbody></table>
  </section>`;
}

function rightPanel(store: Store): HTMLElement {
  const ui = store.ui;
  const a = store.analysis;
  let body = '';
  const selParts = store.project.parts.filter((p) => ui.selParts.includes(p.id) && p.placement);
  const selWires = store.project.wires.filter((w) => ui.selWires.includes(w.id));
  const pitch = store.project.board.pitchMm;
  if (selParts.length === 1 && selWires.length === 0) body += partProps(store, selParts[0]);
  else if (selWires.length === 1 && selParts.length === 0) {
    const w = selWires[0];
    const kindName = { bare: 'すずめっき線', bridge: 'はんだブリッジ', insulated: '被覆線' }[w.kind];
    const conducting = a.wireHoles.get(w.id) ?? [];
    const over = conductingHoles(w, store.project.board.type, store.project.board);
    const skipped = over.filter(([x, y]) => !conducting.some((h) => h[0] === x && h[1] === y) && isHole(store.project.board, x, y));
    body += `<section class="props wire-props" data-id="${esc(w.id)}">
      <h3>${kindName} <small>${w.side === 'top' ? '部品面' : 'はんだ面'}</small></h3>
      <label>色<input type="color" name="color" value="${esc(w.color)}"></label>
      <p>経路: ${w.points.map(([x, y]) => holeLabel(x, y)).join(' → ')}</p>
      <p>長さ: 約 ${(polylineLength(w.points) * pitch).toFixed(1)} mm</p>
      <p class="muted">導通する穴: ${conducting.map(([x, y]) => holeLabel(x, y)).join(', ') || 'なし'}</p>
      ${skipped.length ? `<p class="muted">絶縁して通り過ぎる穴: ${skipped.map(([x, y]) => holeLabel(x, y)).join(', ')}</p>` : ''}
      <p class="muted">端点・折れ点はドラッグで動かせます</p>
      <div class="buttons"><button class="small danger del-wire">削除（Delete）</button></div>
    </section>`;
  } else if (selParts.length + selWires.length > 1) {
    body += `<section class="props"><h3>${selParts.length} 個の部品・${selWires.length} 本の配線を選択中</h3>
      <div class="buttons"><button class="small rot">回転（R）</button><button class="small flip">反対面へ（F）</button><button class="small danger del-sel">削除（Delete）</button></div></section>`;
  } else {
    body += `<section class="props"><h3>操作のヒント</h3><ul class="hints">
      <li>左の手元の部品をクリックして穴をクリック（またはビューへドラッグ）して配置</li>
      <li>部品面ビューに置くと部品面、はんだ面ビューに置くとはんだ面に配置されます</li>
      <li>配線ツールで始点の穴、終点の穴の順にクリックすると 1 本できます（斜めも可、Shift で水平・垂直）</li>
      <li>すずめっき線を浮かせて通す穴は、絶縁ツール（I）でその面をクリックすると導通しなくなります</li>
      <li>ホイールでズーム、スペース＋ドラッグ／右ドラッグでスクロール</li>
    </ul></section>`;
  }

  // ネット
  const netId = ui.netHole ? a.netOfHole.get(holeKey(ui.netHole[0], ui.netHole[1])) : undefined;
  const net = netId ? a.nets.get(netId) : undefined;
  if (net) {
    const pins = net.pins
      .map((p) => {
        const part = store.project.parts.find((pp) => pp.id === p.partId);
        return `${esc(part?.ref ?? '?')}.${esc(p.num)}${p.name ? `(${esc(p.name)})` : ''}`;
      })
      .join(', ');
    body += `<section class="props net-props"><h3>ネット ${net.name ? esc(net.name) : '（名前なし）'}</h3>
      <label>名前<input name="netName" value="${esc(net.name ?? '')}" placeholder="例: VCC, GND"></label>
      <p>ピン: ${pins || 'なし'}</p>${net.terminals.length ? `<p>基板の端子: ${net.terminals.map(esc).join(', ')}</p>` : ''}<p class="muted">穴 ${net.holes.size} 個・配線 ${net.wires.size} 本</p></section>`;
  }
  const named = [...a.nets.values()].filter((n) => n.name);
  body += `<section class="props"><h3>名前付きネット</h3>${
    named.length
      ? `<ul class="net-list">${named.map((n) => `<li data-hole="${esc([...n.holes][0])}">${esc(n.name!)} <small>${n.pins.length} ピン</small></li>`).join('')}</ul>`
      : '<p class="muted">ネット表示ツール（N）で穴をクリックし、名前を付けられます</p>'
  }</section>`;
  const errs = a.issues.filter((i) => i.severity === 'error').length;
  const warns = a.issues.length - errs;
  const shorts = a.issues.filter((i) => i.path?.length);
  body += `<section class="props"><h3>チェック</h3><p><span class="badge error">エラー ${errs}</span> <span class="badge warning">警告 ${warns}</span> <button class="small goto-check">一覧</button></p>${shorts
    .map((i) => `<div class="short-route"><b>${esc(i.message)}</b><p>経路:<br>${esc(pathText(i.path!)).replaceAll(' ／ ', '<br>')}</p></div>`)
    .join('')}${shorts.length ? '<p class="muted">経路は図に赤で示しています（点線は反対の面）。線を浮かせて通している穴があれば、絶縁ツール（I）でその面をクリックしてください。</p>' : ''}</section>`;

  const panel = html(`<aside class="panel right">${body}</aside>`);
  bindRightPanel(store, panel);
  return panel;
}

function bindRightPanel(store: Store, panel: HTMLElement): void {
  panel.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    if (t.classList.contains('rot')) rotateSelection(store, 1);
    else if (t.classList.contains('flip')) flipSelection(store);
    else if (t.classList.contains('del-wire') || t.classList.contains('del-sel') || t.classList.contains('unplace')) deleteSelection(store);
    else if (t.classList.contains('goto-check')) store.setUi({ tab: 'check' });
    const li = t.closest<HTMLLIElement>('.net-list li');
    if (li?.dataset.hole) store.setUi({ netHole: li.dataset.hole.split(',').map(Number) as [number, number], tool: 'net' });
  });
  panel.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    const partSec = t.closest<HTMLElement>('.part-props');
    if (partSec) return onPartPropChange(store, partSec, t);
    const wireSec = t.closest<HTMLElement>('.wire-props');
    if (wireSec && t.name === 'color') {
      store.update((p) => {
        const w = p.wires.find((ww) => ww.id === wireSec.dataset.id);
        if (w) w.color = t.value;
      });
    }
    if (t.name === 'netName') setNetName(store, t.value.trim());
  });
}

function onPartPropChange(store: Store, sec: HTMLElement, t: HTMLInputElement): void {
  const id = sec.dataset.id!;
  const part = store.project.parts.find((p) => p.id === id)!;
  if (t.classList.contains('pin-name')) {
    const num = t.dataset.num!;
    const defName = partGeometry({ ...part, pinNames: undefined }).pins.find((p) => p.num === num)?.name ?? '';
    const v = t.value.trim();
    store.update((p) => {
      const pp = p.parts.find((x) => x.id === id)!;
      const names = { ...(pp.pinNames ?? {}) };
      if (v === defName) delete names[num];
      else names[num] = v;
      pp.pinNames = Object.keys(names).length ? names : undefined;
    });
    return;
  }
  if (t.name === 'ref' || t.name === 'value') {
    const v = t.value.trim();
    if (t.name === 'ref' && !v) return store.emit('panel');
    store.update((p) => {
      p.parts.find((pp) => pp.id === id)![t.name as 'ref' | 'value'] = v;
    });
    return;
  }
  const fp = getFootprint(part.footprint);
  const params = fp ? completeParams(fp, { ...part.params, ...readParams(fp, sec) }, changedKey(t.name)) : part.params;
  const side = (sec.querySelector<HTMLSelectElement>('[name=side]')!.value as Side) ?? part.placement!.side;
  const rot = Number(sec.querySelector<HTMLSelectElement>('[name=rot]')!.value) as Rotation;
  const next: Part = { ...part, params, placement: { ...part.placement!, side, rot } };
  const r = checkPlacement(store.project, next, next.placement!);
  if (!r.ok) {
    store.setMessage(`変更できません: ${r.errors[0]}`, 'error');
    store.emit('panel');
    return;
  }
  store.update((p) => {
    const pp = p.parts.find((x) => x.id === id)!;
    pp.params = params;
    pp.placement = next.placement;
  });
}

function setNetName(store: Store, name: string): void {
  const hole = store.ui.netHole;
  if (!hole) return;
  const a = store.analysis;
  const netId = a.netOfHole.get(holeKey(hole[0], hole[1]));
  const net = netId ? a.nets.get(netId) : undefined;
  if (!net) return;
  store.update((p) => {
    // このネットに属する既存の名前を外してから付け直す
    p.nets = p.nets.filter((n) => !net.holes.has(holeKey(n.anchor[0], n.anchor[1])));
    if (name) p.nets.push({ name, anchor: hole });
  });
}

export function renderDesignTab(store: Store, el: HTMLElement): void {
  if (!shell || !el.contains(shell)) {
    el.innerHTML = '';
    shell = html(`<div class="design-tab"><div class="toolbar-slot"></div><div class="design-body"><div class="left-slot"></div><div class="views"></div><div class="right-slot"></div></div></div>`);
    el.appendChild(shell);
  }
  const tbSlot = shell.querySelector('.toolbar-slot')!;
  const layersOpen = tbSlot.querySelector<HTMLDetailsElement>('details.layers')?.open;
  tbSlot.replaceChildren(toolbar(store));
  if (layersOpen) tbSlot.querySelector<HTMLDetailsElement>('details.layers')!.open = true;
  const leftScroll = shell.querySelector('.left-slot .panel')?.scrollTop ?? 0;
  shell.querySelector('.left-slot')!.replaceChildren(leftPanel(store));
  shell.querySelector('.left-slot .panel')!.scrollTop = leftScroll;
  shell.querySelector('.right-slot')!.replaceChildren(rightPanel(store));
  ensureViews(store, shell.querySelector<HTMLElement>('.views')!);
  requestAnimationFrame(renderDesignViews);
}
