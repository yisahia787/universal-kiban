import { renderFootprintIcon } from '../canvas/render';
import { completeParams, generateFootprint, getFootprint } from '../library/footprints';
import { parseResistance } from '../logic/colorCode';
import { makeHandItem } from '../model/project';
import type { Store } from '../model/store';
import type { HandItem } from '../model/types';
import { addToHand, updateHand } from './actions';
import { esc, html } from './dom';
import { changedKey, paramFields, readParams, syncFields } from './partForm';

/** 部品のサイズ・色・値などを選ぶウィンドウ。existing を渡すと、手元にある部品の変更になる */
export function openPartDialog(store: Store, footprint: string, existing?: HandItem): void {
  const def = getFootprint(footprint);
  if (!def) return;
  const item: HandItem = existing ? structuredClone(existing) : makeHandItem(footprint);
  const dialog = html<HTMLDialogElement>(`<dialog class="part-dialog" aria-label="${esc(def.name)}"><form method="dialog">
    <header><h2>${esc(def.name)}</h2><button type="button" class="close" aria-label="閉じる">✕</button></header>
    <div class="dialog-body">
      <div class="dialog-preview"><div class="icon"></div><p class="muted size"></p></div>
      <div class="dialog-fields">
        <div class="params"></div>
        <label>値・型番（なくてもかまいません）<input type="text" name="value" value="${esc(item.value)}" list="part-values" autocomplete="off"></label>
        <datalist id="part-values">${(def.values ?? []).map((v) => `<option value="${esc(v)}"></option>`).join('')}</datalist>
        ${def.note ? `<p class="note">${esc(def.note)}</p>` : ''}
      </div>
    </div>
    <footer><button type="button" class="cancel">キャンセル</button><button class="primary">${existing ? '変更する' : '手元に置く'}</button></footer>
  </form></dialog>`);
  const q = <T extends HTMLElement>(s: string) => dialog.querySelector<T>(s)!;
  const fields = q<HTMLDivElement>('.params');

  const preview = () => {
    const { bounds: b, pins } = generateFootprint(footprint, item.params);
    q('.icon').innerHTML = renderFootprintIcon(footprint, item.params, item.value);
    const len = (n: number) => (n * 2.54).toFixed(1);
    const unread = footprint === 'resistor-axial' && item.value && !parseResistance(item.value) ? '（値を読み取れないため、カラーコードは出ません）' : '';
    q('.size').textContent = `${pins.length} ピン・占める範囲 約 ${len(b.x1 - b.x0)} × ${len(b.y1 - b.y0)}mm${unread}`;
  };
  const draw = () => {
    fields.innerHTML = paramFields(def, item.params);
  };
  const read = (changed?: string) => {
    item.params = completeParams(def, { ...item.params, ...readParams(def, fields) }, changed);
    item.value = q<HTMLInputElement>('[name=value]').value.trim();
  };
  draw();
  preview();

  dialog.addEventListener('input', () => {
    // 入力の途中では、書きかけの値を直さずにプレビューだけ更新する
    item.value = q<HTMLInputElement>('[name=value]').value.trim();
    renderDraft();
  });
  const renderDraft = () => {
    const kept = item.params;
    item.params = { ...kept, ...readParams(def, fields) };
    preview();
    item.params = kept;
  };
  dialog.addEventListener('change', (e) => {
    const t = e.target as HTMLInputElement;
    read(changedKey(t.name));
    // 選べる項目が変わったときだけ描き直す。それ以外は値だけを直す（描き直すと、次の欄への移動が途切れるため）
    if (!syncFields(def, fields, item.params)) {
      draw();
      fields.querySelector<HTMLElement>(`[name="${t.name}"]`)?.focus();
    }
    preview();
  });
  dialog.querySelector('form')!.addEventListener('submit', (e) => {
    e.preventDefault();
    read();
    if (existing) updateHand(store, item);
    else addToHand(store, item);
    dialog.close();
  });
  for (const s of ['.close', '.cancel']) q(s).addEventListener('click', () => dialog.close());
  // ウィンドウの外を押したら閉じる
  dialog.addEventListener('pointerdown', (e) => {
    if (e.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.appendChild(dialog);
  dialog.showModal();
  dialog.querySelector<HTMLElement>('.dialog-fields select, .dialog-fields input')?.focus();
}
