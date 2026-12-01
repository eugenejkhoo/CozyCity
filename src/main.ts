import './style.css';
import { CHANNEL_LABELS, Soundscape, type Channel } from './audio.ts';
import { CITIES, findArea, type Area, type City } from './cities.ts';
import type { Moment } from './life/schedule.ts';
import { applyPalette, createMap, prepareStyle } from './map.ts';
import { darkness, sunAltitude } from './sky.ts';
import { metres } from './sim.ts';
import { FALLBACK, fetchWeather, PRESET_WEATHER, type Weather } from './weather.ts';
import { World } from './world.ts';
import { caption } from './life/captions.ts';
import type { Person } from './life/crowd.ts';
import { Notes } from './notes.ts';
import { newYearNotes, nextShow } from './culture/fireworks.ts';
import { straysFor, type Stray } from './culture/strays.ts';
import { dayKey, Journal, type Pet } from './journal.ts';
import { hashOf } from './culture/strays.ts';
import { adoptCard, journalView, settings as settingsView, shelter } from './ui/journal.ts';
import { stampBook } from './ui/stamps.ts';
import { diary, makeRoutine, residentName, stopAt, type ResidentSpec } from './life/resident.ts';
import { residentCard, residentView, growView, ring } from './ui/journal.ts';
import { GROWTH, GROWTH_NAMES, nextGrowth } from './life/growth.ts';
import { makePostcard } from './ui/postcard.ts';
import { stampImage } from './ui/stamps.ts';
import { CITY_COLOUR } from './culture/stamps.ts';
import { HISTORY_AREAS, milestoneAt, paved, START_YEAR, thisYear, type HistoryFile } from './history/timeline.ts';
import { catalogue, landmarkStamp, momentStamp, placeStamp, seasonalStamps } from './culture/stamps.ts';
import { showAt } from './culture/fireworks.ts';
import type { MomentKind } from './life/moments.ts';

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
  /** Little notes about what's happening. */
  notes: boolean;
  /** The "tap someone to follow them" tip has been shown. */
  tipped: boolean;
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

/** Links look like #tokyo/ueno?t=21.5&d=5&w=rain (and &date=2026-12-31). */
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
let notesOn = start.notes ?? true;
let tipped = start.tipped ?? false;
/** Running time-lapse: the hour shown and where it started. */
let lapse: { hour: number; from: number } | null = null;
let live: Weather = { ...FALLBACK, utcOffset: solarOffset(area.lng) };
let dark = -1;
let loading = true;
/** "Watch it grow": a playback under way (the year shown, playing or paused), one asked for by a link, and what's drawn. */
let playback: { year: number; playing: boolean; caption: string } | null = null;
let pendingHistory: number | null = (() => {
  const m = location.hash.match(/[?&]history=(\d{4})/);
  return m ? Math.max(START_YEAR, Math.min(thisYear(), Number(m[1]))) : null;
})();
let palettePaved = 1;
let shownYear = -1;

