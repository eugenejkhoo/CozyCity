/**
 * What each building looks like, miniature-model style: a facade (glass
 * curtain wall, brick walk-up, shuttered shophouse, tiled concrete, shikumen
 * brick, sandstone, plain render or a concrete tower), a wall colour, a roof
 * colour, and whether it has shops at street level.
 *
 * The map knows the real colour or material of some buildings (mostly glass
 * towers and brick); those come first. The rest are styled by height, what
 * they're used for and the city, so a New York block reads as brick
 * walk-ups and a Singapore street as rows of shophouses. Colours stay soft:
 * real colours are nudged towards the city's pastels.
 */
import type { Building } from '../area/data.ts';
import type { Area } from '../cities.ts';
import type { Use } from '../life/windows.ts';
import { mix } from '../palette.ts';
import type { Theme } from './themes.ts';

export type Facade = 'glass' | 'brick' | 'shophouse' | 'tiled' | 'shikumen' | 'sandstone' | 'rendered' | 'concrete';

export const FACADES: Facade[] = ['glass', 'brick', 'shophouse', 'tiled', 'shikumen', 'sandstone', 'rendered', 'concrete'];

export interface FacadeChoice {
  facade: Facade;
  /** Wall colour (multiplies the facade texture). */
  colour: string;
  roof: string;
  /** Shopfronts and awnings at street level. */
  shopfront: boolean;
}

/** Soft versions of the colour names OpenStreetMap uses. */
const NAMED: Record<string, string> = {
  white: '#f6f3ee',
  grey: '#c9c6cc',
  gray: '#c9c6cc',
  silver: '#d3d7de',
  black: '#7a7684',
  beige: '#eadfc6',
  brown: '#b48c70',
  red: '#e09a8e',
  yellow: '#f6dc96',
  orange: '#f2b98c',
  green: '#b9d9b3',
  blue: '#a9c3e0',
  pink: '#f4c3cf',
  cream: '#f5ecd2',
};

const hex = (c: string) => {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const near = (a: string, b: string, tolerance: number) => {
  const [r1, g1, b1] = hex(a);
  const [r2, g2, b2] = hex(b);
  return Math.hypot(r1 - r2, g1 - g2, b1 - b2) < tolerance;
};

/** The map's colour for a building as a soft hex colour, or null. */
export function realColour(raw: string | undefined): string | null {
  if (!raw) return null;
  const c = raw.trim().toLowerCase();
  if (NAMED[c]) return NAMED[c];
  if (/^#[0-9a-f]{6}$/.test(c)) return c;
  if (/^#[0-9a-f]{3}$/.test(c)) return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  return null;
}

/** OpenMapTiles writes building:material=glass as this blue, brick as these browns. */
const GLASS = '#5a81a0';
const BRICKS = ['#bd8161', '#9f8064', '#a98468', '#b48c70'];
const BRICK_TONES = ['#d9a08a', '#c98f7a', '#e0b199', '#cf9a85', '#e6bfa6'];
const GLASS_TONES = ['#bcd4ea', '#c7dcef', '#b4cde6', '#cfe3f1'];

/** A stable 0 … 1 per building. */
export function seedOf(b: Building): number {
  const [lng, lat] = b.ring[0];
  let h = Math.imul(Math.round(lng * 1e5) ^ Math.imul(Math.round(lat * 1e5), 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h ^ Math.round(b.height), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const pickOf = <T>(xs: T[], s: number) => xs[Math.floor(s * xs.length) % xs.length];

export function chooseFacade(b: Building, use: Use, theme: Theme, area: Pick<Area, 'tags' | 'id'>, raw?: string): FacadeChoice {
  const s = seedOf(b);
  const h = b.height;
  const pastel = pickOf(theme.buildings, s)[0];
  const lively = use === 'shop' || use === 'nightlife';
  const tower = h >= 45;
  const real = realColour(raw);

  // What the map knows comes first.
  if (real) {
    if (near(real, GLASS, 40)) return { facade: 'glass', colour: pickOf(GLASS_TONES, s), roof: '#c9ccd6', shopfront: lively };
    if (BRICKS.some((c) => near(real, c, 30))) return { facade: 'brick', colour: mix(real, '#f2c9b5', 0.45), roof: '#b8b2bd', shopfront: lively };
    return { facade: tower ? 'concrete' : 'rendered', colour: mix(real, pastel, 0.35), roof: '#d3d0d8', shopfront: lively };
  }

  // Towers: glass for offices, hotels and shops; concrete with balconies for homes.
  if (tower) {
    if (use === 'office' || use === 'hotel' || use === 'shop' || s < 0.4) return { facade: 'glass', colour: pickOf(GLASS_TONES, s * 7 % 1), roof: '#c9ccd6', shopfront: lively };
    return { facade: 'concrete', colour: mix(pastel, '#f3f1ee', 0.45), roof: '#d3d0d8', shopfront: lively };
  }

  switch (theme.id) {
    case 'singapore':
      // Rows of two- and three-storey shophouses with clay-tile roofs.
      if (h <= 16 && (area.tags.includes('chinatown') || area.tags.includes('little-india') || area.tags.includes('river')))
        return { facade: 'shophouse', colour: pastel, roof: '#d4917a', shopfront: true };
      return { facade: 'rendered', colour: pastel, roof: '#d3d0d8', shopfront: lively };
    case 'newyork':
      // Brick and brownstone walk-ups.
      return { facade: 'brick', colour: mix(pickOf(BRICK_TONES, s), pastel, 0.25), roof: '#b8b2bd', shopfront: lively || h <= 25 };
    case 'tokyo':
      // Tiled concrete with balconies.
      return { facade: 'tiled', colour: mix(pastel, '#f7f4ef', 0.35), roof: '#cfccd6', shopfront: lively };
    case 'shanghai':
      if (h <= 15 && (area.tags.includes('lanterns') || area.tags.includes('plane-trees') || area.tags.includes('chinatown')))
        return { facade: 'shikumen', colour: mix('#cfcac3', pastel, 0.25), roof: '#7f8494', shopfront: lively };
      return { facade: 'rendered', colour: pastel, roof: '#d3d0d8', shopfront: lively };
    case 'sydney':
      // Sandstone around the harbour; painted terraces and flats elsewhere.
      // Sandstone around the harbour (with clay or slate roofs), mixed with painted buildings.
      if (area.tags.includes('harbour') && h <= 30 && s < 0.65)
        return { facade: 'sandstone', colour: mix('#ecd3ae', pastel, 0.2), roof: s < 0.35 ? '#c98a73' : '#a9adb8', shopfront: lively };
      return { facade: 'rendered', colour: pastel, roof: h <= 12 ? '#c98a73' : '#c9c6cf', shopfront: lively };
  }
}
