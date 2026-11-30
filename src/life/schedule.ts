/**
 * Typical busyness by local time for each kind of place, 0 (empty) … 1
 * (busiest). Hand-tuned from everyday patterns: the zoo is busy by day and
 * shut at night, bars fill after dark, offices peak on weekdays.
 */
import { OUTDOOR, type Category } from './places.ts';

/** [hour, level] points, linearly interpolated; hour 24 wraps to 0. */
export type Curve = [number, number][];

interface Profile {
  weekday: Curve;
  weekend: Curve;
  /** Late-night hours belong to the evening before (Friday night runs into Saturday 2 am). */
  lateNight?: boolean;
}

const PROFILES: Record<Category, Profile> = {
  nightlife: {
    weekday: [[0, 0.5], [2, 0.25], [3, 0.05], [5, 0], [17, 0], [18, 0.15], [20, 0.4], [22, 0.6], [24, 0.5]],
    weekend: [[0, 0.95], [2, 0.7], [3.5, 0.2], [5, 0], [17, 0], [18, 0.2], [20, 0.55], [22, 0.9], [23, 1], [24, 0.95]],
    lateNight: true,
  },
  restaurant: {
    weekday: [[0, 0], [10, 0], [11, 0.2], [12, 0.85], [13.5, 0.5], [15, 0.15], [18, 0.6], [19.5, 0.9], [21, 0.4], [23, 0], [24, 0]],
    weekend: [[0, 0], [10, 0.1], [12, 0.9], [14, 0.6], [16, 0.3], [18, 0.7], [19.5, 1], [21.5, 0.5], [23, 0], [24, 0]],
  },
  foodcourt: {
    weekday: [[0, 0], [6.5, 0], [7, 0.3], [8, 0.4], [11.5, 0.6], [12.5, 1], [14, 0.4], [17, 0.3], [19, 0.8], [21, 0.3], [22, 0], [24, 0]],
    weekend: [[0, 0], [7, 0.2], [9, 0.5], [12, 0.9], [14, 0.6], [17, 0.4], [19, 0.9], [21, 0.4], [22, 0], [24, 0]],
  },
  cafe: {
    weekday: [[0, 0], [7, 0.2], [8, 0.8], [10, 0.6], [12, 0.5], [15, 0.6], [18, 0.3], [20, 0], [24, 0]],
    weekend: [[0, 0], [8, 0.3], [10, 0.9], [13, 0.7], [16, 0.8], [19, 0.3], [21, 0], [24, 0]],
  },
  shop: {
    weekday: [[0, 0], [9.5, 0], [10, 0.3], [13, 0.5], [18, 0.6], [21, 0.4], [22, 0], [24, 0]],
    weekend: [[0, 0], [9.5, 0], [10, 0.4], [14, 0.9], [18, 0.8], [21.5, 0.4], [22, 0], [24, 0]],
  },
  mall: {
    weekday: [[0, 0], [9.5, 0], [10, 0.3], [12.5, 0.6], [15, 0.4], [19, 0.8], [21.5, 0.4], [22.5, 0], [24, 0]],
    weekend: [[0, 0], [9.5, 0], [10, 0.4], [13, 0.9], [16, 1], [20, 0.8], [22, 0.3], [22.5, 0], [24, 0]],
  },
  office: {
    weekday: [[0, 0], [7, 0.05], [8.5, 0.9], [12, 0.7], [13, 0.9], [17.5, 0.8], [19, 0.3], [21, 0.05], [24, 0]],
    weekend: [[0, 0], [10, 0.05], [15, 0.08], [18, 0], [24, 0]],
  },
  attraction: {
    weekday: [[0, 0], [8.5, 0], [9, 0.3], [11, 0.6], [15, 0.7], [18, 0.4], [21, 0.15], [22, 0], [24, 0]],
    weekend: [[0, 0], [8.5, 0], [9, 0.4], [11, 0.9], [15, 1], [18, 0.6], [21, 0.25], [22, 0], [24, 0]],
  },
  zoo: {
    weekday: [[0, 0], [8.25, 0], [8.5, 0.3], [10, 0.6], [13, 0.7], [16, 0.5], [17.5, 0.2], [18, 0], [24, 0]],
    weekend: [[0, 0], [8.25, 0], [8.5, 0.4], [10, 0.9], [13, 1], [16, 0.8], [17.5, 0.3], [18, 0], [24, 0]],
  },
  museum: {
    weekday: [[0, 0], [9.5, 0], [10, 0.3], [14, 0.6], [17, 0.4], [18, 0], [24, 0]],
    weekend: [[0, 0], [9.5, 0], [10, 0.5], [14, 0.9], [17, 0.6], [18, 0], [24, 0]],
  },
  park: {
    weekday: [[0, 0.02], [5.5, 0.02], [6.5, 0.5], [8, 0.4], [11, 0.2], [16, 0.3], [18, 0.7], [20, 0.4], [22, 0.05], [24, 0.02]],
    weekend: [[0, 0.02], [6, 0.05], [7, 0.6], [10, 0.8], [13, 0.5], [16, 0.8], [18.5, 0.7], [21, 0.15], [24, 0.02]],
  },
  playground: {
    weekday: [[0, 0], [7, 0], [9, 0.2], [12, 0.1], [16, 0.6], [18, 0.8], [19.5, 0.2], [20.5, 0], [24, 0]],
    weekend: [[0, 0], [7.5, 0], [9, 0.7], [12, 0.4], [16, 0.9], [19, 0.3], [20.5, 0], [24, 0]],
  },
  school: {
    weekday: [[0, 0], [6.5, 0], [7.25, 0.9], [8, 0.4], [13, 0.3], [14.5, 0.8], [16, 0.2], [18, 0], [24, 0]],
    weekend: [[0, 0], [24, 0]],
  },
  transit: {
    weekday: [[0, 0.05], [5.5, 0.05], [6.5, 0.4], [8, 1], [9.5, 0.4], [12, 0.35], [17, 0.6], [18.5, 1], [20, 0.5], [23.5, 0.2], [24, 0.05]],
    weekend: [[0, 0.05], [6, 0.05], [9, 0.3], [12, 0.6], [16, 0.6], [20, 0.5], [23.5, 0.2], [24, 0.05]],
  },
  worship: {
    weekday: [[0, 0], [7, 0.05], [12, 0.1], [19, 0.15], [21, 0], [24, 0]],
    weekend: [[0, 0], [7, 0.1], [9, 0.8], [12, 0.5], [14, 0.1], [18, 0.3], [20, 0], [24, 0]],
  },
  hotel: {
    weekday: [[0, 0.1], [7, 0.4], [9, 0.3], [12, 0.15], [18, 0.4], [22, 0.3], [24, 0.1]],
    weekend: [[0, 0.15], [8, 0.4], [11, 0.4], [15, 0.3], [19, 0.5], [23, 0.3], [24, 0.15]],
  },
  hospital: {
    weekday: [[0, 0.1], [8, 0.5], [12, 0.6], [17, 0.5], [21, 0.2], [24, 0.1]],
    weekend: [[0, 0.1], [9, 0.4], [17, 0.4], [21, 0.15], [24, 0.1]],
  },
  parking: { weekday: [[0, 0], [24, 0]], weekend: [[0, 0], [24, 0]] },
  beach: {
    weekday: [[0, 0], [5.5, 0], [6.5, 0.3], [8, 0.35], [11, 0.5], [14, 0.7], [17, 0.6], [19, 0.15], [20.5, 0], [24, 0]],
    weekend: [[0, 0], [5.5, 0], [6.5, 0.4], [9, 0.6], [12, 1], [15, 1], [18, 0.6], [19.5, 0.15], [20.5, 0], [24, 0]],
  },
  // Tai chi at dawn, square dancing after dinner.
  plaza: {
    weekday: [[0, 0], [5.75, 0], [6.5, 0.8], [8, 0.6], [9, 0], [18.5, 0], [19.25, 1], [21, 0.8], [21.75, 0], [24, 0]],
    weekend: [[0, 0], [5.75, 0], [6.5, 0.9], [8.5, 0.6], [9.5, 0], [18.5, 0], [19.25, 1], [21, 0.9], [22, 0], [24, 0]],
  },
};