function save(): void {
  try {
    localStorage.setItem('cozy-city', JSON.stringify({ city: city.id, area: area.id, time: timeMode, day: dayMode, weather: weatherMode, drift, notes: notesOn, tipped }));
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
  follow(null);
  endHistory();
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
  $('history-open').hidden = !HISTORY_AREAS.has(a.id);
  if (pendingHistory !== null && HISTORY_AREAS.has(a.id)) void startHistory(pendingHistory);
  pendingHistory = null;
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
  // "Watch it grow" holds a late-afternoon light (no day and night flicker at a year a second).
  if (playback) return 17;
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
function updateSky(force = false): void {
  const alt = sunAltitude(instant(), area.lat, area.lng);
  // "Watch it grow" plays in a warm, clear afternoon light whatever the season.
  const d = playback ? 0.1 : Math.round(darkness(alt) * 100) / 100;
  if (!force && Math.abs(d - dark) < 0.01) return;
  dark = d;
  if (styleReady) applyPalette(map, dark, world.theme, Math.max(0, world.snow), playback ? paved(playback.year) : 1);
  palettePaved = playback ? paved(playback.year) : 1;
  paletteSnow = Math.max(0, world.snow);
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
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const sd = shownDate();
  const day = dateChoice ? ` · ${DAYS[shownDay()]} ${sd.day} ${MONTHS[sd.month]}` : dayMode === 'today' && !lapse ? '' : ` · ${DAYS[shownDay()]}`;
  const chosen = lapse ? ' (watching a day)' : timeMode === 'live' ? '' : ' (chosen)';
  $('clock').textContent = `${clockText(shownHour())}${day}${chosen}`;
  const temp = w.temperature === null ? '' : ` · ${Math.round(w.temperature)}°`;
  $('sky').textContent = `${w.text}${temp}${weatherMode === 'live' ? '' : ' (chosen)'}`;
  const fest = loading || playback ? [] : world.festivals.filter((f) => f.id !== 'lanterns');
  if (playback) {
    $('clock').textContent = 'From 1800 to today';
    $('sky').textContent = 'A year every second';
  }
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
  if (drift && !followed && !map.isMoving()) map.setBearing(map.getBearing() + dt * 1.2);
  world.frame(dt, { dark: Math.max(0, dark), precipitation, intensity: w.intensity, moment: moment(), pace: lapse ? LAPSE_PACE : 1, date: shownDate() });
  // Booms, a moment after each burst (sound is slower than light), panned to where it is on screen.
  for (const b of world.takeBangs()) {
    const s = map.project([b.lng, b.lat]);
    const c = map.getCenter();
    const away = metres(b, { lng: c.lng, lat: c.lat });
    sound.boom(Math.max(0.25, 1 - away / 1500) * b.size, Math.max(-0.8, Math.min(0.8, (s.x / innerWidth) * 2 - 1)), Math.min(2.5, away / 340));
  }
  if (Math.abs(Math.max(0, world.snow) - paletteSnow) > 0.03) updateSky(true);
  if (followed) followCamera(dt, now);
  if (playback) stepHistory(dt);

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
    if (followed) renderFollow();
    if (!loading) {
      tellNotes(now, precipitation);
      tickPets();
      tickResident();
      tickMoments(now);
      tickStamps((now - lastStampTick) / 1000);
      lastStampTick = now;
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
      <div class="chips" style="margin-top:12px">${chip(lapse ? 'Stop watching' : 'Watch a day', !!lapse, 'data-lapse="toggle"', lapse ? '' : `24 hours in ${LAPSE_SECONDS} seconds`)}${chip(notesOn ? 'Notes on' : 'Notes off', notesOn, 'data-notes="toggle"', 'Little notes on what\'s happening')}</div>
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
    if (dateChoice) {
      dateChoice = null;
      void enterArea(city, area);
    }
  } else if (t.dataset.lapse) {
    if (lapse) lapse = null;
    else startLapse();
    updateSky(true);
  } else if (t.dataset.notes) {
    notesOn = !notesOn;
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

/* ---------- focus mode: just the city ---------- */

const unfocus = $('unfocus');
let hideTimer = 0;
function setFocus(on: boolean): void {
  document.body.classList.toggle('focus', on);
  pop.hidden = true;
  openPanel = null;
  unfocus.hidden = !on;
  // Focus mode hides the whole interactive layer too.
  if (on) {
    closeJournal();
    closeAdopt();
  } else if (heldNote) {
    showToast(heldNote);
    heldNote = null;
  }
  tickPets();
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
    if (!journalBox.hidden) closeJournal();
    else if (!adoptBox.hidden) closeAdopt();
    else if (followed) follow(null);
    else if (!pop.hidden) {
      pop.hidden = true;
      openPanel = null;
    } else setFocus(false);
  }
});

addEventListener('resize', () => map.setMinZoom(minZoomFor(area)));
renderInfo();

/* ---------- follow a townsperson ---------- */

let followed: Person | null = null;
let followSince = 0;
const followBox = $('follow');

function follow(p: Person | null, how = ''): void {
  followed = p;
  followSince = performance.now();
  document.body.classList.toggle('following', !!p);
  followBox.hidden = !p;
  if (p) {
    pop.hidden = true;
    openPanel = null;
    renderFollow(how);
  }
}

function renderFollow(prefix = ''): void {
  if (!followed) return;
  $('follow-dot').style.background = followed.colour;
  const text = caption(world.doing(followed), world.placeList, shownHour());
  const mine = followed === world.residentPerson && journal.data.resident;
  const who = mine ? `${journal.data.resident!.name}: ` : '';
  $('follow-text').textContent = prefix ? `${prefix} ${text[0].toLowerCase()}${text.slice(1)}` : `${who}${mine ? text[0].toLowerCase() + text.slice(1) : text}`;
  // Adopt them (part of the interactive layer), unless they're already yours.
  $('follow-adopt').hidden = !interactive() || !!mine;
}

/** Keep them in view: glide after them, turning to look where they're going. */
function followCamera(dt: number, now: number): void {
  const p = followed!;
  const at = world.whereIs(p);
  const doing = world.doing(p);
  if ((!at || (doing.leaving && p.alpha < 0.7)) && p === world.residentPerson && journal.data.resident) {
    // Your resident went inside (home, or work): let them be.
    const r = journal.data.resident;
    follow(null);
    showToast(`${r.name} has gone inside. ${statusOf(r)}`);
    return;
  }
  if (!at || (doing.leaving && p.alpha < 0.7)) {
    // Home: on to someone nearby.
    const c = map.getCenter();
    const next = world.nearestPerson(c.lng, c.lat, p);
    follow(next, 'They went home. Now someone nearby:');
    if (!next) showToast('They went home.');
    return;
  }
  const c = map.getCenter();
  const k = 1 - Math.exp(-dt * 3);
  // Look where they're going; once they stop, over their shoulder at what they're facing,
  // so they're never hidden behind the building in front of them.
  let bearing = map.getBearing();
  const want = 90 - (at.heading * 180) / Math.PI;
  const diff = ((want - bearing + 540) % 360) - 180;
  bearing += diff * (1 - Math.exp(-dt * (at.walking ? 0.7 : 0.5)));
  // Ease in close for the first couple of seconds; after that the zoom is yours.
  const easing = now - followSince < 2500;
  map.jumpTo({
    center: [c.lng + (at.lng - c.lng) * k, c.lat + (at.lat - c.lat) * k],
    bearing,
    ...(easing ? { zoom: map.getZoom() + (Math.max(19.2, Math.min(map.getZoom(), 20)) - map.getZoom()) * k, pitch: map.getPitch() + (48 - map.getPitch()) * k } : {}),
  });
}

map.on('click', (e) => {
  // A pet first (they're small), then a person to follow.
  const pet = interactive() ? world.pickPet(e.point.x, e.point.y) : null;
  if (pet) {
    if (pet.id === 'moment-cat') showToast('A cat up on the rooftop, watching the town go by.');
    else if (pet.stray) {
      const s = straysFor(city.theme, area.id).find((x) => x.id === pet.id);
      if (s && !journal.has(s.id)) openAdopt(s);
    } else {
      const mine = journal.data.pets.find((x) => x.id === pet.id);
      if (mine) showToast(`${mine.name} is having a nap${mine.kind === 'cat' ? ' on the windowsill' : ' on the doorstep'}.`);
    }
    return;
  }
  const p = world.pickPerson(e.point.x, e.point.y);
  if (p) follow(p);
});
map.on('dragstart', () => follow(null));
$('follow-stop').addEventListener('click', () => follow(null));
// A pointing hand over people you can follow.
let hoverAt = 0;
map.on('mousemove', (e) => {
  const now = performance.now();
  if (now - hoverAt < 120) return;
  hoverAt = now;
  $('map').classList.toggle('pickable', !!((interactive() && world.pickPet(e.point.x, e.point.y)) || world.pickPerson(e.point.x, e.point.y)));
});

/* ---------- notes ---------- */

const notes = new Notes();
const toast = $('toast');
let toastTimer = 0;
/** Small notes, one at a time: if one is showing, the next waits its turn (and stale ones are dropped). */
const toastQueue: { text: string; at: number }[] = [];
let toastBusy = false;
function showToast(text: string): void {
  if (toastQueue.some((t) => t.text === text) || toast.textContent === text && toastBusy) return;
  toastQueue.push({ text, at: performance.now() });
  if (!toastBusy) nextToast();
}
function nextToast(): void {
  while (toastQueue.length && performance.now() - toastQueue[0].at > 60_000) toastQueue.shift();
  const next = toastQueue.shift();
  if (!next) {
    toastBusy = false;
    return;
  }
  toastBusy = true;
  toast.textContent = next.text;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.remove('show');
    window.setTimeout(nextToast, 700);
  }, 5200);
}
const startedAt = performance.now();
/** New Year's Eve notes (temple bells, the ball drop, Happy New Year) on the nights they belong to. */
function specialNotes(): { at: number; id: string; text: string }[] {
  const d = shownDate();
  if (d.month === 11 && d.day === 31) return newYearNotes(city.theme, area.id).filter((n) => n.at > 12);
  if (d.month === 0 && d.day === 1) return newYearNotes(city.theme, area.id).filter((n) => n.at < 12);
  return [];
}
function tellNotes(now: number, precipitation: 'none' | 'rain' | 'snow'): void {
  if (playback) return;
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
  if (note && notesOn && !document.body.classList.contains('focus')) showToast(note.text);
  else if (!tipped && now - startedAt > 25_000 && map.getZoom() > 17) {
    tipped = true;
    save();
    showToast('Tip: tap anyone to follow them around.');
  }
}

