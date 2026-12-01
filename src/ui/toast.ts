/**
 * Small notes at the bottom of the screen, one at a time: if one is showing,
 * the next waits its turn, and any left waiting over a minute are dropped.
 */
const SHOW_MS = 5200;
const GAP_MS = 700;
const STALE_MS = 60_000;

export class Toasts {
  private queue: { text: string; at: number }[] = [];
  private busy = false;
  private timer = 0;

  constructor(private el: HTMLElement) {}

  show(text: string): void {
    if (this.queue.some((t) => t.text === text) || (this.busy && this.el.textContent === text)) return;
    this.queue.push({ text, at: performance.now() });
    if (!this.busy) this.next();
  }

  private next(): void {
    while (this.queue.length && performance.now() - this.queue[0].at > STALE_MS) this.queue.shift();
    const next = this.queue.shift();
    if (!next) {
      this.busy = false;
      return;
    }
    this.busy = true;
    this.el.textContent = next.text;
    this.el.classList.add('show');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => {
      this.el.classList.remove('show');
      window.setTimeout(() => this.next(), GAP_MS);
    }, SHOW_MS);
  }
}
