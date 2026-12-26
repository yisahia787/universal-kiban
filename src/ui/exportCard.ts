import { boardSvg, type SideChoice } from '../io/boardSvg';
import { exportPng, exportSvg, printBoard, printPlan, type PrintOptions } from '../io/export';
import { normalizeScale, type Paper } from '../io/printLayout';
import type { Store } from '../model/store';
import { html } from './dom';

const PREF_KEY = 'universal-kiban:print';

interface Prefs extends PrintOptions {
  side: SideChoice;
}

function loadPrefs(): Prefs {
  const def: Prefs = { side: 'both', opposite: true, labels: true, coords: true, paper: 'A4', scalePercent: 100 };
  try {
    // 用紙と倍率補正はプリンタごとに決まるので、次回も使えるように覚えておく
    const raw = JSON.parse(localStorage.getItem(PREF_KEY) ?? '{}');
    return { ...def, paper: raw.paper === 'A3' ? 'A3' : 'A4', scalePercent: normalizeScale(raw.scalePercent ?? 100) };
  } catch {
    return def;
  }
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREF_KEY, JSON.stringify({ paper: p.paper, scalePercent: p.scalePercent }));
  } catch {
    // 保存できなくても印刷には影響しない
  }
}

let prefs: Prefs | null = null;

/** ④ 確認・出力の「画像・印刷」欄 */
export function createExportCard(store: Store): HTMLElement {
  const p = (prefs ??= loadPrefs());
  const sel = (a: string, b: string) => (a === b ? ' selected' : '');
  const chk = (v: boolean) => (v ? ' checked' : '');
  const card = html(`<section class="card export-card">
    <h2>画像・印刷</h2>
    <div class="export-preview"></div>
    <label>出力する面<select name="side">
      <option value="both"${sel(p.side, 'both')}>両面を並べる</option>
      <option value="top"${sel(p.side, 'top')}>部品面だけ</option>
      <option value="bottom"${sel(p.side, 'bottom')}>はんだ面だけ（左右反転）</option>
    </select></label>
    <div class="export-checks">
      <label class="inline"><input type="checkbox" name="opposite"${chk(p.opposite)}> 反対面を薄く表示</label>
      <label class="inline"><input type="checkbox" name="labels"${chk(p.labels)}> 部品ラベル</label>
      <label class="inline"><input type="checkbox" name="coords"${chk(p.coords)}> 座標</label>
    </div>
    <h3>画像</h3>
    <div class="export-row"><button class="png">PNG で保存</button><button class="svg">SVG で保存</button></div>
    <h3>原寸で印刷</h3>
    <div class="export-row">
      <label>用紙<select name="paper"><option${sel(p.paper, 'A4')}>A4</option><option${sel(p.paper, 'A3')}>A3</option></select></label>
      <label>倍率補正（%）<input type="number" name="scale" min="80" max="120" step="0.1" value="${p.scalePercent}"></label>
    </div>
    <p class="note plan"></p>
    <button class="primary print">印刷</button>
    <p class="muted">印刷画面の倍率は「100%」または「実際のサイズ」にしてください。目盛りが 50mm にならないときは、倍率補正を「今の値 × 50 ÷ 測った長さ」に変えます。</p>
  </section>`);
  const q = <T extends HTMLElement>(s: string) => card.querySelector<T>(s)!;

  const refresh = () => {
    q('.export-preview').innerHTML = boardSvg(store.project, store.analysis, p.side, p).svg;
    const plan = printPlan(store.project, store.analysis, p.side, p);
    const note = q('.plan');
    note.classList.toggle('warn', !plan.fits);
    note.textContent = plan.fits
      ? `${p.paper} ${plan.orientation === 'portrait' ? '縦' : '横'}・${plan.pages} ページ`
      : `原寸では ${p.paper} に収まらず、端が切れます。${p.paper === 'A4' ? 'A3 を選ぶか、' : ''}PNG か SVG で保存してください。`;
  };
  refresh();

  card.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.name === 'side') p.side = t.value as SideChoice;
    else if (t.name === 'paper') p.paper = t.value as Paper;
    else if (t.name === 'scale') {
      p.scalePercent = normalizeScale(t.value);
      t.value = String(p.scalePercent);
    } else if (t.name === 'opposite' || t.name === 'labels' || t.name === 'coords') p[t.name] = t.checked;
    savePrefs(p);
    refresh();
  });
  q('.svg').addEventListener('click', () => {
    store.setMessage(`${exportSvg(store.project, store.analysis, p.side, p)} を保存しました`);
  });
  q('.png').addEventListener('click', async () => {
    try {
      store.setMessage(`${await exportPng(store.project, store.analysis, p.side, p)} を保存しました`);
    } catch (err) {
      store.setMessage((err as Error).message, 'error');
    }
  });
  q('.print').addEventListener('click', () => printBoard(store.project, store.analysis, p.side, p));
  return card;
}
