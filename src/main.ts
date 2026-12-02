import './style.css';
import { CHANNEL_LABELS, Soundscape, type Channel } from './audio.ts';
import { CITIES, findArea, type Area, type City } from './cities.ts';
import { newYearNotes, nextShow } from './culture/fireworks.ts';
import { straysFor } from './culture/strays.ts';
import type { MomentKind } from './life/moments.ts';
import type { Moment } from './life/schedule.ts';
import { applyPalette, createMap, prepareStyle } from './map.ts';
import { Notes } from './notes.ts';
import { metres } from './sim.ts';
import { darkness, sunPosition } from './sky.ts';
import { Follower } from './ui/follow.ts';
import { setupInstall } from './ui/install.ts';
import { Bell } from './ui/bell.ts';
import { Drift } from './ui/drift.ts';
import { MODEL } from './look.ts';
import { Room, SIT_AFTER } from './ui/room.ts';
import { FocusTimer, LENGTHS, ring } from './ui/timer.ts';
import { Toasts } from './ui/toast.ts';
import { FALLBACK, fetchWeather, PRESET_WEATHER, type Weather } from './weather.ts';
import { World } from './world.ts';

/** 'live' follows the real clock where you're looking; a number is a chosen local hour (0–24). */
type TimeMode = 'live' | number;
/** 'today' is the real local day; a number picks a weekday (0 Sunday … 6 Saturday). */
type DayMode = 'today' | number;
type WeatherMode = 'live' | keyof typeof PRESET_WEATHER;
const QUICK_TIMES: [string, number][] = [['Morning', 9], ['Noon', 13], ['Sunset', 19], ['Night', 23]];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "Watch a day": 24 hours in this many seconds. */
const LAPSE_SECONDS = 60;
/** How much faster crowds turn over during a time-lapse (they can't keep up at 1,440×). */
const LAPSE_PACE = 8;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const debug = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');

/* ---------- state: saved conveniences, overridden by a shared link ---------- */

interface Saved {
  city: string;
  area: string;
  time: TimeMode;
  day: DayMode;
  weather: WeatherMode;
  /** The drift camera: on unless you turn it off. */
  drifting: boolean;
  /** Little notes about what's happening. */
  notes: boolean;
  /** The "tap someone to follow them" tip has been shown. */
  tipped: boolean;
  /** Hide the controls while the focus timer runs. */
  timerFocus: boolean;
}
const saved: Partial<Saved> = (() => {
  try {
    return JSON.parse(localStorage.getItem('cozy-city') ?? '{}') as Partial<Saved>;
  } catch {
    return {};
  }
})();

