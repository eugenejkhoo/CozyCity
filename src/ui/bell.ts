/**
 * The focus timer's bell: three soft notes when a session is done. It has its
 * own little audio context, apart from the soundscape, so it rings even when
 * you came in quietly or turned the music down. Browsers only let a page make
 * sound after a click, so it's primed by the click that starts the timer (or
 * the click on the welcome screen when a saved timer carries on) and kept
 * ready, silent, until it rings.
 */
const NOTES = [76, 79, 84];
const PEAK = 0.05;

export class Bell {
  private ac: AudioContext | null = null;
  private closing = 0;
  /** How many times it has rung (for the automated checks). */
  rang = 0;

  /** Call from a click or key press. */
  prime(): void {
    clearTimeout(this.closing);
    try {
      this.ac ??= new AudioContext();
      void this.ac.resume();
    } catch {
      /* no Web Audio: the glow and the note still say it's done */
    }
  }

  ring(): void {
    this.rang++;
    const ac = this.ac;
    if (!ac) return;
    void ac.resume();
    const t = ac.currentTime + 0.05;
    NOTES.forEach((m, i) => {
      const f = 440 * 2 ** ((m - 69) / 12);
      this.tone(ac, f, t + i * 0.28, 2.2, PEAK);
      this.tone(ac, f * 2, t + i * 0.28, 0.8, PEAK * 0.22);
    });
    // Let it ring out, then let the audio device rest.
    clearTimeout(this.closing);
    this.closing = window.setTimeout(() => this.release(), 3500);
  }

  /** Stop keeping it ready (the timer was stopped). */
  release(): void {
    clearTimeout(this.closing);
    void this.ac?.close().catch(() => {});
    this.ac = null;
  }

  private tone(ac: AudioContext, f: number, at: number, dur: number, peak: number): void {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = 'sine';
    o.frequency.value = f;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(peak, at + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.02 + dur);
    o.connect(g).connect(ac.destination);
    o.start(at);
    o.stop(at + dur + 0.1);
  }
}
