/**
 * Little notes about what's happening: the morning commute, the lunch rush,
 * the zoo closing, bars filling up, rain starting, a festival, fireworks
 * soon. Each fires once when its moment comes (as the clock passes it, not
 * when you jump straight to a time), at most one note every so often, and
 * never twice in a day.
 */
import type { Category } from './life/places.ts';

export interface NoteState {
  /** Local hour shown (0 … 24) and weekday (0 Sunday … 6 Saturday). */
  hour: number;
  weekday: number;
  /** A day key (e.g. "2026-12-31" or the weekday), so notes can repeat tomorrow. */
  day: string;
  area: string;
  /** Kinds of place in the neighbourhood. */
  categories: ReadonlySet<Category>;
  precipitation: 'none' | 'rain' | 'snow';
  /** Festival names on today. */
  festivals: readonly string[];
  /** Local hour of tonight's fireworks, if any. */
  fireworks?: number | null;
  /** One-off moments for today (New Year's Eve): said as the clock passes `at`. */
  specials?: { at: number; id: string; text: string }[];
}

export interface Note {
  id: string;
  text: string;
}

/** Seconds between notes, and how long a waiting note stays worth saying. */
export const GAP = 45;
const STALE = 120;

interface Moment {
  id: string;
  at: number;
  when: (s: NoteState) => boolean;
  text: (s: NoteState) => string;
}

const weekday = (s: NoteState) => s.weekday >= 1 && s.weekday <= 5;
const weekend = (s: NoteState) => s.weekday === 5 || s.weekday === 6;

const MOMENTS: Moment[] = [
  { id: 'commute-am', at: 7.75, when: weekday, text: () => 'Morning commute: the trains are full and the pavements are busy.' },
  {
    id: 'lunch',
    at: 11.9,
    when: (s) => s.categories.has('foodcourt') || s.categories.has('restaurant'),
    text: (s) => (s.categories.has('foodcourt') ? 'Lunch rush: queues are forming at the food centres.' : 'Lunch rush: the restaurants are filling up.'),
  },
  { id: 'zoo-closing', at: 16.75, when: (s) => s.categories.has('zoo'), text: () => 'The zoo closes soon: visitors are starting to drift out.' },
  { id: 'commute-pm', at: 18, when: weekday, text: () => 'Home time: the offices are emptying out.' },
  {
    id: 'bars',
    at: 20.5,
    when: (s) => s.categories.has('nightlife'),
    text: (s) => (weekend(s) ? `${s.weekday === 5 ? 'Friday' : 'Saturday'} night: the bars are filling up.` : 'The bars are filling up for the evening.'),
  },
];

/** Did the clock pass `at` going from `a` to `b` (a short step forward, wrapping at midnight)? */
export function passed(a: number, b: number, at: number): boolean {
  const step = (b - a + 24) % 24;
  if (step === 0 || step > 1) return false;
  const since = (at - a + 24) % 24;
  return since > 0 && since <= step;
}

export class Notes {
  private last: NoteState | null = null;
  private said = new Set<string>();
  private queue: (Note & { t: number })[] = [];
  private lastShown = -Infinity;

  /** Call often (every second or so) with the seconds since start; returns a note to show now, if any. */
  check(s: NoteState, now: number): Note | null {
    const prev = this.last && this.last.area === s.area ? this.last : null;
    this.last = s;
    const add = (id: string, text: string) => {
      const key = `${s.area}:${s.day}:${id}`;
      if (this.said.has(key)) return;
      this.said.add(key);
      this.queue.push({ id, text, t: now });
    };
    if (!prev) {
      // Just arrived: say what's on.
      for (const f of s.festivals) add(`festival:${f}`, `On today: ${f}.`);
    } else {
      for (const m of MOMENTS) if (m.when(s) && passed(prev.hour, s.hour, m.at)) add(m.id, m.text(s));
      if (s.fireworks != null && passed(prev.hour, s.hour, (s.fireworks - 0.25 + 24) % 24)) add('fireworks', 'Fireworks in 15 minutes! Crowds are gathering to watch.');
      for (const n of s.specials ?? []) if (passed(prev.hour, s.hour, n.at)) add(n.id, n.text);
      if (prev.precipitation !== s.precipitation) {
        if (s.precipitation === 'rain') add(`rain:${Math.floor(s.hour)}`, "It's starting to rain: out come the umbrellas.");
        else if (s.precipitation === 'snow') add(`snow:${Math.floor(s.hour)}`, 'Snow is starting to fall.');
        else if (prev.precipitation === 'rain') add(`dry:${Math.floor(s.hour)}`, 'The rain has stopped. Everyone is heading back out.');
      }
    }
    this.queue = this.queue.filter((n) => now - n.t < STALE);
    if (!this.queue.length || now - this.lastShown < GAP) return null;
    this.lastShown = now;
    const { id, text } = this.queue.shift()!;
    return { id, text };
  }
}
