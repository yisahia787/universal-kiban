import { describe, expect, it } from 'vitest';
import { boardSvg } from '../src/io/boardSvg';
import { boardFromPreset, getPreset, holeCount, PRESETS } from '../src/library/presets';
import { analyze } from '../src/logic/analysis';
import { boardRect, holePos, isHole, nearestHole, partShift } from '../src/logic/boardLayout';
import { conductingHoles, nearMissHoles } from '../src/logic/conduction';
import { holeKey } from '../src/logic/geometry';
import { checkPlacement } from '../src/logic/placement';
import { createProject, makePart, parseProject } from '../src/model/project';
import type { Project, Wire } from '../src/model/types';

const project = (id: string): Project => ({ ...createProject(), board: boardFromPreset(getPreset(id)!) });
const wire = (kind: Wire['kind'], side: Wire['side'], points: Wire['points'], id = 'w1'): Wire => ({ id, kind, side, color: '', points });
const errors = (p: Project) => analyze(p).issues.filter((i) => i.severity === 'error').map((i) => i.message);
const netAt = (p: Project, x: number, y: number) => {
  const a = analyze(p);
  return a.nets.get(a.netOfHole.get(holeKey(x, y)) ?? '');
};

describe('基板プリセット', () => {
  it('README に書いた数だけある', () => expect(PRESETS).toHaveLength(25));
  it('ID が重複せず、穴はすべて外形の内側にあり、取付穴と重ならない', () => {
    expect(new Set(PRESETS.map((p) => p.id)).size).toBe(PRESETS.length);
    for (const p of PRESETS) {
      const b = boardFromPreset(p);
      const r = boardRect(b);
      expect(b.disabledHoles, p.id).toEqual([]);
      for (let y = 0; y < b.rows; y++) {
        for (let x = 0; x < b.cols; x++) {
          if (!isHole(b, x, y)) continue;
          const [hx, hy] = holePos(b, x, y);
          expect(Math.min(hx - r.x0, r.x1 - hx, hy - r.y0, r.y1 - hy) * 2.54, `${p.id} ${x},${y}`).toBeGreaterThan(1);
        }
      }
    }
  });
  it('配線パターン・端子・ずれは、実在する穴だけを指す', () => {
    for (const p of PRESETS) {
      const b = boardFromPreset(p);
      for (const [x, y] of (b.tracks ?? []).flatMap((t) => t.holes)) expect(isHole(b, x, y), `${p.id} track ${x},${y}`).toBe(true);
      for (const t of b.terminals ?? []) expect(isHole(b, t.x, t.y), `${p.id} ${t.name}`).toBe(true);
      for (const o of b.offsets ?? []) expect(isHole(b, o.x, o.y), `${p.id} offset ${o.x},${o.y}`).toBe(true);
    }
  });
  it('穴の数が、実物（商品写真で数えた数・商品情報）と合う', () => {
    const n = (id: string) => holeCount(getPreset(id)!);
    // 丸い穴 470 個＋ピンヘッダ用の長円 28 個
    expect(n('sunhayato-ub-ard01')).toBe(470 + 28);
    expect(n('sunhayato-ub-ard02')).toBe(701);
    expect(n('sunhayato-ub-rpi02')).toBe(444);
    expect(n('sunhayato-ub-rpi03')).toBe(204);
    expect(n('sunhayato-ub-brd02')).toBe(170);
    expect(n('sunhayato-icb-88')).toBe(371);
    expect(n('sunhayato-icb-96')).toBe(2200);
    expect(n('sunhayato-icb-98f')).toBe(4250);
  });
  it('どのプリセットも、何も置かなければ指摘が出ない', () => {
    for (const p of PRESETS) expect(analyze(project(p.id)).issues, p.id).toEqual([]);
  });
  it('保存して読み込んでも同じ。外形を持たない古いファイルには外形を補わない', () => {
    const p = project('sunhayato-ub-ard01');
    expect(parseProject(JSON.stringify(p)).board).toEqual(JSON.parse(JSON.stringify(p.board)));
    const old = parseProject(JSON.stringify({ format: 'universal-kiban', version: 1, board: { cols: 10, rows: 8, pitchMm: 2.54, marginMm: 2, type: 'single', disabledHoles: [] } }));
    expect(old.board.widthMm).toBeUndefined();
  });
});

