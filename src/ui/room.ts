/**
 * The Window (the model look): you have a window seat in a café across the
 * street. The town is outside; the controls are the things on the sill.
 *
 *  - the curtain: focus mode (it draws in a little, and the sill clears)
 *  - the mug: the focus timer (the coffee goes down as the time passes)
 *  - the note: where you are, the time and the weather (tap it to move seats)
 *  - the radio: sound
 *  - the menu card: weather, time of day, drifting, installing
 *  - the bell: rings when the timer is done
 *
 * Touch the town (drag, turn, zoom) and you get up: the room fades and the
 * whole view is yours. Leave it alone for a while, or tap "Back to my seat",
 * and you sit down again. Each city's café has its own walls and curtain.
 * This module draws the room and keeps the camera looking through the glass;
 * what the objects do is wired up in main.ts.
 */
import type { Map as MlMap } from 'maplibre-gl';
import type { ThemeId } from '../cities.ts';
import './room.css';

/** How long you can leave the town alone before you sit back down. */
export const SIT_AFTER = 40_000;

const svg = (box: string, body: string, attrs = '') => `<svg viewBox="${box}" aria-hidden="true" ${attrs}>${body}</svg>`;

const PLANT = svg(
  '0 0 120 128',
  `<ellipse cx="60" cy="122" rx="40" ry="6" class="shade"/>
  <path d="M30 76L90 76L84 122L36 122Z" fill="#c4694a"/><rect x="24" y="68" width="72" height="13" rx="5" fill="#d77c5b"/>
  <path d="M60 70C50 40 26 20 8 14C34 14 58 36 64 62Z" fill="#5f8f52"/><path d="M62 70C64 34 86 10 108 0C104 32 84 54 68 70Z" fill="#79a865"/>
  <path d="M56 70C40 50 36 30 44 8C58 30 62 50 62 70Z" fill="#6c9c5c"/><path d="M66 70C86 52 104 46 120 48C104 62 84 70 68 72Z" fill="#5f8f52"/>`,
);

const MUG = svg(
  '0 0 100 96',
  `<defs><clipPath id="mug-in"><ellipse cx="44" cy="24" rx="27" ry="5.5"/></clipPath></defs>
  <g class="steam"><path d="M34 14c-8-10 8-16 0-28"/><path d="M52 14c-8-10 8-16 0-30"/></g>
  <ellipse cx="46" cy="90" rx="40" ry="6" class="shade"/>
  <path d="M74 36C98 34 98 72 74 70" style="stroke:var(--mug)" stroke-width="9" fill="none"/>
  <path d="M13 24L75 24L71 84Q44 92 17 84Z" style="fill:var(--mug)"/>
  <path d="M19 30L25 82" stroke="#fff" stroke-opacity=".35" stroke-width="5" stroke-linecap="round"/>
  <ellipse cx="44" cy="24" rx="31" ry="7" style="fill:var(--mug-rim)"/>
  <g clip-path="url(#mug-in)"><rect x="14" y="16" width="62" height="18" style="fill:var(--mug-in)"/>
  <ellipse class="coffee" cx="44" cy="24" rx="27" ry="5.5" fill="#5b3a27"/><ellipse class="crema" cx="40" cy="23" rx="12" ry="2" fill="#7a5238"/></g>`,
);

const RADIO = svg(
  '0 0 170 116',
  `<ellipse cx="86" cy="110" rx="80" ry="7" class="shade"/>
  <path d="M120 24L156 0" stroke="#3a2a20" stroke-width="3.5" stroke-linecap="round"/>
  <rect x="6" y="22" width="160" height="86" rx="16" style="fill:var(--radio)"/><rect x="6" y="22" width="160" height="9" rx="4.5" fill="#fff" fill-opacity=".18"/>
  <circle cx="50" cy="66" r="28" fill="#000" fill-opacity=".18"/>
  <g fill="#000" fill-opacity=".28">${[...Array(25)].map((_, i) => `<circle cx="${34 + (i % 5) * 8}" cy="${50 + Math.floor(i / 5) * 8}" r="2"/>`).join('')}</g>
  <rect class="dial" x="94" y="42" width="58" height="22" rx="4"/><path d="M118 44V62" stroke="#d4452c" stroke-width="2.5"/>
  <circle cx="140" cy="88" r="10" fill="#000" fill-opacity=".3"/><circle cx="108" cy="88" r="7" fill="#000" fill-opacity=".3"/>`,
);

