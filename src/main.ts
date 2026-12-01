import './style.css';
import { CHANNEL_LABELS, Soundscape, type Channel } from './audio.ts';
import { CITIES, findArea, type Area, type City } from './cities.ts';
import type { Moment } from './life/schedule.ts';
import { applyPalette, createMap, prepareStyle } from './map.ts';
import { darkness, sunAltitude } from './sky.ts';
import { metres } from './sim.ts';
import { FALLBACK, fetchWeather, PRESET_WEATHER, type Weather } from './weather.ts';
import { World } from './world.ts';

/** 'live' follows the real clock where you're looking; a number is a chosen local hour (0–24). */
type TimeMode = 'live' | number;
/** 'today' is the real local day; a number picks a weekday (0 Sunday … 6 Saturday). */
type DayMode = 'today' | number;
type WeatherMode = 'live' | keyof typeof PRESET_WEATHER;
const QUICK_TIMES: [string, number][] = [['Morning', 9], ['Noon', 13], ['Sunset', 19], ['Night', 23]];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** "Watch a day": 24 hours in this many seconds. */
const LAPSE_SECONDS = 60;
/** How much faster crowds turn over during a time-lapse (they can't keep up at 1,440×). */
const LAPSE_PACE = 8;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/* ---------- state: saved conveniences, overridden by a shared link ---------- */

interface Saved {
  city: string;
  area: string;
  time: TimeMode;
  day: DayMode;
  weather: WeatherMode;
  drift: boolean;
}
const saved: Partial<Saved> = (() => {
  try {
    return JSON.parse(localStorage.getItem('cozy-city') ?? '{}') as Partial<Saved>;
  } catch {
    return {};
  }
})();

/** Links look like #tokyo/ueno?t=21.5&d=5&w=rain. */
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
let drift = start.drift ?? false;
/** Running time-lapse: the hour shown and where it started. */
let lapse: { hour: number; from: number } | null = null;
let live: Weather = { ...FALLBACK, utcOffset: solarOffset(area.lng) };
let dark = -1;
let loading = true;

function save(): void {
  try {
    localStorage.setItem('cozy-city', JSON.stringify({ city: city.id, area: area.id, time: timeMode, day: dayMode, weather: weatherMode, drift }));
  } catch {
    /* private mode: fine, nothing remembered */
  }
  // The address is always a link to what you're looking at.
  const q = new URLSearchParams();
  if (timeMode !== 'live') q.set('t', String(timeMode));
  if (dayMode !== 'today') q.set('d', String(dayMode));
  if (weatherMode !== 'live') q.set('w', weatherMode);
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
// Development only: poke at the world from the browser console or tests.
// Development (or ?debug in the address, for the automated checks): poke at the world from the console.
if (import.meta.env.DEV || new URLSearchParams(location.search).has('debug')) Object.assign(window, { __cozy: { map, world } });

/** Zoomed out just far enough to see the whole neighbourhood. */
function minZoomFor(a: Area): number {
  const fit = Math.min(innerWidth, innerHeight);
  const mpp = (a.radius * 2.2) / fit;
  const z = Math.log2((40_075_016.686 * Math.cos((a.lat * Math.PI) / 180)) / (512 * mpp));
  return Math.max(14.5, Math.min(16.5, z));
}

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
  city = c;
  area = a;
  loading = true;
  save();
  renderInfo();
  curtain(true, `Setting up ${a.name}…`);
  if (fade) await new Promise((r) => setTimeout(r, 450));
  map.setMinZoom(null);
  map.jumpTo({ center: [a.lng, a.lat], zoom: a.zoom, pitch: a.pitch, bearing: a.bearing });
  map.setMinZoom(minZoomFor(a));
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
  renderInfo();
}

/* ---------- time of day and weather ---------- */

function currentWeather(): Weather {
  return weatherMode === 'live' ? live : { ...live, ...PRESET_WEATHER[weatherMode] };
}

/** The place's local clock (as a Date whose UTC fields read as local time). */
function localNow(): Date {
  return new Date(Date.now() + currentWeather().utcOffset * 1000);
}

function shownHour(): number {
  if (lapse) return lapse.hour % 24;
  if (timeMode !== 'live') return timeMode;
  const local = localNow();
  return local.getUTCHours() + local.getUTCMinutes() / 60;
}