describe('Arduino のピンヘッダの位置', () => {
  // KiCad の Arduino_UNO_R3 の座標（基板の左端・上端から mm）
  const at = (id: string, name: string, y: number) => {
    const b = boardFromPreset(getPreset(id)!);
    const t = b.terminals!.filter((q) => q.name === name && q.y === y);
    return t.map((q) => holePos(b, q.x, q.y)).map(([hx, hy]) => [b.marginMm + hx * 2.54, b.marginYMm! + hy * 2.54]);
  };
  it('UB-ARD01 は本体の寸法どおり', () => {
    const near = (p: number[], x: number, y: number) => {
      expect(p[0]).toBeCloseTo(x, 1);
      expect(p[1]).toBeCloseTo(y, 1);
    };
    near(at('sunhayato-ub-ard01', 'RESET', 19)[0], 27.94 + 5.08, 50.8);
    near(at('sunhayato-ub-ard01', 'A5', 19)[0], 27.94 + 35.56, 50.8);
    near(at('sunhayato-ub-ard01', 'D0', 0)[0], 27.94 + 35.56, 2.54);
    near(at('sunhayato-ub-ard01', 'D8', 0)[0], 27.94 + 13.72, 2.54);
    near(at('sunhayato-ub-ard01', 'AREF', 0)[0], 27.94 - 4.06, 2.54);
  });
  it('UB-ARD03 も、右端からの位置と上下の間隔が本体どおり', () => {
    const w = 54.61;
    expect(w - at('sunhayato-ub-ard03', 'D0', 0)[0][0]).toBeCloseTo(68.58 - 63.5, 1);
    expect(at('sunhayato-ub-ard03', 'D7', 0)[0][0] - at('sunhayato-ub-ard03', 'D8', 0)[0][0]).toBeCloseTo(4.06, 1);
    expect(w - at('sunhayato-ub-ard03', 'A5', 19)[0][0]).toBeCloseTo(68.58 - 63.5, 1);
    expect(at('sunhayato-ub-ard03', 'A5', 19)[0][1] - at('sunhayato-ub-ard03', 'D0', 0)[0][1]).toBeCloseTo(48.26, 1);
  });
});

describe('格子からずれた穴・穴のない位置', () => {
  it('指した位置から、ずれた穴を選ぶ', () => {
    const b = project('sunhayato-ub-ard01').board;
    expect(nearestHole(b, 15.4, -0.5)).toEqual([15, 0]); // D8
    expect(nearestHole(b, 15.75, -0.4)).toEqual([15, 0]);
    expect(nearestHole(b, 17.1, -0.6)).toEqual([17, 0]); // D7
    expect(nearestHole(b, 5.2, 5.1)).toEqual([5, 5]);
    expect(nearestHole(b, 9.2, 0.8)).toEqual([9, 1]);
    expect(isHole(b, ...nearestHole(b, 25, 0.1))).toBe(false);
  });
  it('穴のない位置には、部品も配線の端も置けない', () => {
    const p = project('sunhayato-ub-brd01');
    const r = makePart([], 'resistor-axial');
    expect(checkPlacement(p, r, { side: 'top', x: 2, y: 6, rot: 0 }).errors[0]).toContain('穴がありません');
    p.wires = [wire('insulated', 'bottom', [[0, 0], [3, 6]])];
    expect(errors(p)[0]).toContain('穴のない位置');
  });
  it('ずれた穴に並べて挿した部品は一緒にずれ、間隔が合わない部品は警告する', () => {
    const p = project('sunhayato-ub-ard01');
    const h = makePart([], 'pin-header', { count: 8 });
    expect(partShift(p.board, h, { side: 'top', x: 8, y: 0, rot: 0 })).toMatchObject({ dx: 0.4, dy: -0.5, spread: 0 });
    expect(checkPlacement(p, h, { side: 'top', x: 8, y: 0, rot: 0 })).toMatchObject({ ok: true, warnings: [] });
    const v = makePart([], 'pin-header', { count: 3 });
    expect(checkPlacement(p, v, { side: 'top', x: 9, y: 0, rot: 90 }).warnings[0]).toContain('合いません');
  });
  it('図では、ずれた穴に挿した部品を穴の位置に描く（はんだ面では左右反転）', () => {
    const p = project('sunhayato-ub-ard01');
    const h = makePart([], 'pin-header', { count: 8 });
    h.placement = { side: 'top', x: 8, y: 0, rot: 0 };
    p.parts = [h];
    const o = { opposite: true, labels: true, coords: true };
    expect(boardSvg(p, analyze(p), 'top', o).svg).toContain('translate(0.4 -0.5)');
    expect(boardSvg(p, analyze(p), 'bottom', o).svg).toContain('translate(-0.4 -0.5)');
  });
  it('すずめっき線は、ずれた穴の実際の位置で導通を決める', () => {
    const b = project('sunhayato-ub-ard01').board;
    // D13(10,0)〜D8(15,0) を横に結ぶ線は、間の穴の真上を通る
    expect(conductingHoles(wire('bare', 'top', [[10, 0], [15, 0]]), 'double', b)).toHaveLength(6);
    // D8 から真下の列の (15,3) へ。ずれているので (15,1)(15,2) の真上は通らない
    const down = wire('bare', 'top', [[15, 0], [15, 3]]);
    expect(conductingHoles(down, 'double', b)).toEqual([[15, 0], [15, 3]]);
    expect(nearMissHoles(down, 0.35, b)).toEqual([[15, 1], [15, 2]]);
    // 溝をまたぐ線は、穴のない位置を導通に数えない
    const g = project('sunhayato-ub-brd01').board;
    expect(conductingHoles(wire('bare', 'bottom', [[0, 5], [0, 8]]), 'single', g)).toEqual([[0, 5], [0, 8]]);
  });
});