/* ---------- the journal: strays, your shelter, settings ---------- */

const journal = new Journal();
// Cozy City Plus (cosmetic extras) has no payments yet: a link with ?plus switches it on in this browser, ?plus=0 off.
{
  const q = new URLSearchParams(location.search);
  if (q.has('plus')) {
    journal.data.plus = q.get('plus') !== '0';
    journal.save();
  }
}
// For the automated checks (with ?debug): bring a stray now, and see the journal.
if ('__cozy' in window)
  Object.assign((window as unknown as { __cozy: object }).__cozy, {
    journal,
    bringStray: (i = 0) => {
      const s = straysFor(city.theme, area.id).filter((x) => !journal.has(x.id))[i];
      return s && world.pets?.bring(s) ? s.id : null;
    },
  });
const adoptBox = $('adopt');
const journalBox = $('journal');
let adopting: Stray | null = null;
let journalTab = 'shelter';

/** The interactive layer is on (and not hidden by focus mode). */
const interactive = () => journal.data.settings.interactive && !document.body.classList.contains('focus') && !playback;
const areaName = (id: string) => CITIES.flatMap((c) => c.areas).find((a) => a.id === id)?.name ?? id;

/** Strays turn up now and then; your pets nap around town. */
function tickPets(): void {
  if (loading) return;
  world.setGrowth(journal.data.sessions.done[area.id] ?? 0);
  if (!interactive() || !journal.on('strays')) world.pets?.shoo();
  else {
    const today = dayKey();
    const candidates = straysFor(city.theme, area.id).filter((s) => !journal.has(s.id) && journal.metOn(s.id) !== today && (!s.rare || journal.data.plus));
    const s = world.strayTick(performance.now() / 1000, candidates);
    if (s) journal.meet(s.id, today);
  }
  world.showPets(interactive() && journal.on('pets') ? petsAround() : []);
}

