import { describe, expect, it } from 'vitest';
import { renderContents } from '../src/canvas/render';
import { boardFromPreset, getPreset } from '../src/library/presets';
import { analyze } from '../src/logic/analysis';
import { pathText } from '../src/logic/shortPath';
import { createProject, parseProject } from '../src/model/project';
import type { Hole, Project, Side, Wire, WireKind } from '../src/model/types';

const at = (s: string): Hole => [s.charCodeAt(0) - 65, Number(s.slice(1)) - 1];
const wire = (side: Side, a: string, b: string, kind: WireKind = 'bare'): Wire => ({ id: `${side}:${a}-${b}`, kind, side, color: '', points: [at(a), at(b)] });
const project = (preset: string, wires: Wire[], insulated: [Side, string][] = []): Project => ({
  ...createProject(),
  board: boardFromPreset(getPreset(preset)!),
  wires,
  insulation: insulated.map(([side, h]) => ({ side, x: at(h)[0], y: at(h)[1] })),
});
const errors = (p: Project) => analyze(p).issues.filter((i) => i.severity === 'error');
const holesOf = (p: Project, id: string) => analyze(p).wireHoles.get(id)!.map(([x, y]) => String.fromCharCode(65 + x) + (y + 1));

/** 実際の Arduino シールドの配線。W11 で、部品面の 5V の線がはんだ面の GND の線をまたぐ */
const shield = [
  ...['W6-W10', 'W6-V6', 'V6-S11', 'S11-Q15', 'Q15-O18', 'V7-R15', 'V7-V11', 'V11-Z11', 'Z11-Z17', 'R15-R16', 'R16-Q18', 'W12-W17'].map((s) => wire('bottom', ...(s.split('-') as [string, string]))),
  wire('top', 'W10', 'W12'),
];

describe('穴の片面の絶縁', () => {
  it('絶縁した面を通り過ぎるすずめっき線は、その穴と導通しない', () => {
    const p = project('sunhayato-ub-ard01', [wire('top', 'C5', 'C8'), wire('bottom', 'B6', 'D6')], [['top', 'C6']]);
    expect(holesOf(p, 'top:C5-C8')).toEqual(['C5', 'C7', 'C8']);
    // 反対の面は導通したまま
    expect(holesOf(p, 'bottom:B6-D6')).toEqual(['B6', 'C6', 'D6']);
    const a = analyze(p);
    expect(a.netOfHole.get('2,4')).not.toBe(a.netOfHole.get('2,5'));
  });
  it('線の端は、絶縁した穴でも導通する', () => {
    const p = project('sunhayato-ub-ard01', [wire('top', 'C5', 'C8')], [['top', 'C5'], ['top', 'C8']]);
    expect(holesOf(p, 'top:C5-C8')).toEqual(['C5', 'C6', 'C7', 'C8']);
  });
  it('絶縁した穴の近くを通る線は、ランドに触れるおそれの警告を出さない', () => {
    const w = [wire('bottom', 'A1', 'D2')];
    const near = (p: Project) => analyze(p).issues.filter((i) => i.message.includes('近くを通っています'));
    expect(near(project('akizuki-p03229', w))[0].holes).toHaveLength(2);
    expect(near(project('akizuki-p03229', w, [['bottom', 'B1']]))[0].holes).toEqual([at('C2')]);
    expect(near(project('akizuki-p03229', w, [['bottom', 'B1'], ['bottom', 'C2']]))).toEqual([]);
  });
  it('同じ面のすずめっき線どうしの接触は、絶縁しても短絡のまま知らせる', () => {
    const p = project('akizuki-p03229', [wire('bottom', 'B2', 'D2'), wire('bottom', 'C1', 'C3')], [['bottom', 'C2']]);
    expect(errors(p).map((i) => i.message)).toEqual([expect.stringContaining('接触しています（短絡）')]);
  });
  it('保存して読み込める。以前のファイルには絶縁がない', () => {
    const p = project('sunhayato-ub-ard01', shield, [['top', 'W11']]);
    expect(parseProject(JSON.stringify(p)).insulation).toEqual([{ side: 'top', x: 22, y: 10 }]);
    const { insulation: _, ...old } = p;
    expect(parseProject(JSON.stringify(old)).insulation).toEqual([]);
    expect(parseProject(JSON.stringify({ ...p, insulation: [null, { side: 'x', x: 1, y: 1 }, { side: 'top', x: 'a', y: 1 }] })).insulation).toEqual([]);
  });
  it('絶縁した面には塗った印、反対の面には点線の輪を描く', () => {
    const p = project('sunhayato-ub-ard01', shield, [['top', 'W11']]);
    const layers = { topParts: true, topWires: true, bottomParts: true, bottomWires: true, opposite: false, labels: true };
    const marks = (side: Side, opposite: boolean) => renderContents(p, analyze(p), side, { ...layers, opposite }).match(/class="insulation[^"]*"/g) ?? [];
    expect(marks('top', true)).toEqual(['class="insulation"']);
    expect(marks('bottom', true)).toEqual(['class="insulation opposite"']);
    expect(marks('bottom', false)).toEqual([]);
  });
});

describe('短絡の経路', () => {
  it('端子から端子までの経路を示し、浮かせた穴を絶縁すると消える', () => {
    const [e, ...rest] = errors(project('sunhayato-ub-ard01', shield));
    expect(rest).toEqual([]);
    expect(e.message).toBe('基板の端子 5V と GND がつながっています（短絡）');
    expect(pathText(e.path!)).toBe('はんだ面 O18→Q15→S11→V6→W6→W10 ／ 部品面 W10→W11 ／ はんだ面 W11→V11→V7→R15→R16→Q18');
    // 経路に関係のない配線は含めない
    expect(e.wireIds).not.toContain('bottom:W12-W17');
    expect(errors(project('sunhayato-ub-ard01', shield, [['top', 'W11']]))).toEqual([]);
  });
  it('最後の 1 本がなければ短絡しない', () => {
    expect(errors(project('sunhayato-ub-ard01', shield.filter((w) => w.id !== 'bottom:S11-Q15')))).toEqual([]);
  });
  it('名前の違うネットがつながったときも経路を示す', () => {
    const p = project('akizuki-p03229', [wire('bottom', 'B2', 'B5'), wire('bottom', 'B5', 'F5'), wire('bottom', 'D5', 'D8')]);
    p.nets = [{ name: 'VCC', anchor: at('B2') }, { name: 'GND', anchor: at('F5') }];
    const [e] = errors(p);
    expect(e.message).toContain('名前の違うネット');
    expect(pathText(e.path!)).toBe('はんだ面 B2→B5→F5');
  });
});