/** A date chosen in the link (&date=2026-12-31), for New Year's Eve, festivals and seasons. Links only; never saved. */
type DateChoice = { year: number; month: number; day: number };
function dateFromHash(): DateChoice | null {
  const m = location.hash.match(/[?&]date=(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  const [year, month, day] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  return month >= 0 && month < 12 && day >= 1 && day <= 31 ? { year, month, day } : null;
}
let dateChoice = dateFromHash();

/** Links look like #tokyo/asakusa?t=21.5&d=5&w=rain (and &date=2026-12-31). */
function fromHash(): Partial<Saved> {
  const m = location.hash.match(/^#([\w-]+)(?:\/([\w-]+))?(?:\?(.*))?$/);
  if (!m) return {};
  const q = new URLSearchParams(m[3] ?? '');
  const out: Partial<Saved> = { city: m[1], area: m[2] };
  const t = Number(q.get('t'));
  if (q.has('t') && t >= 0 && t < 24) out.time = t;
  const d = Number(q.get('d'));
  if (q.has('d') && d >= 0 && d <= 6) out.day = d;
  const w = q.get('w');
  if (w && w in PRESET_WEATHER) out.weather = w as WeatherMode;
  return out;
}
const start = { ...saved, ...fromHash() };

let { city, area } = findArea(start.city, start.area);
let timeMode: TimeMode = typeof start.time === 'number' ? start.time : 'live';
let dayMode: DayMode = typeof start.day === 'number' ? start.day : 'today';
let weatherMode: WeatherMode = start.weather && (start.weather === 'live' || start.weather in PRESET_WEATHER) ? start.weather : 'live';
let drifting = start.drifting ?? true;
/** Past the welcome screen. */
let entered = false;
let notesOn = start.notes ?? true;
let tipped = start.tipped ?? false;
let timerFocus = start.timerFocus ?? true;
/** Running time-lapse: the hour shown and where it started. */
let lapse: { hour: number; from: number } | null = null;
let live: Weather = { ...FALLBACK, utcOffset: solarOffset(area.lng) };
let dark = -1;
let loading = true;

function save(): void {
  try {
    localStorage.setItem('cozy-city', JSON.stringify({ city: city.id, area: area.id, time: timeMode, day: dayMode, weather: weatherMode, drifting, notes: notesOn, tipped, timerFocus }));
  } catch {
    /* private mode: fine, nothing remembered */
  }
  // The address is always a link to what you're looking at.
  const q = new URLSearchParams();
  if (timeMode !== 'live') q.set('t', String(timeMode));
  if (dayMode !== 'today') q.set('d', String(dayMode));
  if (weatherMode !== 'live') q.set('w', weatherMode);
  if (dateChoice) q.set('date', `${dateChoice.year}-${String(dateChoice.month + 1).padStart(2, '0')}-${String(dateChoice.day).padStart(2, '0')}`);
  const hash = `#${city.id}/${area.id}${q.size ? `?${q}` : ''}`;
  if (location.hash !== hash) history.replaceState(null, '', hash);
}

/** Without the weather service we don't know the time zone: solar time from longitude keeps day and night right. */
function solarOffset(lng: number): number {
  return Math.round((lng / 15) * 4) * 900;
}

/* ---------- map, world, sound ---------- */

const map = createMap($('map'), area);
const world = new World(map, $<HTMLCanvasElement>('sim'));
const sound = new Soundscape();
const toasts = new Toasts($('toast'));
const say = (text: string) => toasts.show(text);
const focused = () => document.body.classList.contains('focus');
const follower = new Follower(map, world, () => shownHour(), say, () => closePanel(), () => drifting);
const drift = new Drift(follower, world, map);
/** The model look's café window seat, with the controls on the sill (null in the classic look). */
const room = MODEL ? new Room(map, $('glow')) : null;
room?.setTheme(city.theme);
// Development (or ?debug in the address, for the automated checks): poke at the world from the console.
const hooks: Record<string, unknown> = { map, world, follower, drift, room };
if (debug) Object.assign(window, { __cozy: hooks });

/** The view goes soft at the far and near edges (tilt-shift), more the more it's tilted. */
const tilt = $('tilt');
const tiltFollow = () => tilt.style.setProperty('--tilt', String(Math.max(0, Math.min(1, (map.getPitch() - 35) / 15))));
map.on('pitch', tiltFollow);
tiltFollow();

/** Keep the camera over the neighbourhood: it can look around, not wander off. */
let clamping = true;
map.on('move', () => {
  if (!clamping) return;
  const c = map.getCenter();
  const d = metres({ lng: c.lng, lat: c.lat }, area);
  const limit = area.radius * 0.7;
  if (d <= limit) return;
  const k = limit / d;
  clamping = false;
  map.setCenter([area.lng + (c.lng - area.lng) * k, area.lat + (c.lat - area.lat) * k]);
  clamping = true;
});

let styleReady = false;
map.on('load', () => {
  prepareStyle(map);
  // Life goes in the 3D pass after the buildings.
  world.attach();
  styleReady = true;
  void enterArea(city, area, false);
});

/** The curtain: a soft fade while a neighbourhood is being set up. */
function curtain(on: boolean, text = ''): void {
  $('curtain').classList.toggle('up', on);
  $('curtain-text').textContent = text;
}

async function enterArea(c: City, a: Area, fade = true): Promise<void> {
  follower.follow(null);
  city = c;
  area = a;
  room?.setTheme(c.theme);
  loading = true;
  save();
  renderInfo();
  curtain(true, `Setting up ${a.name}…`);
  if (fade) await new Promise((r) => setTimeout(r, 450));
  map.jumpTo({ center: [a.lng, a.lat], zoom: a.zoom, pitch: a.pitch, bearing: a.bearing });
  live = { ...live, utcOffset: solarOffset(a.lng) };
  void refreshWeather(true);
  try {
    await world.load(c, a, localNow());
    updateSky(true);
    curtain(false);
  } catch {
    curtain(true, 'The map is taking a while. Trying again…');
    setTimeout(() => void enterArea(c, a, false), 4000);
    return;
  }
  loading = false;
  loadedAt = performance.now();
  renderInfo();
}

/* ---------- time of day and weather ---------- */

function currentWeather(): Weather {
  return weatherMode === 'live' ? live : { ...live, ...PRESET_WEATHER[weatherMode] };
}

/** The place's local clock (as a Date whose UTC fields read as local time), on the chosen date if there is one. */
function localNow(): Date {
  const now = new Date(Date.now() + currentWeather().utcOffset * 1000);
  if (dateChoice) now.setUTCFullYear(dateChoice.year, dateChoice.month, dateChoice.day);
  return now;
}

/** The local calendar date shown (a time-lapse past midnight is the next day). */
function shownDate(): { month: number; day: number } {
  const d = localNow();
  if (lapse && lapse.hour >= 24) d.setUTCDate(d.getUTCDate() + 1);
  return { month: d.getUTCMonth(), day: d.getUTCDate() };
}

function shownHour(): number {
  if (lapse) return lapse.hour % 24;
  if (timeMode !== 'live') return timeMode;
  const local = localNow();
  return local.getUTCHours() + local.getUTCMinutes() / 60;
}

function shownDay(): number {
  const today = localNow().getUTCDay();
  const base = dayMode === 'today' || dateChoice ? today : dayMode;
  // A time-lapse that runs past midnight carries on into the next day.
  return lapse && lapse.hour >= 24 ? (base + 1) % 7 : base;
}

/** The moment being shown: local hour and weekday, live or chosen. */
function moment(): Moment {
  const w = currentWeather();
  const wet = ['rain', 'drizzle', 'storm', 'snow'].includes(w.mood) ? w.intensity : 0;
  return { hour: shownHour(), weekday: shownDay(), wet };
}

/** The real instant for the moment shown (for the sun's position). */
function instant(): Date {
  if (timeMode === 'live' && !lapse) return new Date();
  const local = localNow();
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(midnight + shownHour() * 3600_000 - currentWeather().utcOffset * 1000);
}

let paletteSnow = 0;
/** Where the sun is for the moment shown (the model look's shadows follow it). */
let sun = { altitude: 45, azimuth: 160 };
function updateSky(force = false): void {
  sun = sunPosition(instant(), area.lat, area.lng);
  const d = Math.round(darkness(sun.altitude) * 100) / 100;
  if (!force && Math.abs(d - dark) < 0.01) return;
  dark = d;
  paletteSnow = Math.max(0, world.snow);
  if (styleReady) applyPalette(map, dark, world.theme, paletteSnow);
  document.body.classList.toggle('night', dark > 0.6);
}

let weatherAt = { area: '', at: 0 };
async function refreshWeather(force = false): Promise<void> {
  if (!force && weatherAt.area === area.id && Date.now() - weatherAt.at < 10 * 60_000) return;
  weatherAt = { area: area.id, at: Date.now() };
  try {
    live = await fetchWeather(area.lat, area.lng);
  } catch {
    live = { ...FALLBACK, text: 'Weather unavailable', utcOffset: solarOffset(area.lng) };
  }
  renderInfo();
}

function clockText(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = String(Math.floor((hour - Math.floor(hour)) * 60) % 60).padStart(2, '0');
  return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

function renderInfo(): void {
  const w = currentWeather();
  $('place').textContent = area.name;
  $('city').textContent = city.name;
  const sd = shownDate();
  const day = dateChoice ? ` · ${DAYS[shownDay()]} ${sd.day} ${MONTHS[sd.month]}` : dayMode === 'today' && !lapse ? '' : ` · ${DAYS[shownDay()]}`;
  const chosen = lapse ? ' (watching a day)' : timeMode === 'live' ? '' : ' (chosen)';
  $('clock').textContent = `${clockText(shownHour())}${day}${chosen}`;
  const temp = w.temperature === null ? '' : ` · ${Math.round(w.temperature)}°`;
  $('sky').textContent = `${w.text}${temp}${weatherMode === 'live' ? '' : ' (chosen)'}`;
  const fest = loading ? [] : world.festivals.filter((f) => f.id !== 'lanterns');
  $('festival').textContent = fest.map((f) => f.name).join(' · ');
  $('festival').hidden = !fest.length;
  $('lapse-stop').hidden = !lapse;
}

/* ---------- the loop ---------- */

let last = performance.now();
let lastSlow = 0;
let lastInput = performance.now();
for (const ev of ['pointerdown', 'pointermove', 'wheel', 'keydown', 'touchstart']) addEventListener(ev, () => (lastInput = performance.now()), { passive: true });
// Adaptive quality: if frames are slow while someone's watching, render fewer pixels.
const perf = { frames: 0, since: performance.now(), lowered: false, lowfx: false, shadowless: false };
/** When the current neighbourhood finished setting up. */
let loadedAt = Infinity;
const settled = (now: number) => entered && !loading && now - loadedAt > 6000;

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (document.hidden) {
    last = now;
    return;
  }
  // Background company: half the frame rate when unfocused or left alone for a while.
  const idle = now - lastInput > 12_000 && !lapse && !drifting;
  if ((!document.hasFocus() || idle) && now - last < 1000 / 30) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  if (lapse) {
    lapse.hour += (dt * 24) / LAPSE_SECONDS;
    if (lapse.hour - lapse.from >= 24) {
      timeMode = lapse.from % 24;
      lapse = null;
      save();
      if (openPanel === 'time') renderPanel('time');
    }
    updateSky();
  }

  const w = currentWeather();
  const precipitation = w.mood === 'snow' ? 'snow' : ['rain', 'drizzle', 'storm'].includes(w.mood) ? 'rain' : 'none';
  // The drift camera picks who to watch; with nobody about, the view slowly turns instead.
  if (drifting && entered && !loading && !drift.frame(now) && !follower.person && !map.isMoving()) map.setBearing(map.getBearing() + dt * 1.2);
  world.frame(dt, { dark: Math.max(0, dark), sun, precipitation, intensity: w.intensity, moment: moment(), pace: lapse ? LAPSE_PACE : 1, date: shownDate() });
  // Booms, a moment after each burst (sound is slower than light), panned to where it is on screen.
  for (const b of world.takeBangs()) {
    const s = map.project([b.lng, b.lat]);
    const c = map.getCenter();
    const away = metres(b, { lng: c.lng, lat: c.lat });
    sound.boom(Math.max(0.25, 1 - away / 1500) * b.size, Math.max(-0.8, Math.min(0.8, (s.x / innerWidth) * 2 - 1)), Math.min(2.5, away / 340));
  }
  if (Math.abs(Math.max(0, world.snow) - paletteSnow) > 0.03) updateSky(true);
  follower.frame(dt, now);
  room?.frame(dt);

  perf.frames++;
  if (now - perf.since > 4000) {
    const fps = (perf.frames * 1000) / (now - perf.since);
    // Only once the neighbourhood has settled (setting one up is always slow).
    if (!idle && settled(now) && document.hasFocus() && fps < 28) {
      // First the soft edges go, then the extra pixels, then (in the model look) the shadows.
      if (!perf.lowfx) {
        perf.lowfx = true;
        document.body.classList.add('lowfx');
      } else if (!perf.lowered && devicePixelRatio > 1) {
        perf.lowered = true;
        map.setPixelRatio(1);
      } else if (!perf.shadowless) {
        perf.shadowless = true;
        world.layer.setShadows(false);
      }
    }
    perf.frames = 0;
    perf.since = now;
  }

  if (now - lastSlow > (lapse ? 250 : 1000)) {
    lastSlow = now;
    updateSky();
    renderInfo();
    $('tint').style.background =
      precipitation === 'rain' ? `rgba(140, 150, 210, ${0.03 + w.intensity * 0.06})` : w.mood === 'fog' ? 'rgba(240,240,245,0.25)' : 'transparent';
    sound.setScene({ kind: precipitation, intensity: w.intensity }, Math.max(0, dark), world.view, world.accents);
    if (room) {
      room.weather(precipitation, w.intensity);
      room.setSound(sound.running);
      // Left alone for a while: back to your seat at the window.
      if (!room.seated && now - lastInput > SIT_AFTER) room.sit(true);
    }
    follower.render();
    if (!loading) {
      tellNotes(now, precipitation);
      tickAnimals(now);
      tickMoments(now);
    }
  }
}
requestAnimationFrame(frame);
setInterval(() => void refreshWeather(), 10 * 60_000);

/* ---------- welcome ---------- */

function enter(withSound: boolean): void {
  $('welcome').classList.add('gone');
  setTimeout(() => $('welcome').remove(), 700);
  if (withSound) void sound.start();
  // A timer carried on from last time: this click lets its bell ring.
  if (timer.running) bell.prime();
  entered = true;
  (room?.el ?? $('dock')).querySelector<HTMLButtonElement>('button[data-panel]')?.focus();
}
$('enter-sound').addEventListener('click', () => enter(true));
$('enter-quiet').addEventListener('click', () => enter(false));

/* ---------- dock and panels ---------- */

const pop = $('pop');
let openPanel: string | null = null;

const chip = (label: string, pressed: boolean, data: string, sub = '') =>
  `<button class="chip" aria-pressed="${pressed}" ${data}>${label}${sub ? `<small>${sub}</small>` : ''}</button>`;

function renderPanel(name: string): void {
  if (name === 'places') {
    pop.innerHTML = `<h2>Places</h2>${CITIES.map(
      (c) => `<h3>${c.name}</h3><div class="chips">${c.areas.map((a) => chip(a.name, c.id === city.id && a.id === area.id, `data-city="${c.id}" data-area="${a.id}"`, a.blurb)).join('')}</div>`,
    ).join('')}`;
  } else if (name === 'weather') {
    pop.innerHTML = `<h2>Weather</h2><div class="chips">${(['live', 'clear', 'rain', 'snow'] as WeatherMode[])
      .map((m) => chip(m === 'live' ? `Live: ${live.text}` : m[0].toUpperCase() + m.slice(1), m === weatherMode, `data-weather="${m}"`))
      .join('')}</div><p class="note">Live weather from Open-Meteo for ${area.name}.</p>`;
  } else if (name === 'time') {
    const hour = shownHour();
    pop.innerHTML = `<h2>Time of day</h2>
      <div class="chips">${chip('Live', timeMode === 'live' && !lapse, 'data-time="live"')}${QUICK_TIMES.map(([label, h]) => chip(label, timeMode === h && !lapse, `data-time="${h}"`)).join('')}</div>
      <label class="slider"><span id="time-out">${clockText(hour)}</span>
        <input type="range" id="time" min="0" max="23.75" step="0.25" value="${hour}" aria-label="Time of day"></label>
      <div class="chips days">${chip('Today', dayMode === 'today', 'data-day="today"')}${DAYS.map((d, i) => chip(d, dayMode === i, `data-day="${i}"`)).join('')}</div>
      <div class="chips" style="margin-top:12px">${chip(lapse ? 'Stop watching' : 'Watch a day', !!lapse, 'data-lapse="toggle"', lapse ? '' : `24 hours in ${LAPSE_SECONDS} seconds`)}${chip(notesOn ? 'Notes on' : 'Notes off', notesOn, 'data-notes="toggle"', "Little notes on what's happening")}</div>
      <p class="note">Light, crowds, traffic and lit windows follow the time and day: offices fill on weekday mornings, cafés at lunch, bars after dark (busiest on Friday and Saturday).</p>`;
  } else if (name === 'sound') {
    const on = sound.running;
    pop.innerHTML = `<h2>Sound</h2>
      <div class="chips" style="margin-bottom:12px">${chip(on ? 'Sound on' : 'Sound off', on, 'data-sound="toggle"')}</div>
      <div class="mixer">${(Object.keys(CHANNEL_LABELS) as Channel[])
        .map((c) => `<label>${CHANNEL_LABELS[c]}<input type="range" min="0" max="1" step="0.05" value="${sound.level(c)}" data-channel="${c}" aria-label="${CHANNEL_LABELS[c]} volume"></label>`)
        .join('')}</div>
      <p class="note">All sound is generated live and follows what's on screen: birds in parks, water by the river, traffic on busy roads, music near the bars at night.</p>`;
  } else if (name === 'timer') {
    const r = timer.running;
    pop.innerHTML = `<h2>Focus timer</h2>
      ${r ? `<p class="timer-left">${timer.minutesLeft} minute${timer.minutesLeft === 1 ? '' : 's'} left</p>` : ''}
      <div class="chips">${LENGTHS.map((m) => chip(`${m} min`, r?.minutes === m, `data-timer="${m}"`)).join('')}${r ? chip('Stop', false, 'data-timer="stop"') : ''}</div>
      <div class="chips" style="margin-top:12px">${chip('Hide the controls while it runs', timerFocus, 'data-timer-focus="toggle"')}</div>
      <p class="note">A soft chime and a warm glow when it's done, even with the sound off. That's all: no streaks, no totals.</p>`;
  } else if (name === 'menu') {
    // The café's menu card: everything that isn't on the sill.
    const installable = !$('install').hidden;
    pop.innerHTML = `<h2>Menu</h2>
      <div class="chips">${chip('Places', false, 'data-open="places"', 'Take another seat')}${chip('Weather', false, 'data-open="weather"', currentWeather().text)}${chip('Time of day', false, 'data-open="time"', clockText(shownHour()))}</div>
      <div class="chips" style="margin-top:12px">${chip(drifting ? 'Drifting' : 'Drift', drifting, 'data-drift="toggle"', 'Your eyes wander from person to person')}${installable ? chip('Install', false, 'data-install="go"', 'Keep Cozy City as an app') : ''}</div>
      <p class="note">The mug is your focus timer, the radio is the sound, and the curtain leaves just the town. Touch the town to get up and look around; leave it a while and you're back in your seat.</p>`;
  }
}

function closePanel(): void {
  pop.hidden = true;
  openPanel = null;
  document.querySelectorAll('[data-panel]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
}

function toggle(name: string, btn: HTMLElement): void {
  const same = openPanel === name;
  closePanel();
  if (same) return;
  openPanel = name;
  renderPanel(name);
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
}

$('dock').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (btn?.dataset.panel) toggle(btn.dataset.panel, btn);
});

/* ---------- the window seat (the model look) ---------- */

if (room) {
  // The things on the sill open the panels; the curtain is focus mode.
  room.el.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (btn?.dataset.panel) toggle(btn.dataset.panel, btn);
    else if (btn?.classList.contains('curtain')) setFocus(!focused());
  });
  // The note on the sill (where you are) is where you choose another seat.
  const note = $('info');
  note.tabIndex = 0;
  note.title = 'Take another seat';
  note.addEventListener('click', (e) => {
    if (!(e.target as HTMLElement).closest('button')) toggle('places', note);
  });
  note.addEventListener('keydown', (e) => {
    if (e.target === note && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      toggle('places', note);
    }
  });
  // Touch the town and you get up from the window; the seat button sits you back down.
  const standUp = (e: { originalEvent?: unknown }) => {
    if (room.seated && e.originalEvent) {
      closePanel();
      room.sit(false);
    }
  };
  for (const ev of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const) map.on(ev, standUp);
  room.seat.addEventListener('click', () => room.sit(true));
}

