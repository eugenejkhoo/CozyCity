/**
 * The stamp book: little perforated stamps, coloured by city, with a drawn
 * glyph. Stamps not yet earned show as a faint outline with their name, so
 * you know what's out there to find.
 */
import { catalogue, CITY_COLOUR, MOMENT_COLOUR, type Glyph, type StampDef, type StampKind } from '../culture/stamps.ts';
import type { ThemeId } from '../cities.ts';
import { CITIES } from '../cities.ts';
import { shortDate } from './journal.ts';

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const GLYPHS: Record<Glyph, string> = {
  pin: '<path d="M20 31s-8-7.5-8-13.5a8 8 0 0 1 16 0C28 23.5 20 31 20 31z" fill="#fff"/><circle cx="20" cy="17.5" r="3" fill="var(--g)"/>',
  temple: '<path d="M8 17h24l-4-5H12z" fill="#fff"/><rect x="12" y="17" width="16" height="9" fill="#fff" opacity=".85"/><path d="M6 27h28l-3-3H9z" fill="#fff"/><rect x="18" y="20" width="4" height="6" fill="var(--g)"/>',
  tower: '<rect x="18" y="12" width="4" height="18" fill="#fff"/><circle cx="20" cy="15" r="4" fill="#fff"/><circle cx="20" cy="24" r="3" fill="#fff"/><path d="M20 5v6" stroke="#fff" stroke-width="2"/>',
  bridge: '<path d="M6 26h28M8 26c3-11 21-11 24 0" stroke="#fff" stroke-width="2.6" fill="none"/><path d="M14 26v-6M20 26v-8M26 26v-6" stroke="#fff" stroke-width="1.6"/>',
  lantern: '<path d="M20 8v3" stroke="#fff" stroke-width="2"/><ellipse cx="20" cy="20" rx="8" ry="9" fill="#fff"/><rect x="16" y="10" width="8" height="3" rx="1" fill="#fff"/><rect x="16" y="28" width="8" height="3" rx="1" fill="#fff"/><path d="M20 12v16" stroke="var(--g)" stroke-width="1.2"/>',
  firework: '<g stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M20 8v6M20 26v6M8 20h6M26 20h6M11.5 11.5l4 4M24.5 24.5l4 4M28.5 11.5l-4 4M15.5 24.5l-4 4"/></g><circle cx="20" cy="20" r="2.4" fill="#fff"/>',
  blossom: '<g fill="#fff">' + [0, 72, 144, 216, 288].map((a) => `<ellipse cx="20" cy="13" rx="4" ry="6" transform="rotate(${a} 20 20)"/>`).join('') + '</g><circle cx="20" cy="20" r="2.6" fill="var(--g)"/>',
  leaf: '<path d="M10 28C10 15 20 9 31 9c0 11-6 21-19 21z" fill="#fff"/><path d="M11 29l12-12" stroke="var(--g)" stroke-width="1.6"/>',
  snow: '<g stroke="#fff" stroke-width="2.2" stroke-linecap="round"><path d="M20 8v24M9.6 14l20.8 12M9.6 26l20.8-12"/></g>',
  guitar: '<circle cx="16" cy="24" r="6.5" fill="#fff"/><circle cx="20" cy="19" r="4.5" fill="#fff"/><path d="M21 18l9-9" stroke="#fff" stroke-width="3" stroke-linecap="round"/><circle cx="16.5" cy="23.5" r="1.8" fill="var(--g)"/>',
  heart: '<path d="M20 30s-10-6.2-10-13a5.5 5.5 0 0 1 10-3.2A5.5 5.5 0 0 1 30 17c0 6.8-10 13-10 13z" fill="#fff"/>',
  cat: '<path d="M11 13l2 -6 5 5h4l5-5 2 6v8a9 9 0 0 1-18 0z" fill="#fff"/><circle cx="16.5" cy="20" r="1.4" fill="var(--g)"/><circle cx="23.5" cy="20" r="1.4" fill="var(--g)"/>',
  kite: '<path d="M20 6l8 11-8 13-8-13z" fill="#fff"/><path d="M20 30c-2 3 2 4 0 7" stroke="#fff" stroke-width="1.6" fill="none"/>',
  star: '<path d="M20 7l3.6 8 8.4.8-6.4 5.6 2 8.4L20 25.4 12.4 29.8l2-8.4L8 15.8l8.4-.8z" fill="#fff"/>',
};

function stamp(def: StampDef, earned?: string): string {
  const colour = def.city ? CITY_COLOUR[def.city] : MOMENT_COLOUR;
  return `
    <figure class="stamp ${earned ? 'earned' : 'missing'}" style="--g:${colour}" title="${esc(def.name)}${earned ? ` · ${shortDate(earned)}` : ''}">
      <svg viewBox="0 0 40 40" aria-hidden="true"><rect x="2" y="2" width="36" height="36" rx="4" fill="${earned ? colour : 'none'}" ${earned ? '' : `stroke="${colour}" stroke-dasharray="3 2.5" stroke-width="1.5"`}/>${earned ? GLYPHS[def.glyph] : ''}</svg>
      <figcaption>${esc(def.name)}${earned ? `<small>${shortDate(earned)}</small>` : ''}</figcaption>
    </figure>`;
}

const SECTIONS: [StampKind, string, string][] = [
  ['place', 'Neighbourhoods', 'Visit each one.'],
  ['landmark', 'Landmarks', 'Spot them up close.'],
  ['festival', 'Festivals and seasons', 'On their real dates, or by choosing a date in a link.'],
  ['moment', 'Rare moments', 'Keep a neighbourhood open and they happen now and then.'],
];

export function stampBook(stamps: Record<string, string>): string {
  const all = catalogue();
  const got = all.filter((d) => stamps[d.id]).length;
  const cityName = (t: ThemeId | null) => CITIES.find((c) => c.theme === t)?.name ?? '';
  return `
    <div class="shelter-head"><h2>Stamp book</h2><span class="count">${got} of ${all.length} stamps</span></div>
    ${SECTIONS.map(([kind, title, hint]) => {
      const defs = all.filter((d) => d.kind === kind);
      const n = defs.filter((d) => stamps[d.id]).length;
      const groups = kind === 'moment' ? [[null, defs] as const] : CITIES.map((c) => [c.theme, defs.filter((d) => d.city === c.theme)] as const).filter(([, d]) => d.length);
      return `<section class="stamp-section"><h3>${title} <span class="count">${n} of ${defs.length}</span></h3><p class="note">${hint}</p>
        ${groups.map(([city, ds]) => `${city ? `<h4>${cityName(city)}</h4>` : ''}<div class="stamps">${ds.map((d) => stamp(d, stamps[d.id])).join('')}</div>`).join('')}</section>`;
    }).join('')}`;
}

/** A standalone stamp image (for postcards): perforated, coloured, with its glyph. */
export function stampImage(glyph: Glyph, colour: string, size = 160): string {
  const g = GLYPHS[glyph].replaceAll('var(--g)', colour);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="${size}" height="${size}"><rect x="2" y="2" width="36" height="36" rx="3" fill="${colour}" stroke="#fff" stroke-width="2.5" stroke-dasharray="2.2 1.6"/>${g}</svg>`;
}
