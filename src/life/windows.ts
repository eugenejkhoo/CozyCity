/**
 * Lit windows at night, by what each building is used for: homes glow in
 * the evening and dim after midnight, offices light up on weekday working
 * hours and go dark late, bars and restaurants stay lit while open, and the
 * zoo, museums and schools are dark once they close.
 */
import type { Category, Place } from './places.ts';
import { sample, type Curve, type Moment } from './schedule.ts';

export type Use = 'home' | 'office' | 'shop' | 'nightlife' | 'hotel' | 'civic' | 'hospital';

const USE_OF: Partial<Record<Category, Use>> = {
  nightlife: 'nightlife',
  restaurant: 'shop',
  foodcourt: 'shop',
  cafe: 'shop',
  shop: 'shop',
  mall: 'shop',
  office: 'office',
  hotel: 'hotel',
  zoo: 'civic',
  attraction: 'civic',
  museum: 'civic',
  school: 'civic',
  worship: 'civic',
  transit: 'civic',
  hospital: 'hospital',
};

/** When a building has several kinds of place, the liveliest decides. */
const PRIORITY: Use[] = ['nightlife', 'shop', 'hotel', 'office', 'hospital', 'civic', 'home'];

/** Share of windows lit by hour. */
const LIT: Record<Use, { weekday: Curve; weekend: Curve }> = {
  home: {
    weekday: [[0, 0.3], [1, 0.15], [5, 0.05], [6.5, 0.3], [8.5, 0.15], [17, 0.15], [18.5, 0.55], [21, 0.75], [23, 0.5], [24, 0.3]],
    weekend: [[0, 0.4], [2, 0.2], [5, 0.05], [8, 0.3], [17, 0.2], [18.5, 0.6], [21.5, 0.75], [24, 0.4]],
  },
  office: {
    weekday: [[0, 0.03], [6, 0.03], [7.5, 0.2], [8.5, 0.65], [18, 0.6], [19.5, 0.35], [21, 0.15], [23, 0.05], [24, 0.03]],
    weekend: [[0, 0.02], [24, 0.04]],
  },
  shop: {
    weekday: [[0, 0.05], [9, 0.05], [10, 0.55], [21, 0.6], [22.5, 0.1], [24, 0.05]],
    weekend: [[0, 0.05], [9, 0.05], [10, 0.6], [22, 0.6], [23, 0.1], [24, 0.05]],
  },
  nightlife: {
    weekday: [[0, 0.6], [2.5, 0.3], [4, 0.05], [17, 0.05], [19, 0.5], [22, 0.85], [24, 0.6]],
    weekend: [[0, 0.85], [3.5, 0.4], [5, 0.05], [17, 0.05], [19, 0.6], [22, 0.95], [24, 0.85]],
  },
  hotel: {
    weekday: [[0, 0.3], [2, 0.15], [6, 0.15], [7.5, 0.4], [9, 0.2], [18, 0.4], [21, 0.65], [24, 0.3]],
    weekend: [[0, 0.35], [2, 0.2], [7, 0.15], [9, 0.3], [18, 0.45], [21, 0.7], [24, 0.35]],
  },
  civic: {
    weekday: [[0, 0], [8, 0], [9, 0.4], [17, 0.4], [18.5, 0], [24, 0]],
    weekend: [[0, 0], [9, 0], [10, 0.3], [17, 0.3], [18.5, 0], [24, 0]],
  },
  hospital: { weekday: [[0, 0.45], [24, 0.45]], weekend: [[0, 0.45], [24, 0.45]] },
};

/** What each building is used for, from the places inside it (`which` finds a place's building). */
export function buildingUses(count: number, places: Place[], which: (lng: number, lat: number) => number): Use[] {
  const uses: Use[] = new Array(count).fill('home');
  for (const p of places) {
    const use = USE_OF[p.category];
    if (!use) continue;
    const i = which(p.lng, p.lat);
    if (i >= 0 && PRIORITY.indexOf(use) < PRIORITY.indexOf(uses[i])) uses[i] = use;
  }
  return uses;
}

/** A stable −0.5 … 0.5 per building, so neighbours don't all switch on together. */
const jitter = (i: number) => {
  let h = Math.imul(i ^ 0x2c1b3c6d, 0x297a2d39);
  h ^= h >>> 15;
  return ((h >>> 0) % 1000) / 1000 - 0.5;
};

/** Window light level per building, 0 … levels-1. */
export function windowLevels(uses: Use[], m: Moment, levels = 5): Uint8Array {
  const weekend = m.weekday === 0 || m.weekday === 6;
  const hour = ((m.hour % 24) + 24) % 24;
  const share = new Map<Use, number>();
  const out = new Uint8Array(uses.length);
  uses.forEach((u, i) => {
    let s = share.get(u);
    if (s === undefined) {
      s = sample(weekend ? LIT[u].weekend : LIT[u].weekday, hour);
      share.set(u, s);
    }
    // Closed is closed: dark buildings stay dark whatever the jitter.
    out[i] = s < 0.05 ? 0 : Math.max(0, Math.min(levels - 1, Math.round(s * (levels - 1) + jitter(i) * 1.6)));
  });
  return out;
}

/**
 * Share of each building's windows that are lit (0 … 1). Neighbours differ a
 * little, and closed is closed: a building that's dark stays dark.
 */
export function windowShare(uses: Use[], m: Moment): Float32Array {
  const weekend = m.weekday === 0 || m.weekday === 6;
  const hour = ((m.hour % 24) + 24) % 24;
  const share = new Map<Use, number>();
  const out = new Float32Array(uses.length);
  uses.forEach((u, i) => {
    let s = share.get(u);
    if (s === undefined) {
      s = sample(weekend ? LIT[u].weekend : LIT[u].weekday, hour);
      share.set(u, s);
    }
    out[i] = s < 0.05 ? 0 : Math.min(0.95, s * (0.7 + (jitter(i) + 0.5) * 0.6));
  });
  return out;
}
