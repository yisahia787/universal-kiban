import type { Store, UiState } from '../model/store';
import type { Hole } from '../model/types';

/** タッチ操作が主の端末か、画面が狭い端末なら、表示専用モードで起動する */
export function prefersViewOnly(): boolean {
  return window.matchMedia('(hover: none) and (pointer: coarse)').matches || window.innerWidth < 700;
}

/** 編集に戻ったときに元へ戻す表示設定 */
let editUi: Pick<UiState, 'layout' | 'overlaySide' | 'layers'> | null = null;

export function setViewOnly(store: Store, on: boolean): void {
  const ui = store.ui;
  if (ui.viewOnly === on) return;
  const reset = { viewOnly: on, tool: 'select' as const, draft: null, placing: null, hover: null, netHole: null, selParts: [], selWires: [], camera: null, message: null };
  if (on) {
    editUi = { layout: ui.layout, overlaySide: ui.overlaySide, layers: ui.layers };
    // 編集中に隠していたものが、表示専用モードで見えないままにならないようにする
    const layers = { topParts: true, topWires: true, bottomParts: true, bottomWires: true, opposite: true, labels: true, coords: true };
    store.setUi({ ...reset, layers, layout: window.innerWidth < 700 ? 'overlay' : 'lr', tab: ui.tab === 'board' ? 'design' : ui.tab });
  } else {
    store.setUi({ ...reset, ...(editUi ?? { layout: 'lr' as const }) });
    editUi = null;
  }
}

/** 部品・配線を選んで図を開く。表示専用モードで片面だけ見ているときは、その部品がある面に切り替える */
export function showOnDiagram(store: Store, target: { parts?: string[]; wires?: string[]; holes: Hole[]; net?: Hole }, views: () => { focusHoles(h: Hole[]): void }[]): void {
  const parts = target.parts ?? [];
  const wires = target.wires ?? [];
  const p = store.project;
  const side = p.parts.find((x) => parts.includes(x.id))?.placement?.side ?? p.wires.find((x) => wires.includes(x.id))?.side;
  store.setUi({
    tab: 'design',
    tool: target.net ? 'net' : 'select',
    selParts: parts,
    selWires: wires,
    ...(store.ui.viewOnly ? { netHole: null, overlaySide: side ?? store.ui.overlaySide } : {}),
    ...(target.net ? { netHole: target.net } : {}),
  });
  // 画面を作り直すのは次の描画なので、その後で移動する
  requestAnimationFrame(() => requestAnimationFrame(() => views()[0]?.focusHoles(target.holes)));
}