pop.addEventListener('click', async (e) => {
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!t) return;
  const d = t.dataset;
  if (d.open) {
    toggle(d.open, room?.el.querySelector('[data-panel="menu"]') ?? t);
    return;
  }
  if (d.install) {
    closePanel();
    $('install').click();
    return;
  }
  if (d.drift) setDrift(!drifting);
  else if (d.area) {
    const next = findArea(d.city, d.area);
    if (next.area.id !== area.id || next.city.id !== city.id) {
      closePanel();
      void enterArea(next.city, next.area);
    }
  } else if (d.weather) {
    weatherMode = d.weather as WeatherMode;
  } else if (d.time) {
    lapse = null;
    timeMode = d.time === 'live' ? 'live' : Number(d.time);
    updateSky(true);
  } else if (d.day) {
    dayMode = d.day === 'today' ? 'today' : Number(d.day);
    if (dateChoice) {
      dateChoice = null;
      void enterArea(city, area);
    }
  } else if (d.lapse) {
    if (lapse) lapse = null;
    else {
      const from = timeMode === 'live' ? shownHour() : timeMode;
      lapse = { hour: from, from };
    }
    updateSky(true);
  } else if (d.notes) {
    notesOn = !notesOn;
  } else if (d.sound) {
    if (sound.running) await sound.pause();
    else await sound.start();
  } else if (d.timer) {
    if (d.timer === 'stop') {
      timer.stop();
      bell.release();
    } else {
      // This click is what lets the bell ring later, even with the sound off.
      bell.prime();
      timer.start(Number(d.timer));
      if (timerFocus) {
        setFocus(true);
        focusFromTimer = true;
      }
    }
    tickTimer();
  } else if (d.timerFocus) {
    timerFocus = !timerFocus;
  }
  save();
  renderInfo();
  if (openPanel) renderPanel(openPanel);
});

