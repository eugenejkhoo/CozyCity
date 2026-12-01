/**
 * The stamp book: a stamp for each neighbourhood you visit, each landmark
 * you spot, each festival and season you see, and each rare moment you
 * catch. Stamps are only ever earned, never lost.
 */
import { CITIES, type ThemeId } from '../cities.ts';
import { PLACED } from './landmarks.ts';

export type StampKind = 'place' | 'landmark' | 'festival' | 'moment';
export type Glyph = 'pin' | 'temple' | 'tower' | 'bridge' | 'lantern' | 'firework' | 'blossom' | 'leaf' | 'snow' | 'guitar' | 'heart' | 'cat' | 'kite' | 'star';

export interface StampDef {
  id: string;
  kind: StampKind;
  name: string;
  city: ThemeId | null;
  glyph: Glyph;
}

export const CITY_COLOUR: Record<ThemeId, string> = {
  singapore: '#ff8fab',
  tokyo: '#9fa8ff',
  sydney: '#6cc3f2',
  newyork: '#f6c14e',
  shanghai: '#ff9f8a',
};
export const MOMENT_COLOUR = '#8fd4a0';

/** Sights from the map itself (bridges), spotted like landmarks. */
export const SIGHTS: { area: string; name: string; lng: number; lat: number }[] = [
  { area: 'circular-quay', name: 'Sydney Harbour Bridge', lng: 151.2108, lat: -33.8523 },
  { area: 'dumbo', name: 'Brooklyn Bridge', lng: -73.9969, lat: 40.7061 },
  { area: 'dumbo', name: 'Manhattan Bridge', lng: -73.9903, lat: 40.7075 },
];

/** Festivals and seasons each city can show (ids from the calendar, plus New Year's Eve and seasons). */
const FESTIVALS: Record<ThemeId, [string, string, Glyph][]> = {
  singapore: [
    ['lunar-new-year', 'Lunar New Year', 'lantern'],
    ['mid-autumn', 'Mid-Autumn Festival', 'lantern'],
    ['deepavali', 'Deepavali', 'star'],
    ['new-year', "New Year's Eve fireworks", 'firework'],
  ],
  tokyo: [
    ['sakura', 'Cherry blossom', 'blossom'],
    ['autumn', 'Autumn leaves', 'leaf'],
    ['illumination', 'Winter illuminations', 'star'],
    ['new-year', 'Temple bells at New Year', 'lantern'],
  ],
  sydney: [
    ['jacaranda', 'Jacaranda season', 'blossom'],
    ['christmas', 'Christmas lights', 'star'],
    ['new-year', "New Year's Eve on the harbour", 'firework'],
  ],
  newyork: [
    ['autumn', 'Fall foliage', 'leaf'],
    ['christmas', 'Christmas lights', 'star'],
    ['snow', 'A snow day', 'snow'],
    ['new-year', 'Confetti at midnight', 'firework'],
  ],
  shanghai: [
    ['lunar-new-year', 'Lunar New Year', 'lantern'],
    ['autumn', 'Golden plane trees', 'leaf'],
    ['christmas', 'Christmas on the Bund', 'star'],
    ['new-year', 'The Customs House clock at midnight', 'lantern'],
  ],
};

export const MOMENTS: [string, string, Glyph][] = [
  ['busker', 'A busker drawing a crowd', 'guitar'],
  ['wedding', 'A wedding outside a temple', 'heart'],
  ['rooftop-cat', 'A cat on a rooftop', 'cat'],
  ['kites', 'Kites in the park', 'kite'],
];

const landmarkGlyph = (kind: string): Glyph => (['pearl-tower', 'twist-tower', 'tiered-tower', 'slim-tower'].includes(kind) ? 'tower' : kind === 'zigzag-bridge' ? 'bridge' : kind === 'ocean-pool' || kind === 'red-steps' || kind === 'carousel' ? 'star' : 'temple');

/** Stamp ids. */
export const placeStamp = (area: string) => `place:${area}`;
export const landmarkStamp = (area: string, name: string) => `landmark:${area}:${name}`;
export const festivalStamp = (city: ThemeId, id: string) => `festival:${city}:${id}`;
export const momentStamp = (id: string) => `moment:${id}`;

/** Every stamp there is, in book order. */
export function catalogue(): StampDef[] {
  const out: StampDef[] = [];
  for (const c of CITIES) for (const a of c.areas) out.push({ id: placeStamp(a.id), kind: 'place', name: a.name, city: c.theme, glyph: 'pin' });
  for (const c of CITIES)
    for (const a of c.areas) {
      for (const l of PLACED[a.id] ?? []) if (l.name) out.push({ id: landmarkStamp(a.id, l.name), kind: 'landmark', name: l.name, city: c.theme, glyph: landmarkGlyph(l.kind) });
      for (const s of SIGHTS.filter((x) => x.area === a.id)) out.push({ id: landmarkStamp(a.id, s.name), kind: 'landmark', name: s.name, city: c.theme, glyph: 'bridge' });
    }
  for (const c of CITIES) for (const [id, name, glyph] of FESTIVALS[c.theme]) out.push({ id: festivalStamp(c.theme, id), kind: 'festival', name, city: c.theme, glyph });
  for (const [id, name, glyph] of MOMENTS) out.push({ id: momentStamp(id), kind: 'moment', name, city: null, glyph });
  return out;
}

/** Festival and season stamps showing right now (festival ids, the trees' season, snow, and New Year's Eve). */
export function seasonalStamps(city: ThemeId, festivalIds: string[], trees: string, snow: boolean, newYear: boolean): string[] {
  const known = new Set(FESTIVALS[city].map(([id]) => id));
  const ids = [...festivalIds, trees, ...(snow ? ['snow'] : []), ...(newYear ? ['new-year'] : [])];
  return ids.filter((id) => known.has(id)).map((id) => festivalStamp(city, id));
}
