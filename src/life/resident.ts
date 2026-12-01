/**
 * The resident you adopt: a townsperson with a home and a daily routine in
 * their neighbourhood (breakfast, work or school, lunch, a walk, dinner,
 * home; a different shape at the weekend), made from the real places
 * around where you found them. Their day carries on while you're away, and
 * their diary says what they got up to.
 */
import type { ThemeId } from '../cities.ts';
import { hashOf } from '../culture/strays.ts';
import { metres } from '../sim.ts';
import type { Category, Place } from './places.ts';

type LngLat = { lng: number; lat: number };
export type StopKind = 'breakfast' | 'work' | 'school' | 'lunch' | 'walk' | 'outing' | 'dinner' | 'night' | 'home';

export interface Stop {
  /** Local hour it starts. */
  at: number;
  kind: StopKind;
  /** Where (null: home). Kept as a position so it survives map updates. */
  place: { lng: number; lat: number; name?: string; category: Category } | null;
}

export interface ResidentSpec {
  name: string;
  colour: string;
  kid: boolean;
  city: ThemeId;
  area: string;
  home: LngLat;
  weekday: Stop[];
  weekend: Stop[];
  /** ISO date adopted. */
  adopted: string;
  /** A pet from your shelter who walks with them. */
  pet?: string;
}

const NAMES: Record<ThemeId, string[]> = {
  singapore: ['Mei Ling', 'Arjun', 'Siti', 'Wei Jie', 'Priya', 'Hui Min', 'Farid', 'Jia Hui', 'Ravi', 'Xin Yi'],
  tokyo: ['Haruka', 'Ren', 'Yui', 'Sota', 'Aoi', 'Kenji', 'Mio', 'Daiki', 'Sakura', 'Takumi'],
  sydney: ['Matilda', 'Jack', 'Chloe', 'Liam', 'Isla', 'Noah', 'Ruby', 'Ollie', 'Mia', 'Archie'],
  newyork: ['Rosa', 'Marcus', 'Hannah', 'Sam', 'Lena', 'Danny', 'Priya', 'Leo', 'Maya', 'Eli'],
  shanghai: ['Xiaoyu', 'Hao', 'Lin', 'Zihan', 'Mei', 'Jun', 'Yiting', 'Bo', 'Qing', 'Ming'],
};

export const residentName = (city: ThemeId, seed: string) => NAMES[city][Math.floor(hashOf(`${seed}:name`) * NAMES[city].length)];

const CATS: Record<Exclude<StopKind, 'home'>, Category[]> = {
  breakfast: ['cafe', 'foodcourt', 'restaurant'],
  work: ['office', 'shop', 'mall', 'hotel', 'hospital', 'school'],
  school: ['school', 'playground', 'park'],
  lunch: ['foodcourt', 'restaurant', 'cafe'],
  walk: ['park', 'plaza', 'beach', 'playground', 'attraction'],
  outing: ['park', 'beach', 'attraction', 'zoo', 'museum', 'plaza', 'mall'],
  dinner: ['restaurant', 'foodcourt', 'nightlife'],
  night: ['nightlife', 'park', 'plaza', 'cafe'],
};

const PLANS: Record<'adult' | 'kid', Record<'weekday' | 'weekend', [number, StopKind][]>> = {
  adult: {
    weekday: [[7.5, 'breakfast'], [9, 'work'], [12.5, 'lunch'], [13.5, 'work'], [18, 'walk'], [19.75, 'dinner'], [22, 'home']],
    weekend: [[9, 'breakfast'], [10.5, 'outing'], [13, 'lunch'], [15, 'outing'], [18.5, 'dinner'], [20.5, 'night'], [23, 'home']],
  },
  kid: {
    weekday: [[8, 'school'], [15, 'walk'], [18, 'home']],
    weekend: [[9.5, 'outing'], [12.5, 'lunch'], [14.5, 'outing'], [18, 'home']],
  },
};