describe('基板の配線パターンと端子', () => {
  it('ブレッドボード型は縦の列がつながり、溝の反対側とはつながらない', () => {
    const p = project('sunhayato-ub-brd01');
    const a = analyze(p);
    expect(a.netOfHole.get('3,0')).toBe(a.netOfHole.get('3,5'));
    expect(a.netOfHole.get('3,5')).not.toBe(a.netOfHole.get('3,8'));
    expect(a.netOfHole.get('0,16')).toBe(a.netOfHole.get('29,16'));
    expect(a.netOfHole.get('0,16')).not.toBe(a.netOfHole.get('0,17'));
  });
  it('UB-ARD03 の電源ラインが 5V・GND の端子につながっている', () => {
    const p = project('sunhayato-ub-ard03');
    expect(netAt(p, 12, 3)?.terminals).toEqual(['5V']);
    expect(netAt(p, 12, 16)?.terminals).toEqual(['GND']);
    const a = analyze(p);
    expect(a.netOfHole.get('8,19')).toBe(a.netOfHole.get('12,3'));
    expect(a.netOfHole.get('3,0')).toBe(a.netOfHole.get('12,16'));
  });
  it('Raspberry Pi 用は P1 の各ピンが 3 行下の穴につながる', () => {
    const p = project('sunhayato-ub-rpi02');
    expect(netAt(p, 2, 0)?.terminals).toEqual(['5V']);
    expect(netAt(p, 2, 1)?.terminals).toEqual(['3V3']);
    const a = analyze(p);
    expect(a.netOfHole.get('5,0')).toBe(a.netOfHole.get('5,3'));
    expect(a.netOfHole.get('5,1')).toBe(a.netOfHole.get('5,4'));
    expect(a.netOfHole.get('5,0')).not.toBe(a.netOfHole.get('5,1'));
  });
  it('5V と GND をつなぐと短絡として知らせる', () => {
    const p = project('sunhayato-ub-ard01');
    p.wires = [wire('insulated', 'bottom', [[14, 17], [15, 17]])];
    expect(errors(p)).toEqual(['基板の端子 5V と GND がつながっています（短絡）']);
    p.wires = [wire('insulated', 'bottom', [[14, 17], [14, 10]])];
    expect(errors(p)).toEqual([]);
  });
  it('端子につながるピンは未接続の警告を出さず、つながらない列だけのピンには出す', () => {
    const p = project('sunhayato-ub-ard01');
    const r = makePart([], 'resistor-axial');
    r.placement = { side: 'top', x: 14, y: 17, rot: 270 }; // 5V の引き出し穴から上へ
    p.parts = [r];
    expect(analyze(p).issues.filter((i) => i.message.includes('接続されていません'))).toHaveLength(1);
  });
  it('むき出しの銅箔に、別のネットのすずめっき線が触れたら短絡として知らせる', () => {
    const p = project('sunhayato-ub-brd01');
    // 列 0 の a から列 2 の b へ斜めに引くと、列 1 の銅箔を横切る
    p.wires = [wire('bare', 'bottom', [[0, 0], [2, 1]])];
    expect(errors(p).some((m) => m.includes('銅箔パターン'))).toBe(true);
    p.wires = [wire('insulated', 'bottom', [[0, 0], [2, 1]])];
    expect(errors(p)).toEqual([]);
  });
});
