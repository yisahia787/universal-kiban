import type { HandItem, Part } from '../model/types';
import { activeParams, getFootprint } from './footprints';
import type { ParamSpec, Params } from './types';

export function paramText(spec: ParamSpec, v: Params[string]): string {
  const name = spec.label.replace(/（.*）/, '');
  switch (spec.type) {
    case 'select':
      return spec.options.find((o) => String(o.value) === String(v))?.label ?? String(v);
    case 'color':
      return spec.options.find((o) => o.value === v)?.label ?? String(v);
    case 'int':
      return `${name} ${v}`;
    case 'mm':
      return `${name} ${v}mm`;
    default:
      return String(v ?? '');
  }
}

/** 仕様の一覧。寸法の補足（かっこ書き）まで含める */
export function paramSummary(part: Pick<Part, 'footprint' | 'params'>): string {
  const def = getFootprint(part.footprint);
  if (!def) return '';
  return activeParams(def, part.params)
    .filter((s) => s.type !== 'text' || part.params[s.key])
    .map((s) => paramText(s, part.params[s.key] ?? s.default))
    .join(' / ');
}

/** 手元のカードに出す短い説明。既定のままの項目は、サイズと色だけ残して省く */
export function shortSummary(item: Pick<HandItem, 'footprint' | 'params'>): string {
  const def = getFootprint(item.footprint);
  if (!def) return '';
  return activeParams(def, item.params)
    .filter((s, i) => {
      if (s.key === 'title' || s.key === 'pinNames') return false;
      return i === 0 || s.type === 'color' || String(item.params[s.key] ?? s.default) !== String(s.default);
    })
    .map((s) => paramText(s, item.params[s.key] ?? s.default).replace(/（.*?）/g, ''))
    .join('・');
}

export const itemName = (item: Pick<HandItem, 'footprint' | 'params'>): string => String(item.params.title || '') || (getFootprint(item.footprint)?.name ?? item.footprint);

export const itemLabel = (item: HandItem): string => `${itemName(item)}${item.value ? ` ${item.value}` : ''}`;
