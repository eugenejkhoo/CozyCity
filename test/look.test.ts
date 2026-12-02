import { describe, expect, it } from 'vitest';
import { modelHeight, readLook } from '../src/look.ts';
import { outfitFor } from '../src/scene/people.ts';
import { sunPosition } from '../src/sky.ts';

/** A stand-in for the browser's saved storage. */
function store() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

describe('choosing the look', () => {
  it('is classic unless asked for', () => {
    expect(readLook('', store())).toBe('classic');
    expect(readLook('?look=nonsense', store())).toBe('classic');
  });

  it('remembers the model look once asked, until classic is asked for', () => {
    const s = store();
    expect(readLook('?look=model', s)).toBe('model');
    expect(readLook('', s)).toBe('model');
    expect(readLook('?debug', s)).toBe('model');
    expect(readLook('?look=classic', s)).toBe('classic');
    expect(readLook('', s)).toBe('classic');
  });

  it('goes by the address alone when storage is blocked', () => {
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
      removeItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readLook('?look=model', blocked)).toBe('model');
    expect(readLook('', blocked)).toBe('classic');
    expect(readLook('?look=model', null)).toBe('model');
  });
});

describe('the model buildings', () => {
  it('are whole floors, so neighbours a little apart line up', () => {
    for (const h of [3, 9, 10.4, 12, 13.1, 17, 33.3, 200]) expect(modelHeight(h) % 3).toBe(0);
    expect(modelHeight(15)).toBe(modelHeight(16));
  });

  it('keep kiosks low and everything else at least three floors', () => {
    expect(modelHeight(3, 40)).toBe(6);
    expect(modelHeight(3, 400)).toBe(9);
    expect(modelHeight(500)).toBe(72);
  });
});

describe('where the sun is', () => {
  // Azimuth is clockwise from north: about 90 at sunrise near the equinox, 270 at sunset.
  it('rises in the east and sets in the west at the equinox', () => {
    // New York, 20 March 2026: sunrise about 11:00 UTC, sunset about 23:10 UTC.
    const rise = sunPosition(new Date('2026-03-20T11:05:00Z'), 40.73, -74.0);
    const set = sunPosition(new Date('2026-03-20T23:05:00Z'), 40.73, -74.0);
    expect(Math.abs(rise.altitude)).toBeLessThan(3);
    expect(rise.azimuth).toBeGreaterThan(80);
    expect(rise.azimuth).toBeLessThan(100);
    expect(Math.abs(set.altitude)).toBeLessThan(3);
    expect(set.azimuth).toBeGreaterThan(260);
    expect(set.azimuth).toBeLessThan(280);
  });

  it('is due south at noon in the northern winter, and north of overhead in Singapore in June', () => {
    // New York solar noon in December is about 16:55 UTC.
    const noon = sunPosition(new Date('2026-12-21T16:55:00Z'), 40.73, -74.0);
    expect(noon.azimuth).toBeGreaterThan(170);
    expect(noon.azimuth).toBeLessThan(190);
    expect(noon.altitude).toBeGreaterThan(20);
    expect(noon.altitude).toBeLessThan(30);
    // Singapore solar noon in June is about 05:05 UTC; the sun is a little to the north.
    const sg = sunPosition(new Date('2026-06-21T05:05:00Z'), 1.29, 103.85);
    expect(sg.altitude).toBeGreaterThan(60);
    expect(sg.azimuth < 30 || sg.azimuth > 330).toBe(true);
  });
});

describe('outfits', () => {
  it('stay the same for the same person', () => {
    const a = outfitFor(0.4242, '#ff9a8a', false, 'tokyo');
    const b = outfitFor(0.4242, '#ff9a8a', false, 'tokyo');
    expect(a.build).toBe(b.build);
    expect(a.skin.getHexString()).toBe(b.skin.getHexString());
    expect(a.hair.getHexString()).toBe(b.hair.getHexString());
    expect(a.legs.getHexString()).toBe(b.legs.getHexString());
  });

  it('give every grown-up build, children their own, and riders theirs', () => {
    const builds = new Set<string>();
    for (let i = 0; i < 400; i++) builds.add(outfitFor((i * 0.618034) % 1, '#88c0ff', false, 'newyork').build);
    expect([...builds].sort()).toEqual(['bun', 'cap', 'elder', 'long', 'phone', 'short']);
    expect(outfitFor(0.3, '#88c0ff', true, 'newyork').build).toBe('kid');
    expect(outfitFor(0.3, '#88c0ff', false, 'newyork', true).build).toBe('rider');
  });

  it('show the whole range of skin tones in every city', () => {
    for (const theme of ['singapore', 'tokyo', 'sydney', 'newyork', 'shanghai'] as const) {
      let darkest = 1;
      for (let i = 0; i < 600; i++) {
        const hsl = { h: 0, s: 0, l: 0 };
        outfitFor((i * 0.618034 + 0.137) % 1, '#88c0ff', false, theme).skin.getHSL(hsl);
        darkest = Math.min(darkest, hsl.l);
      }
      expect(darkest, theme).toBeLessThan(0.3);
    }
  });
});
