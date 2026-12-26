import { describe, expect, it } from 'vitest';
import { boardFromPreset, getPreset } from '../src/library/presets';
import { analyze } from '../src/logic/analysis';
import { holeLabel } from '../src/logic/geometry';
import { createProject, makePart } from '../src/model/project';
import type { Hole, Part, Project, Wire } from '../src/model/types';

const at = (s: string): Hole => [s.charCodeAt(0) - 65, Number(s.slice(1)) - 1];
const setup = (preset = 'akizuki-p03229') => {
  const p: Project = { ...createProject(), board: boardFromPreset(getPreset(preset)!) };
  const add = (fp: string, where: string, params: Part['params'] = {}): Part => {
    const part = makePart(p.parts, fp, params);
    const [x, y] = at(where);
    part.placement = { side: 'top', x, y, rot: 0 };
    p.parts.push(part);
    return part;
  };
  const wire = (a: string, b: string, kind: Wire['kind'] = 'insulated') => p.wires.push({ id: `${a}-${b}`, kind, side: 'bottom', color: '', points: [at(a), at(b)] });
  const result = () => {
    const { connected, open } = analyze(p).connections;
    const pins = (list: { partId: string; num: string }[]) => list.map((q) => `${p.parts.find((x) => x.id === q.partId)!.ref}.${q.num}`).sort();
    return {
      connected: connected.map((c) => [...c.net.terminals, ...pins(c.pins)]),
      open: open.map((o) => ({ kind: o.kind, pins: [...o.terminals, ...pins(o.pins)], holes: o.holes.map((h) => holeLabel(...h)) })),
    };
  };
  return { p, add, wire, result };
};

describe('つながりの一覧', () => {
  it('つながっているピンの組と、配線のないピンを分ける', () => {
    const { add, wire, result } = setup();
    add('xh', 'B2', { count: 3 });
    add('xh', 'B8', { count: 2 });
    wire('B2', 'B8');
    const r = result();
    expect(r.connected).toEqual([['CN1.1', 'CN2.1']]);
    expect(r.open.map((o) => [o.kind, ...o.pins])).toEqual([['pin', 'CN1.2'], ['pin', 'CN1.3'], ['pin', 'CN2.2']]);
  });
  it('同じ穴に入れたピンどうしは、配線がなくてもつながっている', () => {
    const { add, result } = setup();
    add('test-pin', 'C3');
    add('test-pin', 'C3');
    expect(result()).toEqual({ connected: [[expect.any(String), expect.any(String)]], open: [] });
  });
  it('配線の先に何もないピンと、どこにもつながらない配線を、行き止まりの穴と一緒に示す', () => {
    const { add, wire, result } = setup();
    add('test-pin', 'C3');
    wire('C3', 'C6');
    wire('C6', 'F6');
    wire('H1', 'H4');
    expect(result().open).toEqual([
      { kind: 'dangling', pins: [expect.stringMatching(/\.1$/)], holes: ['F6'] },
      { kind: 'dangling', pins: [], holes: ['H1', 'H4'] },
    ]);
  });
  it('マイコンボードなど、ピンの多い部品の使っていないピンは載せない（配線したのに先がないピンは載せる）', () => {
    const { p, add, wire, result } = setup();
    add('esp32-devkitc', 'C2');
    expect(result().open).toEqual([]);
    expect(analyze(p).issues.filter((i) => i.open)).toEqual([]);
    wire('C2', 'A2');
    expect(result().open).toHaveLength(1);
    expect(result().open[0].holes).toEqual(['A2']);
  });
  it('ピンが 14 本以上の IC は載せず、8 ピンの IC は載せる', () => {
    const count = (pins: number) => {
      const { add, result } = setup();
      add('dip', 'C8', { pins });
      return result().open.length;
    };
    expect([count(8), count(14), count(16)]).toEqual([8, 0, 0]);
  });
  it('NC のピンは載せない', () => {
    const { add, result } = setup();
    add('dht', 'C5');
    expect(result().open.map((o) => o.pins[0].split('.')[1])).toEqual(['1', '2', '4']);
  });
  it('タクトスイッチの内部でつながっている足は 1 つとして数える', () => {
    const { p, add, wire, result } = setup();
    const sw = add('tact-switch', 'C3');
    expect(result().connected).toEqual([]);
    expect(result().open.map((o) => o.pins.length)).toEqual([2, 2]);
    add('test-pin', 'K3');
    const first = analyze(p).pinsByPart.get(sw.id)![0];
    wire(holeLabel(first.x, first.y), 'K3');
    expect(result().connected).toHaveLength(1);
    expect(result().open).toHaveLength(1);
  });
  it('基板の端子とのつながりを示し、使っていない端子は載せない', () => {
    const { add, wire, result } = setup('sunhayato-ub-ard01');
    expect(result()).toEqual({ connected: [], open: [] });
    add('test-pin', 'O15');
    wire('O15', 'O18');
    wire('Q18', 'Q12');
    const r = result();
    expect(r.connected).toEqual([['5V', expect.any(String)]]);
    expect(r.open).toEqual([{ kind: 'dangling', pins: ['GND'], holes: ['Q12'] }]);
  });
});