/** Up to three of your pets around this neighbourhood: ones from here first, a different few each day. */
function petsAround(): Pet[] {
  const day = dayKey();
  return journal.data.pets
    .filter((p) => p.around)
    .map((p) => ({ p, score: (p.area === area.id ? 2 : 0) + (p.city === city.id ? 1 : 0) + hashOf(`${day}:${p.id}`) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ p }) => ({ ...p, collar: journal.data.plus ? p.collar : undefined }));
}

function openAdopt(s: Stray): void {
  adopting = s;
  adoptBox.innerHTML = adoptCard(s, areaName(s.area), { full: journal.full, capacity: journal.capacity });
  adoptBox.hidden = false;
  (adoptBox.querySelector('[data-adopt="yes"]') as HTMLElement | null)?.focus();
}
function closeAdopt(): void {
  adoptBox.hidden = true;
  adopting = null;
}
adoptBox.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!t) return;
  if (t.dataset.journal) {
    closeAdopt();
    openJournal(t.dataset.journal);
  } else if (t.dataset.adopt === 'later') closeAdopt();
  else if (t.dataset.adopt === 'yes' && adopting) {
    const s = adopting;
    const name = ($<HTMLInputElement>('adopt-name').value.trim() || s.name).slice(0, 24);
    if (journal.adopt({ id: s.id, kind: s.kind, name, pattern: s.pattern, trait: s.trait, city: city.id, area: s.area, title: s.title }, dayKey())) {
      world.pets?.adopted(s.id);
      showToast(`${name} has a home now. Say hello in your shelter.`);
    }
    closeAdopt();
  }
});
adoptBox.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.target as HTMLElement).id === 'adopt-name') (adoptBox.querySelector('[data-adopt="yes"]') as HTMLButtonElement | null)?.click();
});

const TABS: [string, string][] = [
  ['shelter', 'Shelter'],
  ['resident', 'Resident'],
  ['grow', 'Grow'],
  ['stamps', 'Stamps'],
  ['settings', 'Settings'],
];
function renderJournal(): void {
  const body =
    journalTab === 'settings'
      ? settingsView(journal)
      : journalTab === 'stamps'
        ? stampBook(journal.data.stamps)
        : journalTab === 'grow'
          ? growView(growModel())
          : journalTab === 'resident'
          ? residentView(residentModel(), residentLocal(journal.data.resident).toISOString().slice(0, 10))
          : shelter(journal, (p) => areaName(p.area));
  journalBox.querySelector('.sheet')!.innerHTML = journalView(journalTab, body, TABS);
}
function openJournal(tab = journalTab): void {
  journalTab = tab;
  pop.hidden = true;
  openPanel = null;
  renderJournal();
  journalBox.hidden = false;
  (journalBox.querySelector('[aria-selected="true"]') as HTMLElement | null)?.focus();
}
function closeJournal(): void {
  journalBox.hidden = true;
}
$('journal-open').addEventListener('click', () => (journalBox.hidden ? openJournal() : closeJournal()));
journalBox.addEventListener('click', (e) => {
  if (e.target === journalBox) return closeJournal();
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!t) return;
  const d = t.dataset;
  if (d.journalClose !== undefined) return closeJournal();
  if (d.tab) journalTab = d.tab;
  else if (d.around) journal.update(d.around, { around: !journal.data.pets.find((p) => p.id === d.around)?.around });
  else if (d.collar && d.pet) journal.update(d.pet, { collar: d.collar });
  else if (d.rename) {
    const pet = journal.data.pets.find((p) => p.id === d.rename);
    const h3 = t.closest('.pet')?.querySelector('h3');
    if (pet && h3) {
      h3.innerHTML = `<input class="rename" maxlength="24" aria-label="New name">`;
      const input = h3.querySelector('input')!;
      input.value = pet.name;
      input.focus();
      input.select();
      const done = () => {
        journal.update(pet.id, { name: input.value.trim().slice(0, 24) || pet.name });
        renderJournal();
      };
      input.addEventListener('blur', done, { once: true });
      input.addEventListener('keydown', (k) => k.key === 'Enter' && input.blur());
      return;
    }
  } else if (d.decor) {
    const set = new Set(journal.data.decor);
    if (set.has(d.decor)) set.delete(d.decor);
    else set.add(d.decor);
    journal.data.decor = [...set];
    journal.save();
  } else if (d.session) {
    startSession(Number(d.session));
    if (journal.data.sessions.focusMode) return;
  } else if (d.showGrowth !== undefined) {
    // From above, so nothing stands in the way.
    const spot = world.growthSpot((journal.data.sessions.done[area.id] ?? 1) - 1);
    closeJournal();
    if (spot) map.easeTo({ center: [spot.lng, spot.lat], zoom: 19.4, pitch: 8, duration: 1600 });
    return;
  } else if (d.sessionStop !== undefined) {
    journal.data.sessions.active = null;
    journal.save();
    tickSession();
  } else if (d.sessionFocus !== undefined) {
    journal.data.sessions.focusMode = !journal.data.sessions.focusMode;
    journal.save();
  } else if (d.walks !== undefined && journal.data.resident) {
    journal.data.resident.pet = d.walks || undefined;
    journal.save();
    tickPets();
  } else if (d.visit !== undefined && journal.data.resident) {
    const r = journal.data.resident;
    closeJournal();
    findResident = true;
    const next = findArea(CITIES.find((c) => c.areas.some((a) => a.id === r.area))?.id, r.area);
    void enterArea(next.city, next.area);
    return;
  } else if (d.find !== undefined) {
    closeJournal();
    if (world.residentPerson) follow(world.residentPerson);
    return;
  } else if (d.letGo !== undefined) {
    const name = journal.data.resident?.name;
    journal.data.resident = null;
    journal.save();
    world.setResident(null, null);
    if (followed) renderFollow();
    showToast(`${name} carries on happily on their own.`);
  } else if (d.renameResident !== undefined && journal.data.resident) {
    const h2 = t.closest('.resident-head')?.querySelector('h2');
    const r = journal.data.resident;
    if (h2) {
      h2.innerHTML = '<input class="rename" maxlength="24" aria-label="New name">';
      const input = h2.querySelector('input')!;
      input.value = r.name;
      input.focus();
      input.select();
      input.addEventListener('blur', () => {
        r.name = input.value.trim().slice(0, 24) || r.name;
        journal.save();
        renderJournal();
      }, { once: true });
      input.addEventListener('keydown', (k) => k.key === 'Enter' && input.blur());
      return;
    }
  } else if (d.setting) {
    const k = d.setting as keyof typeof journal.data.settings;
    journal.set(k, !journal.data.settings[k]);
    tickPets();
  }
  renderJournal();
});

