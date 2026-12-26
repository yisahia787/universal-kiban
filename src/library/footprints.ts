import type { ParamValue } from '../model/types';
import { CONNECTORS } from './connector';
import { ELECTROMECH } from './electromech';
import { MODULES } from './module';
import { PASSIVE } from './passive';
import { SEMICONDUCTOR } from './semiconductor';
import type { FootprintDef, FpGeometry, Params, ParamSpec } from './types';

export type { BodyShape, FootprintDef, FpGeometry, FpPin, Params, ParamSpec, Rect } from './types';

export const FOOTPRINTS: FootprintDef[] = [
  ...PASSIVE.filter((f) => !f.id.startsWith('generic-')),
  ...SEMICONDUCTOR,
  ...CONNECTORS,
  ...ELECTROMECH,
  ...MODULES,
  ...PASSIVE.filter((f) => f.id.startsWith('generic-')),
];

const byId = new Map(FOOTPRINTS.map((f) => [f.id, f]));

export const CATEGORIES = [...new Set(FOOTPRINTS.map((f) => f.category))];

/** 端のドラッグで変えられるピン数の範囲（params.count の最小・最大） */
export function resizeRange(def: FootprintDef): [number, number] {
  const spec = def.params.find((p) => p.key === 'count');
  return spec && spec.type === 'int' ? [spec.min, spec.max] : [1, 40];
}

export function getFootprint(id: string): FootprintDef | undefined {
  return byId.get(id);
}

export function defaultParams(def: FootprintDef): Params {
  const out: Params = {};
  for (const p of def.params) out[p.key] = p.default;
  return out;
}

/** 足りない項目を既定値で補い、組み合わせとして成り立つ値に直す */
export function completeParams(def: FootprintDef, params: Params, changed?: string): Params {
  const p = { ...defaultParams(def), ...params };
  return def.normalize ? def.normalize(p, changed) : p;
}

/** 選べる項目だけ（ほかの項目の値によって意味を持たないものを除く） */
export const activeParams = (def: FootprintDef, params: Params): ParamSpec[] => def.params.filter((s) => !s.showIf || s.showIf({ ...defaultParams(def), ...params }));

const UNKNOWN: FpGeometry = {
  pins: [{ num: '1', name: '', x: 0, y: 0 }],
  bounds: { x0: -0.4, y0: -0.4, x1: 0.4, y1: 0.4 },
  shape: { type: 'rect', rect: { x0: -0.4, y0: -0.4, x1: 0.4, y1: 0.4 } },
};

export function generateFootprint(id: string, params: Record<string, ParamValue>): FpGeometry {
  const def = byId.get(id);
  if (!def) return UNKNOWN;
  return def.generate({ ...defaultParams(def), ...params });
}