export function sample(curve: Curve, hour: number): number {
  for (let i = 1; i < curve.length; i++) {
    const [h1, v1] = curve[i];
    const [h0, v0] = curve[i - 1];
    if (hour <= h1) return h1 === h0 ? v1 : v0 + ((v1 - v0) * (hour - h0)) / (h1 - h0);
  }
  return curve[curve.length - 1][1];
}

/** Saturday and Sunday count as weekend; Friday night (into Saturday early hours) too. */
const isWeekend = (weekday: number) => weekday === 0 || weekday === 6;

export interface Moment {
  /** Local hour, 0 … 24 (fractional). */
  hour: number;
  /** Local weekday, 0 Sunday … 6 Saturday. */
  weekday: number;
  /** 0 … 1 rain or snow intensity. */
  wet: number;
}

/** How busy a kind of place typically is at this moment, 0 … 1. */
export function activity(category: Category, m: Moment): number {
  const p = PROFILES[category];
  let day = m.weekday;
  // After midnight, nightlife still runs on the previous evening's crowd (Fri night → Sat 2 am).
  if (p.lateNight && m.hour < 5) day = (day + 6) % 7;
  const weekend = isWeekend(day) || (p.lateNight && day === 5);
  let level = sample(weekend ? p.weekend : p.weekday, ((m.hour % 24) + 24) % 24);
  if (OUTDOOR.has(category)) level *= 1 - 0.75 * m.wet;
  else if (category === 'nightlife') level *= 1 - 0.2 * m.wet;
  return Math.max(0, Math.min(1, level));
}

/** Overall road traffic by local time, 0 … 1: rush hours, quiet small hours. */
export function traffic(m: Moment): number {
  const weekday: Curve = [[0, 0.25], [3, 0.1], [5, 0.15], [7, 0.85], [8.5, 1], [10, 0.65], [12.5, 0.7], [15, 0.65], [17.5, 1], [19.5, 0.75], [22, 0.45], [24, 0.25]];
  const weekend: Curve = [[0, 0.35], [3, 0.12], [6, 0.12], [9, 0.45], [12, 0.75], [16, 0.75], [19, 0.7], [22, 0.5], [24, 0.35]];
  return sample(isWeekend(m.weekday) ? weekend : weekday, ((m.hour % 24) + 24) % 24) * (1 - 0.15 * m.wet);
}

/** People out strolling between places: fewer late at night and in rain. */
export function streetLife(m: Moment): number {
  const c: Curve = [[0, 0.15], [3, 0.05], [6, 0.15], [8, 0.6], [12, 0.8], [15, 0.7], [18, 1], [21, 0.7], [24, 0.15]];
  return sample(c, ((m.hour % 24) + 24) % 24) * (1 - 0.6 * m.wet);
}