/* ---------- your resident ---------- */

/** When you were last here (before this visit), for "while you were away". */
const lastVisit = journal.data.lastSeen ?? null;
let findResident = false;
let toldAway = false;
const keepSeen = () => {
  journal.data.lastSeen = Date.now();
  journal.save();
};
addEventListener('pagehide', keepSeen);
document.addEventListener('visibilitychange', () => document.hidden && keepSeen());
setInterval(keepSeen, 5 * 60_000);

/** The resident's own local time (solar time from longitude when they live elsewhere). */
function residentOffset(r: ResidentSpec): number {
  const a = CITIES.flatMap((c) => c.areas).find((x) => x.id === r.area);
  return r.area === area.id ? currentWeather().utcOffset : solarOffset(a?.lng ?? 0);
}
function residentLocal(r: ResidentSpec | null | undefined): Date {
  return new Date(Date.now() + (r ? residentOffset(r) : 0) * 1000);
}

/** What they're up to by their routine right now (in words). */
function statusOf(r: ResidentSpec): string {
  const local = residentLocal(r);
  const h = local.getUTCHours() + local.getUTCMinutes() / 60;
  const s = stopAt(r, h, local.getUTCDay());
  const at = s.place?.name ? ` at ${s.place.name}` : '';
  const pick = {
    breakfast: `Having breakfast${at}.`,
    work: `At work${at}.`,
    school: 'At school.',
    lunch: `Having lunch${at}.`,
    walk: `Out for a walk${s.place?.name ? ` in ${s.place.name}` : ''}.`,
    outing: `Out and about${at}.`,
    dinner: `Having dinner${at}.`,
    night: `Out for the evening${at}.`,
    home: h >= 22 || h < 7 ? 'Asleep at home.' : 'At home.',
  };
  return pick[s.kind];
}

function residentModel() {
  const r = journal.data.resident;
  if (!r) return null;
  const here = r.area === area.id;
  const p = here ? world.residentPerson : null;
  const offset = residentOffset(r);
  const petName = journal.data.pets.find((x) => x.id === r.pet)?.name;
  const now = Date.now();
  const local = new Date(now + offset * 1000);
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - offset * 1000;
  const since = Math.max(lastVisit ?? now, Date.parse(r.adopted));
  return {
    spec: r,
    where: areaName(r.area),
    status: p ? caption(world.doing(p), world.placeList, shownHour()) : statusOf(r),
    here,
    out: !!p,
    pets: journal.data.pets,
    ...(() => {
      // Back after a while: everything since you were last here. Otherwise: today so far.
      const away = lastVisit && now - lastVisit > 2 * 3_600_000 ? diary(r, since, now, offset, petName) : [];
      return { away, today: away.length ? [] : diary(r, Math.max(midnight, Date.parse(r.adopted) - 86_400_000), now, offset, petName) };
    })(),
  };
}

/** Each second: keep the world's resident in step, and (once) say what they did while you were away. */
function tickResident(): void {
  const r = interactive() ? journal.data.resident ?? null : null;
  const pet = r?.pet ? journal.data.pets.find((p) => p.id === r.pet) : undefined;
  world.setResident(r, pet ? { id: pet.id, kind: pet.kind, pattern: pet.pattern, collar: journal.data.plus ? pet.collar : undefined } : null);
  if (r && findResident && r.area === area.id) {
    findResident = false;
    if (world.residentPerson) follow(world.residentPerson);
    else showToast(`${r.name}: ${statusOf(r)}`);
  }
  if (r && !toldAway && lastVisit && Date.now() - lastVisit > 2 * 3_600_000) {
    toldAway = true;
    const n = residentModel()?.away.length ?? 0;
    if (n) showToast(`While you were away, ${r.name} had a full day. Their diary is in your Journal.`);
  }
}