pop.addEventListener('input', (e) => {
  const t = e.target as HTMLInputElement;
  if (t.id === 'time') {
    lapse = null;
    timeMode = Number(t.value);
    $('time-out').textContent = clockText(timeMode);
    pop.querySelectorAll('[data-time]').forEach((c) => c.setAttribute('aria-pressed', String(c.getAttribute('data-time') === String(timeMode))));
    updateSky(true);
    renderInfo();
    save();
    return;
  }
  if (t.dataset.channel) sound.setLevel(t.dataset.channel as Channel, Number(t.value));
});

$('lapse-stop').addEventListener('click', () => {
  lapse = null;
  updateSky(true);
  renderInfo();
  if (openPanel === 'time') renderPanel('time');
});

const driftBtn = $('drift');
function setDrift(on: boolean): void {
  drifting = on;
  drift.set(on);
  driftBtn.setAttribute('aria-pressed', String(on));
  // While drifting, the caption's button stops the drifting (otherwise it would just pick someone else).
  $('follow-stop').innerHTML = on ? 'Stop<span class="wide"> drifting</span>' : 'Stop';
  $('follow-stop').setAttribute('aria-label', on ? 'Stop drifting' : 'Stop following');
  save();
}
setDrift(drifting);
driftBtn.addEventListener('click', () => setDrift(!drifting));
hooks.setDrift = setDrift;
hooks.driftNext = () => drift.next();

