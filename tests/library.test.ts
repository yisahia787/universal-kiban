import { describe, expect, it } from 'vitest';
import { activeParams, completeParams, defaultParams, FOOTPRINTS, generateFootprint, getFootprint, type FootprintDef, type Params } from '../src/library/footprints';
import { paramSummary, shortSummary } from '../src/library/summary';
import { createProject, makeHandItem, sameItem } from '../src/model/project';
import { analyze } from '../src/logic/analysis';

/** 選択肢（色を除く）と、個数・間隔の最小・既定・最大の組み合わせ */
function* combos(def: FootprintDef): Generator<Params> {
  let list: Params[] = [defaultParams(def)];
  for (const s of def.params) {
    const values = s.type === 'select' ? s.options.map((o) => o.value) : s.type === 'int' ? [s.min, s.default, s.max] : null;
    if (values) list = list.flatMap((p) => values.map((v) => ({ ...p, [s.key]: v })));
  }
  yield* list;
}

describe('部品ライブラリ', () => {
  it('ID と名前が重複しない', () => {
    expect(new Set(FOOTPRINTS.map((f) => f.id)).size).toBe(FOOTPRINTS.length);
    expect(new Set(FOOTPRINTS.map((f) => f.name)).size).toBe(FOOTPRINTS.length);
  });

  it.each(FOOTPRINTS.map((f) => [f.id, f] as const))('%s: どの組み合わせでも、ピンが穴に合い、重ならず、外形に収まる', (_, def) => {
    for (const raw of combos(def)) {
      const p = completeParams(def, raw);
      expect(completeParams(def, p), '直した値は、もう一度直しても変わらない').toEqual(p);
      const g = generateFootprint(def.id, p);
      const label = JSON.stringify(p);
      expect(new Set(g.pins.map((q) => `${q.x},${q.y}`)).size, label).toBe(g.pins.length);
      expect(new Set(g.pins.map((q) => q.num)).size, label).toBe(g.pins.length);
      for (const q of g.pins) {
        expect(Number.isInteger(q.x) && Number.isInteger(q.y), label).toBe(true);
        expect(q.x > g.bounds.x0 && q.x < g.bounds.x1 && q.y > g.bounds.y0 && q.y < g.bounds.y1, label).toBe(true);
      }
      expect(Object.values(g.bounds).every(Number.isFinite), label).toBe(true);
      expect(paramSummary({ footprint: def.id, params: p })).not.toContain('undefined');
      expect(shortSummary({ footprint: def.id, params: p })).not.toContain('undefined');
    }
  });

  it('大きい抵抗はリード間隔が自動で広がり、立てると狭くできる', () => {
    const def = getFootprint('resistor-axial')!;
    expect(completeParams(def, { watt: '2', span: 4 }).span).toBe(7);
    expect(completeParams(def, { watt: '1/8', span: 2 }).span).toBe(2);
    expect(completeParams(def, { watt: '1/4', mount: 'standing', span: 4 }, 'mount').span).toBe(1);
    expect(completeParams(def, { watt: '1/4', mount: 'standing', span: 3 }, 'span').span).toBe(3);
  });

  it('電解コンデンサの直径を変えると足の間隔が合い、高さは寝かせるときだけ選べる', () => {
    const def = getFootprint('electrolytic-cap')!;
    expect(completeParams(def, { diameter: 16, span: 1 }, 'diameter').span).toBe(3);
    expect(completeParams(def, { diameter: 16, span: 4 }, 'span').span).toBe(4);
    const keys = (mount: string) => activeParams(def, { mount }).map((s) => s.key);
    expect(keys('standing')).not.toContain('length');
    expect(keys('flat')).toContain('length');
  });

  it('TO-92 は平らな面が手前（下）で、左から 1・2・3 番ピン', () => {
    const g = generateFootprint('to92', {});
    expect(g.pins.map((p) => p.x)).toEqual([0, 1, 2]);
    if (g.shape.type !== 'to92') throw new Error('shape');
    // 平らな面のほうがピンに近い
    expect(g.shape.rect.y1).toBeLessThan(-g.shape.rect.y0);
  });

  it('マイコンボードのピン番号と名前', () => {
    const name = (id: string, num: string) => generateFootprint(id, {}).pins.find((p) => p.num === num);
    expect(name('rpi-pico', '1')).toMatchObject({ name: 'GP0', x: 0, y: 0 });
    expect(name('rpi-pico', '20')?.name).toBe('GP15');
    expect(name('rpi-pico', '21')).toMatchObject({ name: 'GP16', x: 7, y: 19 });
    expect(name('rpi-pico', '36')?.name).toBe('3V3');
    expect(name('rpi-pico', '40')).toMatchObject({ name: 'VBUS', y: 0 });
    expect(name('arduino-nano', '16')).toMatchObject({ name: 'D13', x: 6, y: 14 });
    expect(name('arduino-nano', '30')?.name).toBe('VIN');
    expect(name('arduino-nano', '27')?.name).toBe('5V');
    expect(name('d1-mini', '9')?.name).toBe('5V');
    expect(name('d1-mini', '16')?.name).toBe('TX');
    expect(name('esp32-c3-devkitm', '17')?.name).toBe('IO19');
    expect(name('esp32-c3-devkitm', '29')?.name).toBe('TX');
    expect(name('esp32-s3-devkitc', 'J3-14')?.name).toBe('IO0');
    for (const f of FOOTPRINTS.filter((x) => x.category === 'マイコンボード')) {
      const xs = generateFootprint(f.id, {}).pins.map((p) => p.x);
      expect(xs.filter((x) => x === 0)).toHaveLength(xs.length / 2);
    }
  });

  it('自由に作る部品は、入れた寸法のとおりになる', () => {
    const g = generateFootprint('generic-2row', { title: 'TB6612', count: 8, rowSpan: 6, width: 20.5, depth: 20.5 });
    expect(g.pins).toHaveLength(16);
    expect((g.bounds.x1 - g.bounds.x0) * 2.54).toBeCloseTo(20.5);
  });
});