$('follow-adopt').addEventListener('click', () => {
  if (!followed) return;
  const seed = `${area.id}:${Date.now()}`;
  const old = journal.data.resident;
  adoptingPerson = { person: followed, seed };
  adopting = null;
  adoptBox.innerHTML = residentCard(residentName(city.theme, seed), followed.colour, followed.kid, area.name, old?.name);
  adoptBox.hidden = false;
  (adoptBox.querySelector('[data-resident]') as HTMLElement | null)?.focus();
});
let adoptingPerson: { person: Person; seed: string } | null = null;
adoptBox.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!t?.dataset.resident || !adoptingPerson) return;
  const { person, seed } = adoptingPerson;
  adoptingPerson = null;
  const at = world.whereIs(person) ?? { lng: area.lng, lat: area.lat };
  const name = ($<HTMLInputElement>('adopt-name').value.trim() || residentName(city.theme, seed)).slice(0, 24);
  const spec: ResidentSpec = {
    name,
    colour: person.colour,
    kid: person.kid,
    city: city.theme,
    area: area.id,
    home: { lng: at.lng, lat: at.lat },
    ...makeRoutine(world.placeList, at, person.kid, seed),
    adopted: dayKey(),
  };
  journal.data.resident = spec;
  keepSeen();
  world.adoptResident(person, spec);
  closeAdopt();
  renderFollow();
  showToast(`${name} is your resident now. Their day is in your Journal.`);
});

/* ---------- focus sessions grow the town ---------- */

const sessionRing = $('session-ring');
let heldNote: string | null = null;

function growModel() {
  const s = journal.data.sessions;
  const a = s.active;
  return {
    active: a ? { progress: Math.min(1, (Date.now() - a.start) / (a.minutes * 60_000)), minutes: a.minutes } : null,
    focusMode: s.focusMode,
    next: GROWTH_NAMES[nextGrowth(s.done[area.id] ?? 0)],
    where: area.name,
    grown: Object.entries(s.done)
      .filter(([, n]) => n > 0)
      .map(([id, n]) => ({ where: areaName(id), count: n, things: [...new Set(Array.from({ length: n }, (_, i) => GROWTH_NAMES[GROWTH[i % GROWTH.length]]))] })),
    minutes: s.minutes,
  };
}

function startSession(minutes: number): void {
  journal.data.sessions.active = { start: Date.now(), minutes };
  journal.save();
  tickSession();
  if (journal.data.sessions.focusMode) {
    closeJournal();
    setFocus(true);
  } else renderJournal();
}

/** Every second (even in a background tab): fill the ring; when it's done, something grows here. */
function tickSession(): void {
  const s = journal.data.sessions;
  const a = s.active;
  sessionRing.hidden = !a;
  if (!a) return;
  const progress = (Date.now() - a.start) / (a.minutes * 60_000);
  sessionRing.innerHTML = ring(progress);
  sessionRing.title = 'Focus session';
  if (progress < 1 || loading) {
    if (!journalBox.hidden && journalTab === 'grow' && Math.floor(progress * a.minutes) !== lastShownMinute) {
      lastShownMinute = Math.floor(progress * a.minutes);
      renderJournal();
    }
    return;
  }
  s.active = null;
  s.minutes += a.minutes;
  s.done[area.id] = (s.done[area.id] ?? 0) + 1;
  const n = s.done[area.id];
  journal.save();
  sessionRing.hidden = true;
  world.setGrowth(n, true);
  sound.chime();
  const note = `Session done. ${GROWTH_NAMES[GROWTH[(n - 1) % GROWTH.length]].replace(/^a /, 'A ')} has appeared in ${area.name}.`;
  if (document.body.classList.contains('focus')) heldNote = note;
  else showToast(note);
  if (!journalBox.hidden && journalTab === 'grow') renderJournal();
}
let lastShownMinute = -1;
// A session left running when the page closed simply ends (no harm done).
if (journal.data.sessions.active && Date.now() - journal.data.sessions.active.start > journal.data.sessions.active.minutes * 60_000) {
  journal.data.sessions.active = null;
  journal.save();
}
setInterval(tickSession, 1000);
sessionRing.addEventListener('click', () => openJournal('grow'));
if ('__cozy' in window) Object.assign((window as unknown as { __cozy: object }).__cozy, { finishSession: () => journal.data.sessions.active && ((journal.data.sessions.active.start -= journal.data.sessions.active.minutes * 60_000), tickSession()) });

/* ---------- "Watch it grow": the neighbourhood from 1800 to today ---------- */

const historyBox = $('history');