addEventListener('hashchange', () => {
  const h = fromHash();
  const next = findArea(h.city, h.area);
  const nextDate = dateFromHash();
  const dateChanged = JSON.stringify(nextDate) !== JSON.stringify(dateChoice);
  dateChoice = nextDate;
  if (typeof h.time === 'number') timeMode = h.time;
  if (typeof h.day === 'number') dayMode = h.day;
  if (h.weather) weatherMode = h.weather;
  if (next.area.id !== area.id || next.city.id !== city.id || dateChanged) void enterArea(next.city, next.area);
  updateSky(true);
  renderInfo();
});

/* ---------- focus mode: just the town ---------- */

const unfocus = $('unfocus');
let hideTimer = 0;
/** A note that came up during focus mode, said when you come back. */
let heldNote: string | null = null;
/** Focus mode was turned on by the timer (so the timer turns it off when it's done). */
let focusFromTimer = false;
function setFocus(on: boolean): void {
  document.body.classList.toggle('focus', on);
  closePanel();
  unfocus.hidden = !on;
  if (!on) focusFromTimer = false;
  if (!on && heldNote) {
    say(heldNote);
    heldNote = null;
  }
}
$('focus').addEventListener('click', () => setFocus(true));
unfocus.addEventListener('click', () => setFocus(false));
addEventListener('pointermove', () => {
  if (!focused()) return;
  unfocus.classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => unfocus.classList.remove('show'), 2000);
});
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).matches('input, textarea')) return;
  if (e.key === 'f' || e.key === 'F') setFocus(!focused());
  if (e.key === 'Escape') {
    // One step back at a time: out of focus mode, close a panel, then stop following (and drifting).
    if (focused()) setFocus(false);
    else if (!pop.hidden) closePanel();
    else if (follower.person) stopFollowing();
    else if (room && !room.seated) room.sit(true);
  }
});

