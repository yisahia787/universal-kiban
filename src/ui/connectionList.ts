import { itemName } from '../library/summary';
import type { Connection, Open } from '../logic/connections';
import { holeLabel, type PlacedPin } from '../logic/geometry';
import type { Store } from '../model/store';
import type { Part } from '../model/types';
import { esc } from './dom';

const byText = (a: string, b: string): number => a.localeCompare(b, 'ja', { numeric: true });
const partOf = (store: Store, p: PlacedPin): Part | undefined => store.project.parts.find((x) => x.id === p.partId);
const pinName = (p: PlacedPin): string => `${esc(p.num)}${p.name ? ` ${esc(p.name)}` : ''}`;
const terminalTag = (t: string): string => `<span class="pin-tag terminal">基板の端子 <b>${esc(t)}</b></span>`;

function pinTag(store: Store, p: PlacedPin): string {
  const part = partOf(store, p);
  return `<span class="pin-tag"><b>${esc(part?.ref ?? '?')}</b>.${pinName(p)}${part?.value ? ` <small>${esc(part.value)}</small>` : ''}</span>`;
}

const sortPins = (store: Store, pins: PlacedPin[]): PlacedPin[] =>
  [...pins].sort((a, b) => byText(`${partOf(store, a)?.ref}.${a.num}`, `${partOf(store, b)?.ref}.${b.num}`));

/** 互いにつながっているピンと端子。名前や端子のあるもの、ピンの多いものを先に出す */
export function connectedRows(store: Store): string {
  const title = ({ net }: Connection) => net.name ?? net.terminals.join('・');
  return [...store.analysis.connections.connected]
    .sort((a, b) => Number(!title(a)) - Number(!title(b)) || b.pins.length - a.pins.length || byText(title(a), title(b)))
    .map(
      ({ net, pins }) => `<li class="issue" data-net="${esc(net.id)}">${net.name ? `<b>${esc(net.name)}</b> ` : ''}<div class="pin-tags">${net.terminals.map(terminalTag).join('')}${sortPins(store, pins)
        .map((p) => pinTag(store, p))
        .join('')}</div></li>`,
    )
    .join('');
}

/** つながっていないピンと配線。配線のないピンは部品ごとにまとめる */
export function openRows(store: Store): string {
  const { open } = store.analysis.connections;
  const byPart = new Map<string, number[]>();
  const wires: string[] = [];
  open.forEach((o: Open, i) => {
    if (o.kind === 'pin') {
      const id = o.pins[0].partId;
      byPart.set(id, [...(byPart.get(id) ?? []), i]);
      return;
    }
    const from = o.terminals.map(terminalTag).join('') + sortPins(store, o.pins).map((p) => pinTag(store, p)).join('');
    const tips = o.holes.map((h) => holeLabel(...h)).join(', ');
    wires.push(`<li class="issue" data-open="${i}">${from ? `配線の先（${tips}）に、何もつながっていません<div class="pin-tags">${from}</div>` : `${tips} の配線は、どこにもつながっていません`}</li>`);
  });
  const parts = [...byPart].map(([id, idx]) => {
    const part = store.project.parts.find((p) => p.id === id)!;
    const pins = idx.flatMap((i) => open[i].pins);
    const tags = pins.map((p) => `<span class="pin-tag">${pinName(p)} <small>${holeLabel(p.x, p.y)}</small></span>`).join('');
    return { ref: part.ref, row: `<li class="issue" data-open="${idx.join(',')}"><b>${esc(part.ref)}</b> ${esc(part.value || itemName(part))}：配線されていないピン<div class="pin-tags">${tags}</div></li>` };
  });
  return wires.join('') + parts.sort((a, b) => byText(a.ref, b.ref)).map((p) => p.row).join('');
}
