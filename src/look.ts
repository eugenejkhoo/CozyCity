/**
 * Which look the town is drawn in. "classic" is the pastel toy town; "model"
 * is the new look being tried out: an architect's model in card and wood,
 * lit by a real sun with shadows, larger painted townsfolk, and a café
 * window seat. Chosen with ?look=model (or ?look=classic) in the address and
 * remembered on this device, so it can be lived with for a few days.
 */
import type { ThemeId } from './cities.ts';

export type LookId = 'classic' | 'model';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

/** The look asked for in the address wins (and is remembered); otherwise the one remembered on this device. */
export function readLook(search: string, store: Store | null): LookId {
  const asked = new URLSearchParams(search).get('look');
  try {
    if (asked === 'model' || asked === 'classic') {
      if (asked === 'model') store?.setItem('cozy-look', asked);
      else store?.removeItem('cozy-look');
      return asked;
    }
    return store?.getItem('cozy-look') === 'model' ? 'model' : 'classic';
  } catch {
    // Storage can be blocked (private windows, strict settings): go by the address alone.
    return asked === 'model' ? 'model' : 'classic';
  }
}

function deviceStore(): Store | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

export const LOOK: LookId = typeof location === 'undefined' ? 'classic' : readLook(location.search, deviceStore());
export const MODEL = LOOK === 'model';

/**
 * A building's height on the model: built floor by floor (3 m), so a row of
 * shophouses or townhouses a little apart in height lines up as one row.
 * Only kiosk-sized footprints (under 60 m²) stay lower than 9 m.
 */
export const modelHeight = (h: number, footprint = Infinity) => Math.round(Math.max(footprint < 60 ? 6 : 9, Math.min(h, 90) * 0.8) / 3) * 3;

/** Townsfolk are drawn larger than true scale, as real model figures are. */
export const FOLK_BOOST = MODEL ? 1.55 : 1;

/**
 * Each city's model materials. Walls are card in a few close shades (one per
 * building, picked by its seed), keeping a little of the building's own
 * colour so brick still reads as brick. Roofs are a touch lighter, like the
 * top of a card block.
 */
export interface Materials {
  /** Card shades for walls. */
  walls: string[];
  /** How much of each building's own colour survives (0 … 1). */
  keep: number;
  /** Roof card shades. */
  roofs: string[];
  /** Shopfront band tint (the texture keeps its glass and awnings). */
  shop: string;
  /** Flocked tree colours (canopies), replacing the bright greens. */
  trees: string[];
}

export const MATERIALS: Record<ThemeId, Materials> = {
  // Painted shophouse card: chalky versions of the shophouse colours.
  singapore: { walls: ['#f4efe6', '#efe6d6', '#f2ebe3', '#e9e5dc'], keep: 0.3, roofs: ['#efe9e0', '#e6ddd1', '#dcc7b6'], shop: '#f2ebe0', trees: ['#9fb38a', '#8fa77d', '#a9b98f'] },
  // Pale plaster and dark timber.
  tokyo: { walls: ['#f2eee6', '#e9e3d8', '#c9b7a2', '#a88f78'], keep: 0.15, roofs: ['#9a979b', '#b2afb3', '#ece7df'], shop: '#efe6d8', trees: ['#98ae86', '#8aa17a', '#a5b78f'] },
  // Sandstone, cream weatherboard and terracotta.
  sydney: { walls: ['#f3ede2', '#ebdfc8', '#f2ece5', '#e4d5bd'], keep: 0.2, roofs: ['#ebe4d9', '#dcc3b0', '#ccc7c0'], shop: '#f1e8da', trees: ['#a1b28a', '#93a67e', '#b0bb94'] },
  // Brick-printed card: a few warm brick blocks among pale ones.
  newyork: { walls: ['#f3eee6', '#ede5d9', '#dfc3b3', '#e7dfd4'], keep: 0.18, roofs: ['#ece7df', '#e2dbd1', '#d6cec4'], shop: '#efe6d8', trees: ['#a3b58a', '#94a87e', '#b2bd95'] },
  // Shikumen grey brick and warm plaster.
  shanghai: { walls: ['#f1ece4', '#e4dfd7', '#d9d4cd', '#ebe0d2'], keep: 0.2, roofs: ['#cbc6c1', '#e0dad2', '#bfb2a6'], shop: '#efe6d8', trees: ['#9db089', '#8fa37c', '#abb994'] },
};

/** Ground colours for the model: card ground, paper roads, painted parks and water, a wooden table. */
export const MODEL_GROUND = {
  land: ['#ebe2d2', '#ecd9c8', '#2a2532'],
  residential: ['#e9dfcd', '#e9d4c3', '#2c2734'],
  park: ['#a7b78c', '#a9ae86', '#2c3d34'],
  wood: ['#9aae84', '#9ea67f', '#283a31'],
  water: ['#a9c4c7', '#b1b6c6', '#1f2f45'],
  roadMinor: ['#f6f1e8', '#f4e6da', '#3b3747'],
  roadMajor: ['#f7f2ea', '#f5e8dc', '#403b4c'],
  roadMotorway: ['#f2ebe0', '#efe0d2', '#433e50'],
  roadCasing: ['#d7cbb9', '#d2bfae', '#221f2b'],
  path: ['#efe6d8', '#ead9c9', '#3a3546'],
  rail: ['#cfc3b2', '#c9b6a6', '#4a4356'],
  table: ['#8a6a50', '#7e5f4a', '#2a2026'],
} as const;