renderInfo();

/* ---------- the focus timer ---------- */

const bell = new Bell();
const glowEl = $('glow');
glowEl.addEventListener('animationend', () => glowEl.classList.remove('show'));
const timer = new FocusTimer((minutes) => {
  // Done: a soft bell (even with the sound off), a warm glow at the edges, the controls back.
  bell.ring();
  room?.ring();
  glowEl.classList.remove('show');
  void glowEl.offsetWidth;
  glowEl.classList.add('show');
  if (focusFromTimer && focused()) setFocus(false);
  focusFromTimer = false;
  toasts.show(`${minutes} minutes done. Nicely focused.`, { always: true });
  if (openPanel === 'timer') renderPanel('timer');
});
const timerRing = $('timer-ring');
function tickTimer(): void {
  timer.tick();
  const p = timer.progress;
  timerRing.hidden = p === null;
  room?.setTimer(p);
  if (p !== null) {
    timerRing.innerHTML = ring(p);
    timerRing.title = `Focus timer: ${timer.minutesLeft} min left`;
  }
  if (openPanel === 'timer' && p !== null) {
    const left = pop.querySelector('.timer-left');
    if (left) left.textContent = `${timer.minutesLeft} minute${timer.minutesLeft === 1 ? '' : 's'} left`;
  }
}
setInterval(tickTimer, 1000);
tickTimer();
timerRing.addEventListener('click', () => toggle('timer', $('dock').querySelector('[data-panel="timer"]')!));
hooks.finishTimer = () => {
  timer.finishNow();
  tickTimer();
};
hooks.bell = bell;

