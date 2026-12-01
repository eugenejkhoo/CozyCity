/**
 * New Year's Eve, city by city, as the cities really do it: fireworks over
 * Sydney Harbour at 9 pm and midnight, over the water in Singapore and New
 * York, confetti in Times Square, temple bells in Tokyo, and the Bund's
 * clock tower chiming in Shanghai (no fireworks in the centre).
 *
 * Hours are local; a show can run past midnight (end > 24).
 */
import type { ThemeId } from '../cities.ts';

export type ShowKind = 'fireworks' | 'confetti';

export interface Show {
  kind: ShowKind;
  start: number;
  end: number;
}

/** Midnight shows start half a minute early, so the first bursts land on the stroke of twelve. */
export const MIDNIGHT = 23 + 59.5 / 60;

/** Shows that start on this local date (month 0 … 11). */
export function showsOn(theme: ThemeId, areaId: string, month: number, day: number): Show[] {
  if (month !== 11 || day !== 31) return [];
  switch (theme) {
    case 'sydney':
      return [
        { kind: 'fireworks', start: 21, end: 21 + 12 / 60 },
        { kind: 'fireworks', start: MIDNIGHT, end: 24 + 12 / 60 },
      ];
    case 'singapore':
      return [{ kind: 'fireworks', start: MIDNIGHT, end: 24 + 10 / 60 }];
    case 'newyork':
      return areaId === 'times-square' ? [{ kind: 'confetti', start: MIDNIGHT, end: 24 + 15 / 60 }] : [{ kind: 'fireworks', start: MIDNIGHT, end: 24 + 10 / 60 }];
    default:
      return [];
  }
}

/** The show on at this local date and hour (including last night's, still going after midnight), and how far through it is (0 … 1). */
export function showAt(theme: ThemeId, areaId: string, date: { month: number; day: number }, hour: number): { show: Show; t: number } | null {
  const today = showsOn(theme, areaId, date.month, date.day).map((s) => ({ s, h: hour }));
  const y = yesterday(date.month, date.day);
  const before = showsOn(theme, areaId, y.month, y.day).map((s) => ({ s, h: hour + 24 }));
  for (const { s, h } of [...today, ...before]) if (h >= s.start && h < s.end) return { show: s, t: (h - s.start) / (s.end - s.start) };
  return null;
}

/** The next show's start hour later today (for "fireworks soon"), or null. */
export function nextShow(theme: ThemeId, areaId: string, date: { month: number; day: number }, hour: number): number | null {
  const next = showsOn(theme, areaId, date.month, date.day).find((s) => s.start > hour);
  return next ? next.start : null;
}

/** A show anywhere in this evening or the night after it: crowds gather from 10 pm (Sydney from 7 pm). */
export function showNight(theme: ThemeId, areaId: string, date: { month: number; day: number }): boolean {
  const y = yesterday(date.month, date.day);
  return showsOn(theme, areaId, date.month, date.day).length > 0 || showsOn(theme, areaId, y.month, y.day).length > 0;
}

/** How busy the viewing spots are (0 … 1) at this hour on show night (hours after midnight as 24+). */
export function viewingCrowd(theme: ThemeId, hour: number): number {
  const from = theme === 'sydney' ? 18.5 : 21.5;
  if (hour < from) return 0;
  if (hour < 23.5) return 0.15 + (0.85 * (hour - from)) / (23.5 - from);
  if (hour < 24.25) return 1;
  return Math.max(0, 1 - (hour - 24.25) / 0.6);
}

/** Notes for the night: what to say at which hour. */
export function newYearNotes(theme: ThemeId, areaId: string): { at: number; id: string; text: string }[] {
  const out: { at: number; id: string; text: string }[] = [];
  if (theme === 'tokyo') out.push({ at: 23.5, id: 'joya', text: 'Temple bells are ringing out the old year: 108 strokes, one at a time.' });
  if (theme === 'newyork' && areaId === 'times-square') out.push({ at: 23 + 59 / 60, id: 'countdown', text: 'The ball is dropping: ten, nine, eight…' });
  if (theme === 'shanghai' && areaId === 'the-bund') out.push({ at: 23 + 59.8 / 60, id: 'chime', text: 'The Customs House clock chimes midnight across the river.' });
  out.push({ at: 0.01, id: 'new-year', text: 'Happy New Year!' });
  return out;
}

function yesterday(month: number, day: number): { month: number; day: number } {
  if (day > 1) return { month, day: day - 1 };
  const m = (month + 11) % 12;
  const lengths = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return { month: m, day: lengths[m] };
}
