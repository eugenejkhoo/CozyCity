import { describe, expect, it } from 'vitest';
import { offset } from '../src/life/ambient.ts';
import type { Place } from '../src/life/places.ts';
import { diary, makeRoutine, matchPlace, residentName, stopAt, type ResidentSpec } from '../src/life/resident.ts';

const c = { lng: 103.8445, lat: 1.283 };
const place = (x: number, y: number, category: Place['category'], name?: string): Place => ({ ...offset(c.lng, c.lat, x, y), category, weight: 1, name });
const places: Place[] = [
  place(20, 0, 'cafe', 'Kopi Corner'),
  place(-40, 10, 'office', 'Tower One'),
  place(60, -20, 'foodcourt', 'Maxwell Food Centre'),
  place(-80, 60, 'park', 'Pearl Hill'),
  place(100, 40, 'restaurant', 'Dumpling House'),
  place(30, 90, 'mall', 'People’s Park'),
  place(-20, -60, 'school', 'Primary School'),
  place(10, 120, 'nightlife', 'The Bar'),
];

describe('your resident', () => {
  const routine = makeRoutine(places, c, false, 'seed');
  const spec: ResidentSpec = { name: 'Mei Ling', colour: '#ff8fab', kid: false, city: 'singapore', area: 'chinatown', home: c, ...routine, adopted: '2026-11-01' };

  it('has a routine from real places nearby: breakfast, work (the same place twice), lunch, a walk, dinner, home', () => {
    expect(routine.weekday.map((s) => s.kind)).toEqual(['breakfast', 'work', 'lunch', 'work', 'walk', 'dinner', 'home']);
    expect(routine.weekday[1].place).toEqual(routine.weekday[3].place);
    expect(['foodcourt', 'restaurant', 'cafe']).toContain(routine.weekday[2].place?.category);
    expect(routine.weekday[2].place?.name).toBeTruthy();
    expect(routine.weekday[4].place?.category).toBe('park');
    expect(routine.weekend.at(-1)!.kind).toBe('home');
    expect(makeRoutine(places, c, false, 'seed')).toEqual(routine);
  });

  it('children go to school and are home for dinner', () => {
    const kid = makeRoutine(places, c, true, 'kid');
    expect(kid.weekday[0]).toMatchObject({ kind: 'school', at: 8 });
    expect(kid.weekday.at(-1)).toMatchObject({ kind: 'home', at: 18 });
  });

  it('is where the routine says, by the hour and day', () => {
    expect(stopAt(spec, 3, 3).kind).toBe('home');
    expect(stopAt(spec, 8, 3).kind).toBe('breakfast');
    expect(stopAt(spec, 12.6, 3).kind).toBe('lunch');
    expect(stopAt(spec, 23, 3).kind).toBe('home');
    expect(stopAt(spec, 11, 6).kind).toBe('outing');
  });

  it('finds the routine place again even if the map shifted a little', () => {
    const lunch = routine.weekday[2];
    const moved = places.map((p) => (p.name === lunch.place!.name ? { ...p, ...offset(p.lng, p.lat, 8, 0) } : p));
    expect(moved[matchPlace(moved, lunch)].name).toBe(lunch.place!.name);
    expect(matchPlace(moved, { at: 22, kind: 'home', place: null })).toBe(-1);
  });

  it('keeps a diary of what happened while you were away, in their local time', () => {
    const offsetSecs = 8 * 3600;
    // From 6 am to 2 pm Singapore time on a Wednesday.
    const from = Date.UTC(2026, 11, 2, 6 - 8);
    const to = Date.UTC(2026, 11, 2, 14 - 8);
    const entries = diary(spec, from, to, offsetSecs, 'Mochi');
    const texts = entries.map((e) => e.text);
    expect(entries[0].time).toBe('7:30 am');
    expect(texts.some((t) => t.startsWith(`Kaya toast and kopi at ${routine.weekday[0].place!.name}`))).toBe(true);
    expect(texts.some((t) => t.includes(`for lunch at ${routine.weekday[2].place!.name}`))).toBe(true);
    expect(texts.every((t) => !t.startsWith('Dinner'))).toBe(true);
    expect(entries.every((e) => e.day === '2026-12-02')).toBe(true);
    // A pet who walks with them shows up on the evening walk.
    const evening = diary({ ...spec, pet: 'x' }, to, Date.UTC(2026, 11, 2, 19 - 8), offsetSecs, 'Mochi');
    expect(evening.some((e) => e.text.includes('with Mochi'))).toBe(true);
    // Never more than three days back.
    const long = diary(spec, Date.UTC(2026, 10, 1), to, offsetSecs);
    expect(new Set(long.map((e) => e.day)).size).toBeLessThanOrEqual(4);
  });

  it('gets a name that suits their city', () => {
    expect(residentName('tokyo', 'x').length).toBeGreaterThan(1);
    expect(residentName('tokyo', 'x')).toBe(residentName('tokyo', 'x'));
  });
});