/* ---------- following someone, and saying hello to the cats and dogs ---------- */

map.on('click', (e) => {
  // A cat or dog first (they're small), then a person to follow.
  const pet = world.pickPet(e.point.x, e.point.y);
  if (pet) {
    if (pet.id === 'moment-cat') say('A cat up on the rooftop, watching the town go by.');
    else {
      const a = straysFor(city.theme, area.id).find((x) => x.id === pet.id);
      if (a) say(`${a.name}, ${a.title}. ${a.trait[0].toUpperCase()}${a.trait.slice(1)}.`);
    }
    return;
  }
  const p = world.pickPerson(e.point.x, e.point.y);
  if (p) follower.follow(p);
});
// Taking the camera (drag, turn, tilt) lets go of whoever you're watching; the drift camera waits a while.
const takeCamera = () => {
  follower.follow(null);
  drift.pause(performance.now());
};
map.on('dragstart', takeCamera);
map.on('rotatestart', (e) => e.originalEvent && takeCamera());
map.on('pitchstart', (e) => e.originalEvent && takeCamera());
function stopFollowing(): void {
  if (drifting) setDrift(false);
  follower.follow(null);
}
$('follow-stop').addEventListener('click', stopFollowing);
// A pointing hand over people and animals you can tap.
let hoverAt = 0;
map.on('mousemove', (e) => {
  const now = performance.now();
  if (now - hoverAt < 120) return;
  hoverAt = now;
  $('map').classList.toggle('pickable', !!(world.pickPet(e.point.x, e.point.y) || world.pickPerson(e.point.x, e.point.y)));
});