/** A routine from the real places around `near` (the nearest suitable one, with a little variety). */
export function makeRoutine(places: readonly Place[], near: LngLat, kid: boolean, seed: string): { weekday: Stop[]; weekend: Stop[] } {
  const pick = (kind: StopKind, i: number, avoid: Set<Place>): Stop['place'] => {
    if (kind === 'home') return null;
    const options = places
      .filter((p) => CATS[kind].includes(p.category) && !p.event && !avoid.has(p))
      .map((p) => ({ p, d: metres(p, near) * (p.name ? 1 : 1.6) }))
      .filter((x) => x.d < 600)
      .sort((a, b) => a.d - b.d)
      .slice(0, 4);
    if (!options.length) return null;
    const p = options[Math.floor(hashOf(`${seed}:${kind}:${i}`) * options.length)].p;
    avoid.add(p);
    return { lng: p.lng, lat: p.lat, name: p.name, category: p.category };
  };
  const plan = PLANS[kid ? 'kid' : 'adult'];
  const build = (stops: [number, StopKind][], tag: string) => {
    const used = new Set<Place>();
    const work: Record<string, Stop['place']> = {};
    return stops.map(([at, kind], i): Stop => {
      // The same workplace morning and afternoon.
      const place = kind === 'work' ? (work.w ??= pick(kind, 0, used)) : pick(kind, i + (tag === 'weekend' ? 50 : 0), used);
      return { at, kind: place || kind === 'home' ? kind : 'home', place };
    });
  };
  return { weekday: build(plan.weekday, 'weekday'), weekend: build(plan.weekend, 'weekend') };
}

/** Where they are by their routine at this local hour and weekday (before the first stop: home). */
export function stopAt(r: Pick<ResidentSpec, 'weekday' | 'weekend'>, hour: number, weekday: number): Stop {
  const stops = weekday === 0 || weekday === 6 ? r.weekend : r.weekday;
  let current: Stop = { at: 0, kind: 'home', place: null };
  for (const s of stops) if (hour >= s.at) current = s;
  return current;
}