describe('手元の部品', () => {
  it('サイズや色が違えば別のもの、同じなら同じものとみなす', () => {
    const red = makeHandItem('led', { color: 'red' });
    expect(sameItem(red, makeHandItem('led'))).toBe(true);
    expect(sameItem(red, makeHandItem('led', { color: 'blue' }))).toBe(false);
    expect(sameItem(red, makeHandItem('led', {}, 'OSR5JA'))).toBe(false);
  });
});

it('以前の形式の部品（サイズの指定なし）も、そのまま読めてピンの位置が変わらない', () => {
  const p = createProject();
  const old: [string, Params, [number, number][]][] = [
    ['resistor-axial', { span: 4 }, [[0, 0], [4, 0]]],
    ['ceramic-cap', { span: 2 }, [[0, 0], [2, 0]]],
    ['electrolytic-cap', { span: 1, diameter: 6.3 }, [[0, 0], [1, 0]]],
    ['trimmer', { layout: 'triangle' }, [[0, 0], [1, -2], [2, 0]]],
    ['tact-switch', {}, [[0, 0], [3, 0], [0, 2], [3, 2]]],
    ['terminal-block', { count: 2, step: 2 }, [[0, 0], [2, 0]]],
    ['pin-header', { rows: 2, count: 2, pinNames: '' }, [[0, 0], [0, 1], [1, 0], [1, 1]]],
    ['dip', { pins: 4, rowSpan: 3, pinNames: '' }, [[0, 0], [0, 1], [3, 1], [3, 0]]],
  ];
  for (const [id, params, pins] of old) expect(generateFootprint(id, params).pins.map((q) => [q.x, q.y])).toEqual(pins);
  p.parts = old.map(([footprint, params], i) => ({ id: `p${i}`, ref: `X${i}`, footprint, params, value: '', note: '', placement: { side: 'top', x: 8, y: 8, rot: 0 } }));
  expect(() => analyze(p)).not.toThrow();
});