/** Now and then one of the neighbourhood's cats or dogs wanders by. */
function tickAnimals(now: number): void {
  const id = world.petTick(now / 1000);
  const a = id ? straysFor(city.theme, area.id).find((x) => x.id === id) : null;
  if (a && notesOn && !focused()) say(`${a.name}, ${a.title}, is out for a wander.`);
}
hooks.bringPet = (i = 0) => {
  const a = straysFor(city.theme, area.id).filter((x) => !world.pets?.napping.includes(x.id))[i];
  return a && world.pets?.bring(a) ? a.id : null;
};

/* ---------- notes ---------- */

const notes = new Notes();
const startedAt = performance.now();
/** New Year's Eve notes (temple bells, Happy New Year) on the nights they belong to. */
function specialNotes(): { at: number; id: string; text: string }[] {
  const d = shownDate();
  if (d.month === 11 && d.day === 31) return newYearNotes(city.theme, area.id).filter((n) => n.at > 12);
  if (d.month === 0 && d.day === 1) return newYearNotes(city.theme, area.id).filter((n) => n.at < 12);
  return [];
}
function tellNotes(now: number, precipitation: 'none' | 'rain' | 'snow'): void {
  const local = localNow();
  const note = notes.check(
    {
      hour: shownHour(),
      weekday: shownDay(),
      day: dayMode === 'today' && timeMode === 'live' && !lapse ? local.toISOString().slice(0, 10) : `d${shownDay()}`,
      area: area.id,
      categories: new Set(world.placeList.map((p) => p.category)),
      precipitation,
      festivals: world.festivals.filter((f) => f.id !== 'lanterns').map((f) => f.name),
      fireworks: nextShow(city.theme, area.id, shownDate(), shownHour()),
      specials: specialNotes(),
    },
    now / 1000,
  );
  if (note && notesOn && !focused()) say(note.text);
  else if (!tipped && now - startedAt > 25_000 && map.getZoom() > 17) {
    tipped = true;
    save();
    say('Tip: tap anyone to follow them around.');
  }
}

/* ---------- rare little moments ---------- */

/** On screen (well inside the edges), close enough to see. */
function visible(p: { lng: number; lat: number }, minZoom = 16.4): boolean {
  if (map.getZoom() < minZoom) return false;
  const s = map.project([p.lng, p.lat]);
  return s.x > innerWidth * 0.08 && s.x < innerWidth * 0.92 && s.y > innerHeight * 0.06 && s.y < innerHeight * 0.88;
}

const MOMENT_NOTES: Record<MomentKind, (name?: string) => string> = {
  busker: (n) => `A busker is drawing a crowd${n ? ` near ${n}` : ''}.`,
  wedding: (n) => `Wedding photos${n ? ` outside ${n}` : ''}: the guests are gathering.`,
  'rooftop-cat': () => 'Somewhere up on a rooftop, a cat is watching the town.',
  kites: () => 'Kites are up in the park.',
};

function tickMoments(now: number): void {
  const kind = world.momentTick(now / 1000, { hour: shownHour(), weekday: shownDay(), wet: moment().wet });
  if (kind && notesOn && !focused()) say(MOMENT_NOTES[kind](world.moments?.current?.name));
  // The busker's guitar, when they're on screen.
  const m = world.moments?.current;
  sound.setBusker(m?.kind === 'busker' && visible(m.where, 15.5) ? Math.min(1, (map.getZoom() - 15.5) / 2) : 0);
}

setupInstall($<HTMLButtonElement>('install'));

// Sound keeps playing when the tab is hidden: it's meant to be background company.
// Only drawing pauses (see the loop), which is where the battery goes.