function shownDay(): number {
  const today = localNow().getUTCDay();
  const base = dayMode === 'today' ? today : dayMode;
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

function updateSky(force = false): void {
  const alt = sunAltitude(instant(), area.lat, area.lng);
  const d = Math.round(darkness(alt) * 100) / 100;
  if (!force && Math.abs(d - dark) < 0.01) return;
  dark = d;
  if (styleReady) applyPalette(map, dark, world.theme);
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
  const day = dayMode === 'today' && !lapse ? '' : ` · ${DAYS[shownDay()]}`;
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
const perf = { frames: 0, since: performance.now(), lowered: false };

function frame(now: number): void {
  requestAnimationFrame(frame);
  if (document.hidden) {
    last = now;
    return;
  }
  // Background company: half the frame rate when unfocused or left alone for a while.
  const idle = now - lastInput > 12_000 && !lapse && !drift;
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
  if (drift && !map.isMoving()) map.setBearing(map.getBearing() + dt * 1.2);
  world.frame(dt, { dark: Math.max(0, dark), precipitation, intensity: w.intensity, moment: moment(), pace: lapse ? LAPSE_PACE : 1 });

  perf.frames++;
  if (now - perf.since > 4000) {
    const fps = (perf.frames * 1000) / (now - perf.since);
    if (!idle && document.hasFocus() && fps < 28 && !perf.lowered && devicePixelRatio > 1) {
      perf.lowered = true;
      map.setPixelRatio(1);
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
  }
}
requestAnimationFrame(frame);
setInterval(() => void refreshWeather(), 10 * 60_000);

/* ---------- welcome ---------- */

function enter(withSound: boolean): void {
  $('welcome').classList.add('gone');
  setTimeout(() => $('welcome').remove(), 700);
  if (withSound) void sound.start();
  $<HTMLButtonElement>('dock').querySelector('button')?.focus();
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
      <div class="chips" style="margin-top:12px">${chip(lapse ? 'Stop watching' : 'Watch a day', !!lapse, 'data-lapse="toggle"', lapse ? '' : `24 hours in ${LAPSE_SECONDS} seconds`)}</div>
      <p class="note">Light, crowds, traffic and lit windows follow the time and day: offices fill on weekday mornings, the zoo empties at closing, bars fill after dark (busiest on Friday and Saturday).</p>`;
  } else if (name === 'sound') {
    const on = sound.running;
    pop.innerHTML = `<h2>Sound</h2>
      <div class="chips" style="margin-bottom:12px">${chip(on ? 'Sound on' : 'Sound off', on, 'data-sound="toggle"')}</div>
      <div class="mixer">${(Object.keys(CHANNEL_LABELS) as Channel[])
        .map((c) => `<label>${CHANNEL_LABELS[c]}<input type="range" min="0" max="1" step="0.05" value="${sound.level(c)}" data-channel="${c}" aria-label="${CHANNEL_LABELS[c]} volume"></label>`)
        .join('')}</div>
      <p class="note">All sound is generated live and follows what's on screen: birds in parks, water by the river, traffic on busy roads, music near the bars at night.</p>`;
  }
}

function toggle(name: string, btn: HTMLElement): void {
  const same = openPanel === name;
  document.querySelectorAll('#dock [data-panel]').forEach((b) => b.setAttribute('aria-expanded', 'false'));
  if (same) {
    pop.hidden = true;
    openPanel = null;
    return;
  }
  openPanel = name;
  renderPanel(name);
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
}

$('dock').addEventListener('click', (e) => {
  const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (btn?.dataset.panel) toggle(btn.dataset.panel, btn);
});

function startLapse(): void {
  const from = timeMode === 'live' ? shownHour() : timeMode;
  lapse = { hour: from, from };
}

pop.addEventListener('click', async (e) => {
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!t) return;
  if (t.dataset.area) {
    const next = findArea(t.dataset.city, t.dataset.area);
    if (next.area.id !== area.id || next.city.id !== city.id) {
      pop.hidden = true;
      openPanel = null;
      void enterArea(next.city, next.area);
    }
  } else if (t.dataset.weather) {
    weatherMode = t.dataset.weather as WeatherMode;
  } else if (t.dataset.time) {
    lapse = null;
    timeMode = t.dataset.time === 'live' ? 'live' : Number(t.dataset.time);
    updateSky(true);
  } else if (t.dataset.day) {
    dayMode = t.dataset.day === 'today' ? 'today' : Number(t.dataset.day);
  } else if (t.dataset.lapse) {
    if (lapse) lapse = null;
    else startLapse();
    updateSky(true);
  } else if (t.dataset.sound) {
    if (sound.running) await sound.pause();
    else await sound.start();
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
driftBtn.setAttribute('aria-pressed', String(drift));
driftBtn.addEventListener('click', () => {
  drift = !drift;
  driftBtn.setAttribute('aria-pressed', String(drift));
  save();
});

addEventListener('hashchange', () => {
  const h = fromHash();
  const next = findArea(h.city, h.area);
  if (typeof h.time === 'number') timeMode = h.time;
  if (typeof h.day === 'number') dayMode = h.day;
  if (h.weather) weatherMode = h.weather;
  if (next.area.id !== area.id || next.city.id !== city.id) void enterArea(next.city, next.area);
  updateSky(true);
  renderInfo();
});

/* ---------- focus mode: just the city ---------- */

const unfocus = $('unfocus');
let hideTimer = 0;
function setFocus(on: boolean): void {
  document.body.classList.toggle('focus', on);
  pop.hidden = true;
  openPanel = null;
  unfocus.hidden = !on;
}
$('focus').addEventListener('click', () => setFocus(true));
unfocus.addEventListener('click', () => setFocus(false));
addEventListener('pointermove', () => {
  if (!document.body.classList.contains('focus')) return;
  unfocus.classList.add('show');
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => unfocus.classList.remove('show'), 2000);
});
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).matches('input, textarea')) return;
  if (e.key === 'f' || e.key === 'F') setFocus(!document.body.classList.contains('focus'));
  if (e.key === 'Escape') {
    if (!pop.hidden) {
      pop.hidden = true;
      openPanel = null;
    } else setFocus(false);
  }
});

addEventListener('resize', () => map.setMinZoom(minZoomFor(area)));
renderInfo();

// Sound keeps playing when the tab is hidden: it's meant to be background company.
// Only drawing pauses (see the loop), which is where the battery goes.
