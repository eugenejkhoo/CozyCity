/**
 * The strays of each neighbourhood, and how pets look: each stray belongs
 * to a place (a temple cat in Asakusa, a shop cat in Chinatown, a beach dog
 * at Bondi, a bodega cat in New York), with its own name, colour pattern
 * and a small trait. They're the same stray every time, so one you miss
 * today comes back another day.
 */
import type { ThemeId } from '../cities.ts';

export type PetKind = 'cat' | 'dog';

/** Where a stray likes to be: drawn from the real map around the neighbourhood. */
export type Haunt = 'temple' | 'shop' | 'hawker' | 'bodega' | 'beach' | 'park' | 'river' | 'station' | 'cafe' | 'lane';

export interface Pattern {
  id: string;
  name: string;
  kinds: PetKind[];
  /** Body, patches (saddle and a spot), points (ears and tail) and bib (chest and muzzle). */
  base: string;
  patch: string;
  points: string;
  bib: string;
  /** Rarer patterns are a supporter extra. */
  rare?: boolean;
}

export const PATTERNS: Pattern[] = [
  { id: 'ginger', name: 'ginger tabby', kinds: ['cat'], base: '#f2a65a', patch: '#d9823b', points: '#d9823b', bib: '#fbe6c8' },
  { id: 'calico', name: 'calico', kinds: ['cat'], base: '#fbf5ec', patch: '#f0a35e', points: '#4a4250', bib: '#ffffff' },
  { id: 'tuxedo', name: 'tuxedo', kinds: ['cat'], base: '#45414f', patch: '#45414f', points: '#3a3644', bib: '#fbf8f2' },
  { id: 'grey-tabby', name: 'grey tabby', kinds: ['cat'], base: '#b9b6c2', patch: '#8b8797', points: '#8b8797', bib: '#ecebf0' },
  { id: 'pointed', name: 'cream with dark points', kinds: ['cat'], base: '#f3e6d0', patch: '#eadabd', points: '#6b5145', bib: '#f8efe0' },
  { id: 'tortie', name: 'tortoiseshell', kinds: ['cat'], base: '#5e463f', patch: '#d98a45', points: '#45332e', bib: '#6a4f47' },
  { id: 'black', name: 'black', kinds: ['cat', 'dog'], base: '#3f3b47', patch: '#3f3b47', points: '#35313c', bib: '#4a4552' },
  { id: 'snow', name: 'white', kinds: ['cat', 'dog'], base: '#fbfaf7', patch: '#fbfaf7', points: '#f3dfe0', bib: '#ffffff' },
  { id: 'golden', name: 'golden', kinds: ['dog'], base: '#e9b96a', patch: '#dba552', points: '#cf9445', bib: '#f6dfae' },
  { id: 'tan-white', name: 'tan and white', kinds: ['dog'], base: '#fbf6ee', patch: '#d49a62', points: '#c48852', bib: '#ffffff' },
  { id: 'black-tan', name: 'black and tan', kinds: ['dog'], base: '#3f3b47', patch: '#3f3b47', points: '#3a3642', bib: '#c9874f' },
  { id: 'spotty', name: 'spotty', kinds: ['dog'], base: '#fbfaf7', patch: '#45414f', points: '#45414f', bib: '#ffffff' },
  { id: 'red', name: 'red with a cream bib', kinds: ['dog'], base: '#d9844a', patch: '#cf7840', points: '#c56f3a', bib: '#fbefdc' },
  { id: 'brindle', name: 'brindle', kinds: ['dog'], base: '#8a6a52', patch: '#5e4636', points: '#5e4636', bib: '#c9b19a' },
  // Rarer patterns (supporter extra).
  { id: 'blue-cream', name: 'blue-cream', kinds: ['cat'], base: '#a9abc4', patch: '#efcfae', points: '#9497b3', bib: '#e7e6f2', rare: true },
  { id: 'lilac-point', name: 'lilac point', kinds: ['cat'], base: '#f6efef', patch: '#efe4e6', points: '#b6a3c4', bib: '#fbf7f7', rare: true },
  { id: 'golden-calico', name: 'golden calico', kinds: ['cat'], base: '#fff4dc', patch: '#f3b64e', points: '#c88e3a', bib: '#ffffff', rare: true },
  { id: 'silver-spotted', name: 'silver spotted', kinds: ['dog'], base: '#dfe3ea', patch: '#8f98a8', points: '#8f98a8', bib: '#f6f8fb', rare: true },
  { id: 'apricot', name: 'apricot', kinds: ['dog'], base: '#f7c9a1', patch: '#f2b98c', points: '#e9a978', bib: '#fff1e3', rare: true },
];

export const patternOf = (id: string): Pattern => PATTERNS.find((p) => p.id === id) ?? PATTERNS[0];

export interface Stray {
  id: string;
  city: ThemeId;
  area: string;
  kind: PetKind;
  haunt: Haunt;
  /** "the temple cat", "a beach dog". */
  title: string;
  name: string;
  pattern: string;
  trait: string;
  /** Only met with the supporter extras. */
  rare?: boolean;
}

