import { describe, expect, it } from 'vitest';
import { boardSvg, drawingBox } from '../src/io/boardSvg';
import { normalizeScale, planPrint } from '../src/io/printLayout';
import { analyze } from '../src/logic/analysis';
import { createProject, makePart } from '../src/model/project';

const all = { opposite: true, labels: true, coords: true };

describe('boardSvg', () => {
  it('width は viewBox × ピッチの実寸で、倍率補正がかかる', () => {
    const p = createProject();
    const r = boardSvg(p, analyze(p), 'top', all);
    const w = Number(r.svg.match(/viewBox="0 0 ([\d.]+)/)![1]);
    expect(r.widthMm).toBeCloseTo(w * 2.54, 1);
    expect(boardSvg(p, analyze(p), 'top', all, { scale: 1.02 }).widthMm).toBeCloseTo(r.widthMm * 1.02);
  });
  it('印刷でぼやけないよう、穴は模様ではなく輪郭で描く', () => {
    const p = createProject();
    const { svg } = boardSvg(p, analyze(p), 'both', all);
    expect(svg).not.toContain('pattern');
    expect(svg.match(/class="hole" d="([^"]*)"/)![1].match(/M/g)).toHaveLength(375);
  });
  it('反対面を表示しない設定では反対面の部品を描かない', () => {
    const p = createProject();
    const r = makePart([], 'resistor-axial');
    r.placement = { side: 'bottom', x: 10, y: 3, rot: 0 };
    p.parts.push(r);
    const a = analyze(p);
    expect(boardSvg(p, a, 'top', all).svg).toContain('>R1<');
    expect(boardSvg(p, a, 'top', { ...all, opposite: false }).svg).not.toContain('>R1<');
    expect(boardSvg(p, a, 'bottom', { ...all, opposite: false }).svg).toContain('>R1<');
  });
  it('基板からはみ出した部品の外形も範囲に入る（はんだ面は左右反転）', () => {
    const p = createProject();
    const u = makePart([], 'esp32-devkitc');
    u.placement = { side: 'top', x: 24, y: 0, rot: 90 };
    p.parts.push(u);
    const o = { ...all, coords: false };
    const before = drawingBox(createProject(), 'top', o);
    const top = drawingBox(p, 'top', o);
    const bottom = drawingBox(p, 'bottom', o);
    expect(top.x + top.w).toBeGreaterThan(before.x + before.w);
    expect(bottom.x).toBeLessThan(before.x);
  });
});

describe('planPrint', () => {
  it('収まる向きと並べ方を選ぶ', () => {
    expect(planPrint([{ w: 80, h: 55 }, { w: 80, h: 55 }], 'A4')).toMatchObject({ orientation: 'portrait', arrangement: 'row', fits: true });
    expect(planPrint([{ w: 120, h: 80 }, { w: 120, h: 80 }], 'A4')).toMatchObject({ orientation: 'landscape', arrangement: 'row', fits: true });
    expect(planPrint([{ w: 170, h: 100 }, { w: 170, h: 100 }], 'A4')).toMatchObject({ orientation: 'portrait', arrangement: 'column', fits: true });
    expect(planPrint([{ w: 180, h: 200 }, { w: 180, h: 200 }], 'A4')).toMatchObject({ arrangement: 'pages', pages: 2, fits: true });
    expect(planPrint([{ w: 400, h: 300 }], 'A4').fits).toBe(false);
  });
  it('倍率補正は 80〜120% だけ受け付ける', () => {
    expect(normalizeScale('101.5')).toBe(101.5);
    expect(normalizeScale('')).toBe(100);
    expect(normalizeScale(500)).toBe(100);
  });
});
