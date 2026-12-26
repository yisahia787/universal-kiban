import { describe, expect, it } from 'vitest';
import { analyze } from '../src/logic/analysis';
import { createProject, makePart } from '../src/model/project';
import type { Placement, Project, Wire } from '../src/model/types';

let n = 0;
const w = (points: Wire['points'], kind: Wire['kind'] = 'bare', side: Wire['side'] = 'bottom'): Wire => ({ id: `w${++n}`, kind, side, color: '', points });
const project = (wires: Wire[], type: 'single' | 'double' = 'single'): Project => {
  const p = createProject();
  p.board.type = type;
  p.wires = wires;
  return p;
};
const withPart = (fp: string, pl: Placement, wire: Wire, params = {}): Project => {
  const p = project([wire]);
  p.parts.push({ ...makePart([], fp, params), placement: pl });
  return p;
};
const shorts = (p: Project) => analyze(p).issues.filter((i) => i.severity === 'error' && i.message.includes('短絡'));
const under = (p: Project) => analyze(p).issues.filter((i) => i.message.includes('の下を通って')).length;

describe('C2 短絡', () => {
  it('穴の間で交差する裸線を検出し、位置と両方の配線を示す', () => {
    const p = project([w([[0, 0], [1, 1]]), w([[1, 0], [0, 1]])]);
    expect(shorts(p)).toHaveLength(1);
    expect(shorts(p)[0].wireIds).toEqual(p.wires.map((x) => x.id));
    expect(analyze(p).shorts).toEqual([{ side: 'bottom', x: 0.5, y: 0.5 }]);
  });
  it('穴の上での交差や重なりは導通なので短絡にしない', () => {
    expect(shorts(project([w([[0, 2], [4, 2]]), w([[2, 0], [2, 4]])]))).toHaveLength(0);
    expect(shorts(project([w([[0, 0], [5, 0]]), w([[2, 0], [8, 0]])]))).toHaveLength(0);
  });
  it('別の場所でつながっている配線どうしは短絡にしない', () => {
    expect(shorts(project([w([[0, 0], [1, 1]]), w([[1, 0], [0, 1]]), w([[0, 0], [1, 0]])]))).toHaveLength(0);
  });
  it('反対面・被覆線・離れた配線は対象外', () => {
    expect(shorts(project([w([[0, 0], [1, 1]]), w([[1, 0], [0, 1]], 'bare', 'top')]))).toHaveLength(0);
    expect(shorts(project([w([[0, 0], [1, 1]]), w([[1, 0], [0, 1]], 'insulated')]))).toHaveLength(0);
    expect(shorts(project([w([[0, 0], [5, 0]]), w([[0, 1], [5, 1]])]))).toHaveLength(0);
  });
  it('片面基板の部品面では、通過する穴の上での交差や重なりも短絡', () => {
    const cross = (): Wire[] => [w([[0, 2], [4, 2]], 'bare', 'top'), w([[2, 0], [2, 4]], 'bare', 'top')];
    expect(shorts(project(cross()))).toHaveLength(1);
    expect(shorts(project(cross(), 'double'))).toHaveLength(0);
    expect(shorts(project([w([[0, 0], [5, 0]], 'bare', 'top'), w([[2, 0], [8, 0]], 'bare', 'top')]))).toHaveLength(1);
  });
  it('はんだブリッジを横切る裸線を検出する', () => {
    expect(shorts(project([w([[1, 1], [2, 1]], 'bridge'), w([[1, 0], [2, 2]])]))).toHaveLength(1);
  });
});

describe('C10 部品の下を通る裸線', () => {
  const pl: Placement = { side: 'bottom', x: 10, y: 5, rot: 0 }; // はんだ面なので部品面から見て左へ伸びる
  it('本体を横切ると警告、反対面・被覆線・本体の外なら警告しない', () => {
    expect(under(withPart('resistor-axial', pl, w([[8, 2], [8, 8]])))).toBe(1);
    expect(under(withPart('resistor-axial', pl, w([[8, 2], [8, 8]], 'bare', 'top')))).toBe(0);
    expect(under(withPart('resistor-axial', pl, w([[8, 2], [8, 8]], 'insulated')))).toBe(0);
    expect(under(withPart('resistor-axial', pl, w([[12, 2], [12, 8]])))).toBe(0);
  });
  it('ピンから外へ出る線は警告しない。ピンの列に沿う線は警告する', () => {
    expect(under(withPart('resistor-axial', pl, w([[10, 5], [14, 5]])))).toBe(0);
    expect(under(withPart('pin-header', pl, w([[9, 5], [9, 9]])))).toBe(0);
    expect(under(withPart('led', pl, w([[10, 5], [10, 9]])))).toBe(0);
    expect(under(withPart('pin-header', pl, w([[10, 5], [7, 5]])))).toBe(1);
    expect(under(withPart('electrolytic-cap', pl, w([[10, 5], [10, 9]]), { diameter: 12.5 }))).toBe(0);
    // DIP のピンは本体の外にあるので、本体の下を横切って向かいのピンへ行く線は警告する
    expect(under(withPart('dip', { ...pl, side: 'top' }, w([[10, 5], [13, 5]], 'bare', 'top')))).toBe(1);
  });
  it('丸い部品は円で判定し、ESP32 用ソケットは 2 列の間を通ってよい', () => {
    expect(under(withPart('led', pl, w([[8, 3], [11, 6]])))).toBe(1);
    // 外接する四角の角だけを通る線
    expect(under(withPart('electrolytic-cap', pl, w([[8, 4], [9, 3]]), { diameter: 8 }))).toBe(0);
    expect(under(withPart('esp32-devkitc', { side: 'top', x: 3, y: 0, rot: 0 }, w([[6, 2], [6, 8]], 'bare', 'top')))).toBe(0);
  });
});

describe('C8 配線の使用禁止穴', () => {
  const run = (wire: Wire) => {
    const p = project([wire]);
    p.board.disabledHoles = [[3, 3]];
    return analyze(p).issues.filter((i) => i.severity === 'error' && i.message.includes('使用禁止穴')).length;
  };
  it('導通する穴が使用禁止ならエラー、被覆線が上を通るだけならよい', () => {
    expect(run(w([[1, 3], [5, 3]]))).toBe(1);
    expect(run(w([[3, 3], [5, 3]], 'insulated'))).toBe(1);
    expect(run(w([[1, 3], [5, 3]], 'insulated'))).toBe(0);
  });
});
