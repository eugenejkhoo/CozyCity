/**
 * Seasons and festivals by the real date where you're looking: cherry
 * blossom in Ueno in spring, jacarandas in Sydney in late spring, golden
 * plane trees in Shanghai in autumn, lanterns for Lunar New Year and
 * Mid-Autumn, Deepavali lights in Little India, Christmas lights in New York.
 *
 * Dates are passed as a Date whose UTC fields hold the local calendar date.
 */
import type { Area, ThemeId } from '../cities.ts';

export type TreeLook = 'green' | 'sakura' | 'autumn' | 'bare' | 'jacaranda';

export type Lights = 'red-lanterns' | 'festival-lanterns' | 'gold-arches' | 'warm-strings' | 'blue-strings';

export interface Festival {
  id: 'lunar-new-year' | 'mid-autumn' | 'deepavali' | 'christmas' | 'illumination' | 'lanterns';
  name: string;
  lights: Lights;
  /** How many streets get decorated, 0 … 1. */
  density: number;
}

/** Festival days by year (lunar and lunisolar festivals move each year). */
const DATES: Record<'lunar-new-year' | 'mid-autumn' | 'deepavali', string[]> = {
  'lunar-new-year': ['2026-02-17', '2027-02-06', '2028-01-26'],
  'mid-autumn': ['2026-09-25', '2027-09-15', '2028-10-03'],
  // Singapore's gazetted dates; later years to be added when announced.
  deepavali: ['2026-11-08', '2027-10-28'],
};

const DAY = 86_400_000;
const dayOf = (d: Date) => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** Days from the nearest listed date of a festival to `date` (negative: before it), or null if none is near. */
function daysFrom(id: keyof typeof DATES, date: Date): number | null {
  const today = dayOf(date);
  let best: number | null = null;
  for (const s of DATES[id]) {
    const diff = (today - Date.parse(`${s}T00:00:00Z`)) / DAY;
    if (best === null || Math.abs(diff) < Math.abs(best)) best = diff;
  }
  return best !== null && Math.abs(best) < 120 ? best : null;
}

/** Month and day as a number like 1125 for 25 November, for simple seasonal ranges. */
const md = (d: Date) => (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
const between = (x: number, from: number, to: number) => (from <= to ? x >= from && x <= to : x >= from || x <= to);

/** What the trees look like today. Singapore is evergreen; the rest follow their seasons. */
export function treeLook(theme: ThemeId, date: Date): TreeLook {
  const x = md(date);
  switch (theme) {
    case 'tokyo':
      if (between(x, 322, 408)) return 'sakura';
      if (between(x, 1115, 1210)) return 'autumn';
      if (between(x, 1211, 228)) return 'bare';
      return 'green';
    case 'newyork':
      if (between(x, 1010, 1120)) return 'autumn';
      if (between(x, 1121, 331)) return 'bare';
      return 'green';
    case 'shanghai':
      if (between(x, 1105, 1210)) return 'autumn';
      if (between(x, 1211, 310)) return 'bare';
      return 'green';
    case 'sydney':
      return between(x, 1015, 1130) ? 'jacaranda' : 'green';
    default:
      return 'green';
  }
}

/** Festivals lighting up this neighbourhood today, most important first. */
export function festivals(theme: ThemeId, area: Pick<Area, 'tags'>, date: Date): Festival[] {
  const out: Festival[] = [];
  const x = md(date);
  const chinese = area.tags.includes('chinatown') || theme === 'shanghai';

  const lny = daysFrom('lunar-new-year', date);
  if (chinese && lny !== null && lny >= -24 && lny <= 15) out.push({ id: 'lunar-new-year', name: 'Lunar New Year', lights: 'red-lanterns', density: 0.9 });

  const moon = daysFrom('mid-autumn', date);
  if (area.tags.includes('chinatown') && moon !== null && moon >= -21 && moon <= 3) {
    out.push({ id: 'mid-autumn', name: 'Mid-Autumn Festival', lights: 'festival-lanterns', density: 0.7 });
  }

  const deepavali = daysFrom('deepavali', date);
  if (area.tags.includes('little-india') && deepavali !== null && deepavali >= -35 && deepavali <= 21) {
    out.push({ id: 'deepavali', name: 'Deepavali', lights: 'gold-arches', density: 0.8 });
  }

  // Christmas lights where they're a big part of the season (and along the Bund).
  const christmas = theme === 'newyork' || theme === 'sydney' || (theme === 'shanghai' && area.tags.includes('river'));
  if (christmas && between(x, 1125, 106)) {
    out.push({ id: 'christmas', name: 'Christmas lights', lights: 'warm-strings', density: 0.45 });
  }
  if (theme === 'tokyo' && area.tags.includes('bright-lights') && between(x, 1110, 1225)) {
    out.push({ id: 'illumination', name: 'Winter illuminations', lights: 'blue-strings', density: 0.6 });
  }

  // Lantern streets that are hung all year round.
  if (area.tags.includes('lanterns') && !out.some((f) => f.lights === 'red-lanterns')) {
    out.push({ id: 'lanterns', name: 'Lantern streets', lights: 'red-lanterns', density: 0.22 });
  }
  return out;
}
