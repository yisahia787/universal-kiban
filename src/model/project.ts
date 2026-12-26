import { completeParams, getFootprint } from '../library/footprints';
import { boardFromPreset, getPreset, PRESETS } from '../library/presets';
import type { Board, HandItem, Insulation, Part, Project, Wire } from './types';

export function newId(prefix: string): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function defaultBoard(): Board {
  return boardFromPreset(PRESETS[0]);
}

export function createProject(name = '新しいプロジェクト'): Project {
  const now = new Date().toISOString();
  return {
    format: 'universal-kiban',
    version: 1,
    meta: { name, createdAt: now, updatedAt: now, note: '' },
    board: defaultBoard(),
    hand: [],
    parts: [],
    wires: [],
    insulation: [],
    nets: [],
  };
}

/** 接頭辞ごとに未使用の最小番号で Ref を作る */
export function nextRef(parts: Part[], prefix: string): string {
  const used = new Set(parts.map((p) => p.ref));
  for (let i = 1; ; i++) {
    const r = `${prefix}${i}`;
    if (!used.has(r)) return r;
  }
}

export function makePart(parts: Part[], footprintId: string, params?: Part['params'], value = ''): Part {
  const def = getFootprint(footprintId);
  if (!def) throw new Error(`unknown footprint ${footprintId}`);
  return {
    id: newId('p'),
    ref: nextRef(parts, def.refPrefix),
    footprint: footprintId,
    params: completeParams(def, params ?? {}),
    value,
    note: '',
    placement: null,
  };
}

export const DEFAULT_WIRE_COLORS: Record<Wire['kind'], string> = {
  bare: '#5f6873',
  bridge: '#8d939b',
  insulated: '#d33b3b',
};

/** 種類・サイズ・色・値がすべて同じか */
export const sameItem = (a: Omit<HandItem, 'id'>, b: Omit<HandItem, 'id'>): boolean =>
  a.footprint === b.footprint && a.value === b.value && [...new Set([...Object.keys(a.params), ...Object.keys(b.params)])].every((k) => String(a.params[k] ?? '') === String(b.params[k] ?? ''));

export function makeHandItem(footprint: string, params: Part['params'] = {}, value = ''): HandItem {
  const def = getFootprint(footprint);
  if (!def) throw new Error(`unknown footprint ${footprint}`);
  return { id: newId('h'), footprint, params: completeParams(def, params), value };
}

/** 手元を読み込む。種類の ID だけを並べた旧形式は、既定のサイズの部品にする */
function parseHand(raw: unknown, parts: Part[]): { hand: HandItem[]; migrated: boolean } {
  const list: unknown[] = Array.isArray(raw) ? raw : parts.map((p) => p.footprint);
  const hand: HandItem[] = [];
  let migrated = false;
  for (const h of list) {
    if (typeof h === 'string') {
      migrated = true;
      if (getFootprint(h) && !hand.some((x) => x.footprint === h)) hand.push(makeHandItem(h));
    } else if (h && typeof h === 'object') {
      const o = h as Partial<HandItem>;
      if (o.footprint && getFootprint(o.footprint)) hand.push({ ...makeHandItem(o.footprint, o.params, String(o.value ?? '')), id: o.id || newId('h') });
    }
  }
  return { hand, migrated };
}

/** 読み込んだ JSON を検証・補完してプロジェクトにする */
export function parseProject(text: string): Project {
  const raw = JSON.parse(text);
  if (!raw || raw.format !== 'universal-kiban') throw new Error('universal-kiban のプロジェクトファイルではありません');
  if (raw.version !== 1) throw new Error(`未対応のファイル形式バージョンです: ${raw.version}`);
  const base = createProject();
  const board: Board = raw.board ? { ...base.board, widthMm: undefined, heightMm: undefined, ...raw.board } : base.board;
  if (board.preset && !getPreset(board.preset)) delete board.preset;
  const allParts: Part[] = Array.isArray(raw.parts) ? raw.parts : [];
  // 手元: 保存されていなければ、部品に使われている種類から作る（旧形式の互換）
  const { hand, migrated } = parseHand(raw.hand, allParts);
  return {
    ...base,
    meta: { ...base.meta, ...(raw.meta ?? {}) },
    board,
    hand,
    // 旧形式の未配置部品は手元に移したので捨てる
    parts: allParts.filter((p) => p.placement).map((p) => (migrated ? { ...p, handId: hand.find((h) => h.footprint === p.footprint)?.id } : p)),
    wires: Array.isArray(raw.wires) ? raw.wires : [],
    insulation: Array.isArray(raw.insulation)
      ? raw.insulation.filter((i: Partial<Insulation> | null) => (i?.side === 'top' || i?.side === 'bottom') && Number.isInteger(i.x) && Number.isInteger(i.y))
      : [],
    nets: Array.isArray(raw.nets) ? raw.nets : [],
  };
}