const NAMES: Record<ThemeId, string[]> = {
  singapore: ['Kopi', 'Kaya', 'Milo', 'Bubu', 'Peanut', 'Tau Huay', 'Ondeh', 'Ah Boy', 'Mochi', 'Pandan', 'Chendol', 'Satay'],
  tokyo: ['Mikan', 'Kinako', 'Tama', 'Sora', 'Momo', 'Azuki', 'Yuzu', 'Hana', 'Daifuku', 'Kuro', 'Taiyaki', 'Nori'],
  sydney: ['Biscuit', 'Wattle', 'Pippa', 'Banjo', 'Lamington', 'Skipper', 'Matilda', 'Vegemite', 'Pavlova', 'Dusty', 'Sandy', 'Tim Tam'],
  newyork: ['Bagel', 'Pretzel', 'Pickles', 'Lenny', 'Mabel', 'Ziggy', 'Knish', 'Bodie', 'Egg Cream', 'Frankie', 'Lox', 'Cookie'],
  shanghai: ['Xiaobao', 'Tangyuan', 'Doudou', 'Huahua', 'Mantou', 'Niunai', 'Xiaolongbao', 'Huangdou', 'Mimi', 'Youtiao', 'Shengjian', 'Zongzi'],
};

const TRAITS: Record<PetKind, string[]> = {
  cat: [
    'naps in the warmest doorway on the street',
    'greets every delivery bike',
    'is scared of pigeons, a little',
    'sleeps in shoeboxes',
    'purrs like a tiny engine',
    'watches the rain from the shopfront',
    'knows exactly when lunch is',
    'collects bottle caps',
    'sits on newspapers while you read them',
    'chirps at birds through the window',
    'likes to be where the sun is',
    'pretends not to know you, then follows you home',
  ],
  dog: [
    'wags at absolutely everyone',
    'carries a stick bigger than itself',
    'snores, loudly',
    'loves the smell of fresh bread',
    'waits by the door at the same time every day',
    'is very good at sitting',
    'chases leaves in autumn',
    'thinks every bench is a bed',
    'howls along with the street music',
    'sneezes when it is excited',
    'leans on your legs to say hello',
    'finds the one muddy puddle',
  ],
};

/** Who lives where: [kind, haunt, title] per neighbourhood. The last one with `rare` is met only with the supporter extras. */
const ROSTER: Record<string, [PetKind, Haunt, string, boolean?][]> = {
  chinatown: [['cat', 'shop', 'the shophouse cat'], ['cat', 'hawker', 'the hawker centre cat'], ['cat', 'temple', 'the temple cat'], ['cat', 'lane', 'the back-lane cat', true]],
  'clarke-quay': [['cat', 'river', 'the riverside cat'], ['cat', 'shop', 'the shop cat'], ['dog', 'river', 'a riverbank dog', true]],
  'little-india': [['cat', 'temple', 'the temple cat'], ['cat', 'hawker', 'the market cat'], ['cat', 'shop', 'the spice-shop cat', true]],
  zoo: [['cat', 'park', 'the car-park cat'], ['cat', 'park', 'a garden cat', true]],
  shibuya: [['dog', 'station', 'the dog who waits by the station'], ['cat', 'lane', 'the alley cat'], ['cat', 'shop', 'a record-shop cat', true]],
  asakusa: [['cat', 'temple', 'the temple cat'], ['cat', 'shop', 'the Nakamise shop cat'], ['cat', 'river', 'the riverside cat'], ['cat', 'temple', 'a shrine cat', true]],
  ueno: [['cat', 'park', 'a park cat'], ['cat', 'park', 'the pond cat'], ['dog', 'park', 'a park dog', true]],
  'circular-quay': [['dog', 'river', 'the wharf dog'], ['cat', 'shop', 'the corner-shop cat'], ['cat', 'lane', 'a laneway cat', true]],
  bondi: [['dog', 'beach', 'the beach dog'], ['dog', 'cafe', 'the café dog'], ['dog', 'beach', 'a surf dog', true]],
  newtown: [['cat', 'cafe', 'the bookshop cat'], ['dog', 'park', 'a park dog'], ['cat', 'lane', 'a laneway cat', true]],
  'west-village': [['cat', 'bodega', 'the bodega cat'], ['dog', 'park', 'a stoop dog'], ['cat', 'bodega', 'a deli cat', true]],
  'times-square': [['cat', 'bodega', 'the bodega cat'], ['cat', 'shop', 'a theatre cat', true]],
  dumbo: [['cat', 'bodega', 'the bodega cat'], ['dog', 'river', 'a waterfront dog'], ['cat', 'lane', 'a warehouse cat', true]],
  'the-bund': [['dog', 'river', 'a riverside dog'], ['cat', 'lane', 'the lane cat'], ['cat', 'shop', 'a hotel cat', true]],
  'yu-garden': [['cat', 'temple', 'the temple cat'], ['cat', 'shop', 'the teahouse cat'], ['cat', 'lane', 'a garden cat', true]],
  'french-concession': [['cat', 'lane', 'the lane cat'], ['dog', 'park', 'a plane-tree dog'], ['cat', 'cafe', 'a café cat', true]],
};

/** A small stable hash of a string, 0 … 1. */
export function hashOf(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

const pick = <T>(xs: T[], s: string) => xs[Math.floor(hashOf(s) * xs.length) % xs.length];

/** The strays of a neighbourhood (the same ones every time). */
export function straysFor(city: ThemeId, area: string): Stray[] {
  const roster = ROSTER[area] ?? [];
  const used = new Set<string>();
  return roster.map(([kind, haunt, title, rare], i) => {
    const id = `${area}-${i}`;
    // Names are unique within a city's neighbourhood.
    let name = pick(NAMES[city], `${id}:name`);
    for (let k = 1; used.has(name); k++) name = pick(NAMES[city], `${id}:name:${k}`);
    used.add(name);
    const patterns = PATTERNS.filter((p) => p.kinds.includes(kind) && !!p.rare === !!rare);
    return { id, city, area, kind, haunt, title, name, pattern: pick(patterns, `${id}:pattern`).id, trait: pick(TRAITS[kind], `${id}:trait`), ...(rare ? { rare } : {}) };
  });
}