async function startHistory(from = START_YEAR): Promise<void> {
  if (loading || !HISTORY_AREAS.has(area.id)) return;
  let file: HistoryFile | null = null;
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}history/${area.id}.json`);
    if (res.ok) file = (await res.json()) as HistoryFile;
  } catch {
    /* no records: estimates throughout */
  }
  const { matched } = world.setHistory(file);
  follow(null);
  pop.hidden = true;
  openPanel = null;
  closeJournal();
  playback = { year: from, playing: true, caption: '' };
  document.body.classList.add('history');
  $<HTMLInputElement>('history-scrub').max = String(thisYear());
  $('history-source').textContent = file
    ? `Dates: New York City building records (${Math.round(matched * 100)}% matched; the rest estimated)`
    : 'Dates: estimated (the city’s building records aren’t loaded yet)';
  historyBox.hidden = false;
  shownYear = -1;
  world.setYear(from);
  renderHistory();
  updateSky(true);
  renderInfo();
  // A view over the whole neighbourhood, turning slowly.
  map.easeTo({ center: [area.lng, area.lat], zoom: Math.max(minZoomFor(area) + 0.6, area.zoom - 1.3), pitch: 58, duration: 1500 });
}

function endHistory(reached = false): void {
  if (!playback) return;
  playback = null;
  document.body.classList.remove('history');
  historyBox.hidden = true;
  world.setYear(null);
  updateSky(true);
  renderInfo();
  if (reached) showToast(`And here's ${area.name} today.`);
}

/** At a year a second: buildings rise in their year, the roads and traffic change with the times. */
function stepHistory(dt: number): void {
  if (!playback) return;
  if (playback.playing) {
    playback.year = Math.min(thisYear() + 0.999, playback.year + dt);
    if (!map.isMoving()) map.setBearing(map.getBearing() + dt * 1.5);
  }
  world.setYear(playback.year);
  if (Math.abs(paved(playback.year) - palettePaved) > 0.04) updateSky(true);
  renderHistory();
  if (playback.year >= thisYear() + 0.99) endHistory(true);
}

function renderHistory(): void {
  if (!playback) return;
  const y = Math.floor(playback.year);
  if (y !== shownYear) {
    shownYear = y;
    $('history-year').textContent = String(y);
    const scrub = $<HTMLInputElement>('history-scrub');
    if (document.activeElement !== scrub) scrub.value = String(y);
    const m = milestoneAt(area.id, playback.year);
    const caption = m ? m.text : '';
    if (caption !== playback.caption) {
      playback.caption = caption;
      $('history-caption').textContent = caption;
    }
  }
  $('history-play').textContent = playback.playing ? 'Pause' : 'Play';
}

$('history-open').addEventListener('click', () => void startHistory());
$('history-play').addEventListener('click', () => {
  if (!playback) return;
  playback.playing = !playback.playing;
  renderHistory();
});
$('history-today').addEventListener('click', () => endHistory(true));
$<HTMLInputElement>('history-scrub').addEventListener('input', (e) => {
  if (!playback) return;
  playback.year = Number((e.target as HTMLInputElement).value);
  shownYear = -1;
  world.setYear(playback.year);
  updateSky(true);
  renderHistory();
});
if ('__cozy' in window)
  Object.assign((window as unknown as { __cozy: object }).__cozy, {
    startHistory: (from?: number) => startHistory(from),
    historyState: () => playback,
    setHistoryYear: (y: number) => {
      if (!playback) return;
      playback.year = y;
      playback.playing = false;
      world.setYear(y);
      updateSky(true);
      renderHistory();
    },
  });

/* ---------- postcards ---------- */

const postcardBox = $('postcard');
let postcardBlob: Blob | null = null;
let postcardUrl = '';
const FULL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

async function takePostcard(): Promise<void> {
  if (loading) return;
  const w = currentWeather();
  const d = localNow();
  const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  const extra = [`${w.text}${w.temperature === null ? '' : `, ${Math.round(w.temperature)}°`}`];
  const fest = world.festivals.filter((f) => f.id !== 'lanterns').map((f) => f.name);
  if (fest.length) extra.push(fest[0]);
  const m = world.moments?.current;
  if (m && visible(m.where, 15)) extra.push(STAMP_NAMES.get(momentStamp(m.kind)) ?? '');
  postcardBlob = await makePostcard(map, $<HTMLCanvasElement>('sim'), {
    place: area.name,
    city: city.name,
    when: `${clockText(shownHour())}, ${FULL_DAYS[shownDay()]}`,
    extra: extra.filter(Boolean),
    stamp: stampImage('pin', CITY_COLOUR[city.theme]),
    colour: CITY_COLOUR[city.theme],
    date: `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`,
  });
  if (postcardUrl) URL.revokeObjectURL(postcardUrl);
  postcardUrl = URL.createObjectURL(postcardBlob);
  $<HTMLImageElement>('postcard-img').src = postcardUrl;
  const save = $<HTMLAnchorElement>('postcard-save');
  save.href = postcardUrl;
  save.download = `cozy-city-${area.id}.jpg`;
  const file = new File([postcardBlob], `cozy-city-${area.id}.jpg`, { type: 'image/jpeg' });
  $('postcard-share').hidden = !(navigator.canShare?.({ files: [file] }) ?? false);
  postcardBox.hidden = false;
}
$('postcard-open').addEventListener('click', () => void takePostcard());
$('postcard-close').addEventListener('click', () => (postcardBox.hidden = true));
postcardBox.addEventListener('click', (e) => e.target === postcardBox && (postcardBox.hidden = true));
$('postcard-share').addEventListener('click', async () => {
  if (!postcardBlob) return;
  const file = new File([postcardBlob], `cozy-city-${area.id}.jpg`, { type: 'image/jpeg' });
  try {
    await navigator.share({ files: [file], title: `${area.name}, ${city.name}`, text: `A postcard from ${area.name}, ${city.name} (Cozy City)` });
  } catch {
    /* cancelled */
  }
});
addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).matches('input, textarea')) return;
  if ((e.key === 'p' || e.key === 'P') && !e.metaKey && !e.ctrlKey) void takePostcard();
  if (e.key === 'Escape' && !postcardBox.hidden) postcardBox.hidden = true;
});