const MENU = svg(
  '0 0 96 86',
  `<ellipse cx="48" cy="81" rx="42" ry="5" class="shade"/>
  <path d="M16 78L32 6L64 6L80 78Z" fill="#d9cdb8"/><path d="M10 80L30 4L66 4L86 80Z" style="fill:var(--card)"/>
  <text x="48" y="36" text-anchor="middle" font-size="15" font-weight="800" fill="#3b2c25">Menu</text>
  <path d="M33 48H63M35 56H61M37 64H59" stroke="#3b2c25" stroke-opacity=".35" stroke-width="2.5" stroke-linecap="round"/>`,
);

const BELL = svg(
  '0 0 90 66',
  `<ellipse cx="45" cy="61" rx="42" ry="5" class="shade"/>
  <g class="dome"><rect x="2" y="50" width="86" height="9" rx="4" fill="#8e6b2c"/><path d="M10 52Q10 10 45 10Q80 10 80 52Z" fill="#d9b44a"/>
  <path d="M22 42Q24 20 43 16" stroke="#fff3c4" stroke-opacity=".6" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="45" cy="7" r="6" fill="#e8c65c"/></g>`,
);

const CURTAIN = svg(
  '0 0 300 800',
  `<defs><linearGradient id="curtain-cloth" x1="0" y1="0" x2="1" y2="0"><stop offset="0" style="stop-color:var(--curtain-deep)"/>
  <stop offset=".3" style="stop-color:var(--curtain)"/><stop offset=".55" style="stop-color:var(--curtain-deep)"/><stop offset=".8" style="stop-color:var(--curtain)"/>
  <stop offset="1" style="stop-color:var(--curtain-deep)"/></linearGradient></defs>
  <path d="M0 0H300C276 220 250 480 272 800H0Z" fill="url(#curtain-cloth)"/>
  <path d="M70 6C60 260 78 520 62 800M150 6C146 260 160 500 146 800M226 6C216 260 232 500 222 800" stroke="#000" stroke-opacity=".12" stroke-width="7" fill="none"/>`,
  'preserveAspectRatio="none"',
);

/** Raindrops on the glass: a few hundred dots and some that run. */
function rain(): string {
  let out = '';
  let s = 7;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 120; i++) {
    const d = 3 + r() * r() * 9;
    out += `<i style="left:${(r() * 100).toFixed(1)}%;top:${(r() * 100).toFixed(1)}%;width:${d.toFixed(1)}px;height:${(d * 1.1).toFixed(1)}px"></i>`;
  }
  for (let i = 0; i < 9; i++) {
    out += `<b style="left:${(4 + r() * 92).toFixed(1)}%;top:${(r() * 40).toFixed(1)}%;animation-duration:${(7 + r() * 9).toFixed(1)}s;animation-delay:-${(r() * 12).toFixed(1)}s"></b>`;
  }
  return out;
}

/** Snow outside the glass: big soft flakes drifting past (frost and a little drift are CSS). */
function snow(): string {
  let out = '';
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 44; i++) {
    const d = 3 + r() * r() * 7;
    out += `<i style="left:${(r() * 100).toFixed(1)}%;width:${d.toFixed(1)}px;height:${d.toFixed(1)}px;--sway:${(r() * 60 - 30).toFixed(0)}px;animation-duration:${(9 + r() * 12).toFixed(1)}s;animation-delay:-${(r() * 21).toFixed(1)}s"></i>`;
  }
  return out;
}

export class Room {
  /** How far below the middle of the glass the person you're watching sits (a share of its height, doubled). */
  static lift = 0.24;
  readonly el: HTMLElement;
  readonly seat: HTMLButtonElement;
  /** The note on the sill (where you are): a button laid under its text, so the text stays a live region. */
  readonly note: HTMLButtonElement;
  seated = true;
  private pane: HTMLElement;
  private mug: HTMLElement;
  private padding = { top: 0, bottom: 0, left: 0, right: 0 };
  private target = { top: 0, bottom: 0, left: 0, right: 0 };

