import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FocusTimer } from '../src/ui/timer.ts';

/** A stand-in for the browser's saved storage. */
function storage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, String(v)),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: (i) => [...m.keys()][i] ?? null,
    get length() {
      return m.size;
    },
  };
}

describe('the focus timer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-02T09:00:00Z'));
    vi.stubGlobal('localStorage', storage());
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('fills as it runs and says how many minutes are left', () => {
    const t = new FocusTimer(() => {});
    expect(t.progress).toBeNull();
    t.start(25);
    expect(t.progress).toBe(0);
    expect(t.minutesLeft).toBe(25);
    vi.advanceTimersByTime(10 * 60_000 + 30_000);
    expect(t.progress).toBeCloseTo(0.42, 2);
    expect(t.minutesLeft).toBe(15);
  });

  it('rings once when the time is up, then stops', () => {
    const done = vi.fn();
    const t = new FocusTimer(done);
    t.start(25);
    vi.advanceTimersByTime(24 * 60_000);
    t.tick();
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000);
    t.tick();
    t.tick();
    expect(done).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledWith(25);
    expect(t.running).toBeNull();
    expect(t.progress).toBeNull();
  });

  it('stopping it means no chime', () => {
    const done = vi.fn();
    const t = new FocusTimer(done);
    t.start(50);
    t.stop();
    vi.advanceTimersByTime(60 * 60_000);
    t.tick();
    expect(done).not.toHaveBeenCalled();
  });

  it('carries on after the page is reopened, if there is time left', () => {
    new FocusTimer(() => {}).start(50);
    vi.advanceTimersByTime(20 * 60_000);
    const again = new FocusTimer(() => {});
    expect(again.running?.minutes).toBe(50);
    expect(again.minutesLeft).toBe(30);
  });

  it('a timer that ran out while the page was closed simply ends', () => {
    new FocusTimer(() => {}).start(25);
    vi.advanceTimersByTime(40 * 60_000);
    const done = vi.fn();
    const again = new FocusTimer(done);
    expect(again.running).toBeNull();
    again.tick();
    expect(done).not.toHaveBeenCalled();
  });

  it('still runs for this visit without saved storage (private browsing)', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    });
    const done = vi.fn();
    const t = new FocusTimer(done);
    t.start(25);
    t.finishNow();
    expect(done).toHaveBeenCalledWith(25);
  });
});
