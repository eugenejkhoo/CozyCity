/**
 * A plain focus timer: pick a length, a small ring fills while it runs, and
 * a soft chime when it's done. No streaks, no totals. A timer left running
 * when the page closed carries on if there's time left, or simply ends.
 */
const KEY = 'cozy-city-timer';
export const LENGTHS = [25, 50, 90];

interface Running {
  start: number;
  minutes: number;
}

export class FocusTimer {
  running: Running | null = null;

  constructor(private onDone: (minutes: number) => void) {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Running | null;
      if (saved && Date.now() - saved.start < saved.minutes * 60_000) this.running = saved;
    } catch {
      /* nothing saved */
    }
  }

  start(minutes: number): void {
    this.running = { start: Date.now(), minutes };
    this.save();
  }

  stop(): void {
    this.running = null;
    this.save();
  }

  /** 0 … 1 through the current run (null when not running). */
  get progress(): number | null {
    const r = this.running;
    return r ? Math.min(1, (Date.now() - r.start) / (r.minutes * 60_000)) : null;
  }

  /** Whole minutes left (rounded up). */
  get minutesLeft(): number {
    const r = this.running;
    return r ? Math.max(0, Math.ceil((r.start + r.minutes * 60_000 - Date.now()) / 60_000)) : 0;
  }

  /** Call every second or so: rings once when the time is up. */
  tick(): void {
    const r = this.running;
    if (!r || Date.now() - r.start < r.minutes * 60_000) return;
    this.stop();
    this.onDone(r.minutes);
  }

  /** For the automated checks: skip to the end. */
  finishNow(): void {
    if (this.running) this.running.start -= this.running.minutes * 60_000;
    this.tick();
  }

  private save(): void {
    try {
      if (this.running) localStorage.setItem(KEY, JSON.stringify(this.running));
      else localStorage.removeItem(KEY);
    } catch {
      /* private mode: the timer still runs for this visit */
    }
  }
}

/** A small ring that fills as the timer runs. */
export function ring(progress: number): string {
  const r = 9;
  const c = 2 * Math.PI * r;
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="${r}" class="ring-track"/><circle cx="12" cy="12" r="${r}" class="ring-fill" stroke-dasharray="${c.toFixed(2)}" stroke-dashoffset="${(c * (1 - progress)).toFixed(2)}" transform="rotate(-90 12 12)"/></svg>`;
}
