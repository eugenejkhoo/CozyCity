import { describe, expect, it } from 'vitest';
import { chooseSubject, REACH } from '../src/ui/drift.ts';
import { seeded } from '../src/sim.ts';
import type { Watchable } from '../src/world.ts';

const who = (person: string, metres: number, o: Partial<Watchable<string>> = {}): Watchable<string> => ({
  person,
  metres,
  walking: false,
  leaving: false,
  together: false,
  extra: false,
  open: true,
  ...o,
});

/** How often each person is chosen over many tries. */
function tally(cands: Watchable<string>[], tries = 2000, o?: { near?: number; far?: number }): Record<string, number> {
  const rand = seeded(7);
  const out: Record<string, number> = {};
  for (let i = 0; i < tries; i++) {
    const p = chooseSubject(cands, rand, o);
    if (p) out[p] = (out[p] ?? 0) + 1;
  }
  return out;
}

describe('the drift camera choosing who to watch next', () => {
  it('nobody about: nobody chosen', () => {
    expect(chooseSubject([], Math.random)).toBeNull();
    expect(chooseSubject([who('far', 600)], Math.random)).toBeNull();
  });

  it('skips anyone heading home, too close to be a new scene, or too far to glide to', () => {
    const t = tally([who('home', 80, { leaving: true, walking: true }), who('here', 10), who('there', 500), who('ok', 90)]);
    expect(Object.keys(t)).toEqual(['ok']);
  });

  it('the first time, someone right in the middle of the view is fine', () => {
    expect(chooseSubject([who('here', 4)], Math.random, { near: 0 })).toBe('here');
  });

  it('prefers walkers, pairs and dog walkers, but not always', () => {
    const t = tally([who('standing', 60), who('walking', 60, { walking: true }), who('pair', 60, { walking: true, together: true, extra: true })]);
    expect(t.pair).toBeGreaterThan(t.walking);
    expect(t.walking).toBeGreaterThan(t.standing);
    expect(t.standing).toBeGreaterThan(0);
  });

  it('hardly ever picks someone boxed in by towers, where the camera could not see them', () => {
    const t = tally([who('boxed', 60, { open: false, walking: true, together: true }), who('open', 60)]);
    expect(t.open).toBeGreaterThan(t.boxed * 2);
  });

  it('prefers someone nearer, all else equal', () => {
    const t = tally([who('near', REACH.near + 5), who('far', REACH.far - 5)]);
    expect(t.near).toBeGreaterThan(t.far);
  });

  it('is repeatable with the same seed', () => {
    const cands = Array.from({ length: 12 }, (_, i) => who(`p${i}`, 40 + i * 12, { walking: i % 2 === 0 }));
    const run = () => {
      const r = seeded(3);
      return Array.from({ length: 10 }, () => chooseSubject(cands, r));
    };
    expect(run()).toEqual(run());
  });
});