/* ---------- stamps and rare moments ---------- */

const STAMP_NAMES = new Map(catalogue().map((d) => [d.id, d.name]));
let lastStampTick = performance.now();
/** How long each landmark or moment has been in view (seconds). */
const inView = new Map<string, number>();

function earn(id: string): void {
  if (!STAMP_NAMES.has(id) || !journal.stamp(id, dayKey())) return;
  if (journal.on('stampNotes') && !document.body.classList.contains('focus')) showToast(`New stamp: ${STAMP_NAMES.get(id)}.`);
  if (!journalBox.hidden && journalTab === 'stamps') renderJournal();
}

/** On screen (well inside the edges), close enough to see. */
function visible(p: { lng: number; lat: number }, minZoom = 16.4): boolean {
  if (map.getZoom() < minZoom) return false;
  const s = map.project([p.lng, p.lat]);
  return s.x > innerWidth * 0.08 && s.x < innerWidth * 0.92 && s.y > innerHeight * 0.06 && s.y < innerHeight * 0.88;
}
function spot(id: string, seen: boolean, dt: number): void {
  if (!seen) return void inView.delete(id);
  const t = (inView.get(id) ?? 0) + dt;
  inView.set(id, t);
  if (t >= 1.5) earn(id);
}

function tickStamps(dt: number): void {
  if (!journal.data.settings.interactive || playback) return;
  earn(placeStamp(area.id));
  const d = shownDate();
  const show = showAt(city.theme, area.id, d, shownHour());
  const newYear = !!show || (d.month === 0 && d.day === 1 && shownHour() < 0.5) || (city.theme === 'tokyo' || city.theme === 'shanghai' ? d.month === 11 && d.day === 31 && shownHour() >= 23.5 : false);
  for (const id of seasonalStamps(city.theme, world.festivals.map((f) => f.id), world.trees, world.snow > 0.5, newYear)) earn(id);
  for (const l of world.sights) spot(landmarkStamp(area.id, l.name), visible(l, l.name.includes('Tower') ? 15 : 16.4), dt);
  const m = world.moments?.current;
  if (m) spot(momentStamp(m.kind), visible(m.where, 16.6), dt);
}

const MOMENT_NOTES: Record<MomentKind, (name?: string) => string> = {
  busker: (n) => `A busker is drawing a crowd${n ? ` near ${n}` : ''}.`,
  wedding: (n) => `Wedding photos${n ? ` outside ${n}` : ''}: the guests are gathering.`,
  'rooftop-cat': () => 'Somewhere up on a rooftop, a cat is watching the town.',
  kites: () => 'Kites are up in the park.',
};

function tickMoments(now: number): void {
  const allowed = interactive() && journal.on('moments');
  const kind = world.momentTick(now / 1000, { hour: shownHour(), weekday: shownDay(), wet: moment().wet, allowed });
  if (kind && notesOn) showToast(MOMENT_NOTES[kind](world.moments?.current?.name));
  // The busker's guitar, when they're on screen.
  const m = world.moments?.current;
  sound.setBusker(m?.kind === 'busker' && visible(m.where, 15.5) ? Math.min(1, (map.getZoom() - 15.5) / 2) : 0);
}

/* ---------- an app you can install, that opens instantly and works offline ---------- */

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker
    .register(`${import.meta.env.BASE_URL}sw.js`)
    .then(async () => {
      // Hand over what this first visit already loaded (the app, this neighbourhood's map), so it's kept too.
      const sw = (await navigator.serviceWorker.ready).active;
      const send = () =>
        sw?.postMessage({ warm: performance.getEntriesByType('resource').map((e) => e.name).filter((u) => /tiles\.openfreemap\.org|fonts\.g|\/assets\//.test(u)) });
      if (document.readyState === 'complete') setTimeout(send, 8000);
      else addEventListener('load', () => setTimeout(send, 8000), { once: true });
    })
    .catch(() => undefined);
}
const installBtn = $<HTMLButtonElement>('install');
let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as typeof installPrompt;
  installBtn.hidden = false;
});
installBtn.addEventListener('click', () => {
  installBtn.hidden = true;
  void installPrompt?.prompt();
  installPrompt = null;
});
addEventListener('appinstalled', () => {
  installBtn.hidden = true;
});

// Sound keeps playing when the tab is hidden: it's meant to be background company.
// Only drawing pauses (see the loop), which is where the battery goes.