  constructor(
    private map: MlMap,
    /** Where the room goes (it sits over the town and under everything else). */
    before: Element,
  ) {
    document.body.classList.add('room', 'seated');
    this.el = document.createElement('div');
    this.el.id = 'room';
    this.el.innerHTML = `
      <div class="wall"></div>
      <div class="pane"><div class="glass-shine"></div><div class="rain">${rain()}</div><div class="snow">${snow()}</div></div>
      <div class="frame"></div>
      <div class="rod"></div>
      <button class="curtain thing" data-label="Curtain: just the town" aria-label="Draw the curtain (just the town)">${CURTAIN}</button>
      <div class="sill"><div class="ledge"></div></div>
      <div class="lamp"></div>
      <div class="things">
        <span class="plant">${PLANT}</span>
        <button class="thing mug" data-panel="timer" data-label="Focus timer" aria-label="Focus timer">${MUG}</button>
        <span class="note-slot"></span>
        <button class="thing radio" data-panel="sound" data-label="Sound" aria-label="Sound">${RADIO}</button>
        <button class="thing menu" data-panel="menu" data-label="Weather, time and more" aria-label="Menu: weather, time of day and more">${MENU}</button>
        <span class="thing bell">${BELL}</span>
      </div>`;
    before.parentNode!.insertBefore(this.el, before);
    this.pane = this.el.querySelector('.pane')!;
    this.mug = this.el.querySelector('.mug')!;
    this.seat = document.createElement('button');
    this.seat.id = 'seat';
    this.seat.className = 'glass';
    this.seat.textContent = 'Back to my seat';
    this.seat.hidden = true;
    document.body.appendChild(this.seat);
    // The place card is the note on the sill; tapping it is choosing another seat.
    const info = document.getElementById('info')!;
    this.el.querySelector('.note-slot')!.replaceWith(info);
    this.note = document.createElement('button');
    this.note.className = 'note-open';
    this.note.title = 'Take another seat';
    this.note.setAttribute('aria-label', 'Take another seat (choose a place)');
    info.prepend(this.note);
    // Captions and cards sit just above the tallest thing on the sill (the note grows with a festival line).
    new ResizeObserver(() => this.clearSill()).observe(info);
    addEventListener('resize', () => this.measure());
    this.measure();
    this.padding = { ...this.target };
    map.setPadding(this.padding);
  }

  /** Each city's café: kopitiam tiles, kissaten timber, a terrace café, Village brick, a Shanghai salon. */
  setTheme(theme: ThemeId): void {
    document.body.dataset.room = theme;
  }

  /** Sit down at the window, or get up and have the whole view. */
  sit(on: boolean): void {
    if (on === this.seated) return;
    this.seated = on;
    document.body.classList.toggle('seated', on);
    this.seat.hidden = on;
    this.measure();
  }

  /** The coffee goes down as the focus timer runs (null: no timer, a full cup). */
  setTimer(progress: number | null): void {
    this.mug.classList.toggle('running', progress !== null);
    this.mug.style.setProperty('--drunk', String(progress ?? 0));
  }

  setSound(on: boolean): void {
    this.el.querySelector('.radio')!.classList.toggle('on', on);
  }

  /** Rain on the glass, or snow drifting past and frost in the corners. */
  weather(kind: 'none' | 'rain' | 'snow', intensity: number): void {
    const k = String(0.45 + Math.min(1, intensity) * 0.55);
    this.el.style.setProperty('--rain', kind === 'rain' ? k : '0');
    this.el.style.setProperty('--snow', kind === 'snow' ? k : '0');
  }

  /** The timer is done: the bell on the sill gives a little wobble. */
  ring(): void {
    const b = this.el.querySelector('.bell')!;
    b.classList.remove('ring');
    void (b as HTMLElement).offsetWidth;
    b.classList.add('ring');
  }

  /** Each frame: ease the camera's frame to the glass (or to the whole screen once you're up). */
  frame(dt: number): void {
    const k = 1 - Math.exp(-dt * 4);
    let moved = false;
    for (const side of ['top', 'bottom', 'left', 'right'] as const) {
      const d = this.target[side] - this.padding[side];
      if (Math.abs(d) < 0.5) continue;
      this.padding[side] += d * k;
      moved = true;
    }
    if (moved) this.map.setPadding(this.padding);
  }

  /** How high the things on the sill reach: captions and cards go above that. */
  private clearSill(): void {
    const things = this.el.querySelector<HTMLElement>('.things')!;
    let top = Infinity;
    for (const c of things.children) top = Math.min(top, things.offsetTop + (c as HTMLElement).offsetTop);
    if (top < Infinity) document.body.style.setProperty('--above', `${Math.round(innerHeight - top + 12)}px`);
  }

  /** Where the glass is: the camera centres a little below the middle of it. */
  measure(): void {
    this.clearSill();
    if (!this.seated) {
      this.target = { top: 0, bottom: 0, left: 0, right: 0 };
      return;
    }
    // Layout offsets, not the on-screen box: the room may be part way through scaling back in.
    // Whoever you're watching sits a little below the middle of the glass, with the street ahead of them above.
    const p = this.pane;
    const lift = Math.round(p.offsetHeight * Room.lift);
    this.target = { top: p.offsetTop + lift, bottom: innerHeight - p.offsetTop - p.offsetHeight, left: p.offsetLeft, right: innerWidth - p.offsetLeft - p.offsetWidth };
  }
}
