import { activeParams, type FootprintDef, type Params, type ParamSpec } from '../library/footprints';
import type { ParamValue } from '../model/types';
import { esc } from './dom';

let listId = 0;

function paramField(spec: ParamSpec, value: ParamValue): string {
  const name = `param-${spec.key}`;
  switch (spec.type) {
    case 'select':
      return `<label>${esc(spec.label)}<select name="${name}">${spec.options
        .map((o) => `<option value="${esc(String(o.value))}"${String(o.value) === String(value) ? ' selected' : ''}>${esc(o.label)}</option>`)
        .join('')}</select></label>`;
    case 'color':
      return `<fieldset class="color-field"><legend>${esc(spec.label)}</legend>${spec.options
        .map(
          (o) =>
            `<label title="${esc(o.label)}"><input type="radio" name="${name}" value="${esc(o.value)}"${o.value === value ? ' checked' : ''}><span class="dot" style="background:${o.hex}"></span><span class="sr-only">${esc(o.label)}</span></label>`,
        )
        .join('')}</fieldset>`;
    case 'int':
    case 'mm':
      return `<label>${esc(spec.label)}<input type="number" name="${name}" min="${spec.min}" max="${spec.max}" step="${spec.type === 'mm' ? 0.1 : (spec.step ?? 1)}" value="${esc(String(value))}"></label>`;
    default: {
      const id = `suggest-${++listId}`;
      const list = spec.suggestions ? `<datalist id="${id}">${spec.suggestions.map((s) => `<option value="${esc(s.value)}">${esc(s.label)}</option>`).join('')}</datalist>` : '';
      return `<label>${esc(spec.label)}<input type="text" name="${name}" value="${esc(String(value))}"${list ? ` list="${id}"` : ''}></label>${list}`;
    }
  }
}

export function paramFields(def: FootprintDef, params: Params): string {
  return activeParams(def, params)
    .map((s) => paramField(s, params[s.key] ?? s.default))
    .join('');
}

/** フォーム内の param-* 入力からパラメータを読み取る（表示していない項目は含めない） */
export function readParams(def: FootprintDef, root: HTMLElement): Params {
  const out: Params = {};
  for (const spec of def.params) {
    const name = `param-${spec.key}`;
    if (spec.type === 'color') {
      const checked = root.querySelector<HTMLInputElement>(`[name="${name}"]:checked`);
      if (checked) out[spec.key] = checked.value;
      continue;
    }
    const el = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="${name}"]`);
    if (!el) continue;
    if (spec.type === 'int' || spec.type === 'mm') {
      let v = el.value === '' ? NaN : Number(el.value);
      if (!Number.isFinite(v)) v = spec.default;
      v = spec.type === 'int' ? Math.round(v) : Math.round(v * 100) / 100;
      out[spec.key] = Math.min(spec.max, Math.max(spec.min, v));
    } else if (spec.type === 'select') {
      const opt = spec.options.find((o) => String(o.value) === el.value);
      out[spec.key] = opt ? opt.value : spec.default;
    } else out[spec.key] = el.value.trim();
  }
  return out;
}

/** 表示中の欄の値を params に合わせる。選べる項目そのものが変わっていれば false */
export function syncFields(def: FootprintDef, root: HTMLElement, params: Params): boolean {
  const active = activeParams(def, params);
  const shown = new Set([...root.querySelectorAll<HTMLInputElement>('[name^="param-"]')].map((e) => e.name.slice(6)));
  if (active.length !== shown.size || active.some((s) => !shown.has(s.key))) return false;
  for (const s of active) {
    if (s.type === 'color') continue; // 自動で変わることはない
    const el = root.querySelector<HTMLInputElement | HTMLSelectElement>(`[name="param-${s.key}"]`)!;
    const v = String(params[s.key] ?? s.default);
    if (el.value !== v) el.value = v;
  }
  return true;
}

/** 入力欄の name から、変えた項目の key を取り出す */
export const changedKey = (name: string): string | undefined => (name.startsWith('param-') ? name.slice(6) : undefined);