/** The place in today's list nearest a stop (the map can shift a little between visits). */
export function matchPlace(places: readonly Place[], stop: Stop): number {
  if (!stop.place) return -1;
  let best = -1;
  let bd = 60;
  places.forEach((p, i) => {
    if (p.event) return;
    const d = metres(p, stop.place!) + (p.category === stop.place!.category ? 0 : 25);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

/* ---------- the diary ---------- */

const FOOD: Record<ThemeId, { breakfast: string; lunch: string[] }> = {
  singapore: { breakfast: 'Kaya toast and kopi', lunch: ['Chicken rice', 'Laksa', 'Char kway teow', 'Nasi lemak'] },
  tokyo: { breakfast: 'A morning set and coffee', lunch: ['Ramen', 'A bento', 'Soba', 'Curry rice'] },
  sydney: { breakfast: 'A flat white and avo toast', lunch: ['A meat pie', 'Fish and chips', 'A poke bowl', 'A sandwich in the sun'] },
  newyork: { breakfast: 'A bagel and coffee', lunch: ['A slice', 'A deli sandwich', 'Dumplings', 'A hot dog from a cart'] },
  shanghai: { breakfast: 'Jianbing and soy milk', lunch: ['Xiaolongbao', 'Noodles', 'Shengjian bao', 'A rice bowl'] },
};

const LITTLE_THINGS = [
  'Waved at the busker',
  'Bought flowers on the way home',
  'Fed a stray cat',
  'Found a coin on the pavement',
  'Chatted with a neighbour for far too long',
  'Stopped to watch the boats',
  'Took a photo of the sunset',
  'Helped someone with directions',
  'Tried a new snack',
  'Hummed a song all afternoon',
];

const at = (place: Stop['place']) => (place?.name ? ` at ${place.name}` : '');
const inPlace = (place: Stop['place'], fallback: string) => (place?.name ? place.name : fallback);

function line(r: ResidentSpec, s: Stop, day: string, petName?: string): string {
  const seed = `${r.name}:${day}:${s.at}`;
  const food = FOOD[r.city];
  const p = s.place;
  switch (s.kind) {
    case 'breakfast':
      return `${food.breakfast}${at(p)}.`;
    case 'work':
      return s.at < 12 ? (p?.category === 'shop' || p?.category === 'mall' ? `Opened up the shop${at(p)}.` : `Off to work${at(p)}.`) : 'Back to work for the afternoon.';
    case 'school':
      return 'School: spelling test, then painting.';
    case 'lunch':
      return `${food.lunch[Math.floor(hashOf(seed) * food.lunch.length)]} for lunch${at(p)}.`;
    case 'walk':
      if (p?.category === 'beach') return `Watched the waves at ${inPlace(p, 'the beach')}.`;
      if (p?.category === 'plaza') return 'Joined the dancing in the square.';
      if (p?.category === 'playground') return 'The swings, then the slide, then the swings again.';
      return `A walk in ${inPlace(p, 'the park')}${petName ? ` with ${petName}` : ''}.`;
    case 'outing':
      return p?.category === 'zoo' ? 'Said hello to the animals.' : p?.category === 'mall' || p?.category === 'shop' ? `Window shopping${at(p)}.` : `An afternoon out${p?.name ? ` at ${p.name}` : ''}${petName ? ` with ${petName}` : ''}.`;
    case 'dinner':
      return p?.category === 'nightlife' ? `Drinks and snacks with friends${at(p)}.` : `Dinner${at(p)}.`;
    case 'night':
      return p?.category === 'nightlife' ? `Out late${at(p)}.` : `An evening stroll${p?.name ? ` by ${p.name}` : ''}.`;
    case 'home':
      return 'Home, and lights out.';
  }
}

export interface DiaryEntry {
  /** Local day (YYYY-MM-DD) and time ("7:30 am"). */
  day: string;
  time: string;
  text: string;
}

const clock = (h: number) => {
  const hh = Math.floor(h) % 24;
  const mm = String(Math.round((h - Math.floor(h)) * 60)).padStart(2, '0');
  return `${((hh + 11) % 12) + 1}:${mm} ${hh < 12 ? 'am' : 'pm'}`;
};

/**
 * What they did between two moments (ms since epoch), in their own local time
 * (`utcOffset` seconds): up to the last three days, oldest first.
 */
export function diary(r: ResidentSpec, fromMs: number, toMs: number, utcOffset: number, petName?: string): DiaryEntry[] {
  const out: DiaryEntry[] = [];
  const start = Math.max(fromMs, toMs - 3 * 86_400_000);
  const local = (ms: number) => new Date(ms + utcOffset * 1000);
  const first = local(start);
  const dayStart = Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate());
  for (let d = dayStart; d <= toMs + utcOffset * 1000; d += 86_400_000) {
    const date = new Date(d);
    const day = date.toISOString().slice(0, 10);
    const weekday = date.getUTCDay();
    const stops = weekday === 0 || weekday === 6 ? r.weekend : r.weekday;
    const extra = 10 + hashOf(`${r.name}:${day}:extra`) * 9;
    const items: [number, string][] = stops.map((s) => [s.at, line(r, s, day, r.pet ? petName : undefined)]);
    items.push([extra, `${LITTLE_THINGS[Math.floor(hashOf(`${r.name}:${day}:thing`) * LITTLE_THINGS.length)]}.`]);
    items.sort((a, b) => a[0] - b[0]);
    for (const [h, text] of items) {
      const ms = d + h * 3_600_000 - utcOffset * 1000;
      if (ms > start && ms <= toMs) out.push({ day, time: clock(h), text });
    }
  }
  return out;
}
