import './style.css';
import { CHANNEL_LABELS, Soundscape, type Channel } from './audio.ts';
import { CITIES, type City } from './cities.ts';
import { applyPalette, createMap, prepareStyle } from './map.ts';
import type { Moment } from './life/schedule.ts';
import { darkness, sunAltitude } from './sky.ts';
import { FALLBACK, fetchWeather, PRESET_WEATHER, type Weather } from './weather.ts';
import { World } from './world.ts';

/** 'live' follows the real clock where you're looking; a number is a chosen local hour (0–24). */
type TimeMode = 'live' | number;
const QUICK_TIMES: [string, number][] = [['Morning', 9], ['Noon', 13], ['Sunset', 19], ['Night', 23]];
type WeatherMode = 'live' | keyof typeof PRESET_WEATHER;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/* ---------- state (a few conveniences remembered between visits) ---------- */

const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem('cozy-city') ?? '{}') as Partial<{ city: string; time: TimeMode; weather: WeatherMode; drift: boolean }>;
  } catch {
    return {};
  }
})();
const save = () => {
  try {
    localStorage.setItem('cozy-city', JSON.stringify({ city: city.id, time: timeMode, weather: weatherMode, drift }));
  } catch {
    /* private mode: fine, nothing remembered */
  }
};

let city: City = CITIES.find((c) => c.id === saved.city) ?? CITIES[0];
// Older saves used names; anything that isn't a number becomes live.
let timeMode: TimeMode = typeof saved.time === 'number' ? saved.time : 'live';
let weatherMode: WeatherMode = saved.weather ?? 'live';
let drift = saved.drift ?? false;
let live: Weather = FALLBACK;
let liveFetchedAt = { lng: NaN, lat: NaN, at: 0 };
let dark = -1;

/* ---------- map, world, sound ---------- */

const map = createMap($('map'), city);
const world = new World(map, $<HTMLCanvasElement>('sim'));
const sound = new Soundscape();
// Development only: poke at the world from the browser console or tests.
if (import.meta.env.DEV) Object.assign(window, { __cozy: { map, world } });

// MapLibre's isStyleLoaded() stays false while tiles load, so track readiness ourselves.
let styleReady = false;
map.on('load', () => {
  prepareStyle(map);
  // Life goes in the 3D pass right after the buildings, under the labels.
  world.attach(map.getStyle().layers.find((l) => l.type === 'symbol')?.id);
  styleReady = true;
  updateSky(true);
});
map.on('idle', () => world.refresh());
map.on('moveend', () => {
  world.refresh();
  void refreshWeather();
  updatePlaceName();
});
// Rebuild once tiles for the first view have arrived.
map.once('idle', () => world.refresh(true));

/* ---------- time of day and weather ---------- */

function currentWeather(): Weather {
  return weatherMode === 'live' ? live : { ...live, ...PRESET_WEATHER[weatherMode] };
}

/** The place's local clock (as a Date whose UTC fields read as local time). */
function localNow(): Date {
  return new Date(Date.now() + currentWeather().utcOffset * 1000);
}

/** The moment being shown: local hour and weekday, live or chosen. */
function moment(): Moment {
  const local = localNow();
  const hour = timeMode === 'live' ? local.getUTCHours() + local.getUTCMinutes() / 60 : timeMode;
  const w = currentWeather();
  const wet = ['rain', 'drizzle', 'storm', 'snow'].includes(w.mood) ? w.intensity : 0;
  return { hour, weekday: local.getUTCDay(), wet };
}

/** The real instant for the moment shown (for the sun's position). */
function instant(): Date {
  if (timeMode === 'live') return new Date();
  const local = localNow();
  const midnight = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
  return new Date(midnight + timeMode * 3600_000 - currentWeather().utcOffset * 1000);
}

function updateSky(force = false): void {
  const c = map.getCenter();
  const alt = sunAltitude(instant(), c.lat, c.lng);
  const d = Math.round(darkness(alt) * 100) / 100;
  if (!force && Math.abs(d - dark) < 0.01) return;
  dark = d;
  if (styleReady) applyPalette(map, dark);
  document.body.classList.toggle('night', dark > 0.6);
}

async function refreshWeather(): Promise<void> {
  const c = map.getCenter();
  const moved = Math.hypot(c.lng - liveFetchedAt.lng, c.lat - liveFetchedAt.lat) > 0.1; // ~10 km
  if (!moved && Date.now() - liveFetchedAt.at < 10 * 60_000) return;
  liveFetchedAt = { lng: c.lng, lat: c.lat, at: Date.now() };
  try {
    live = await fetchWeather(c.lat, c.lng);
  } catch {
    // Without the weather service we don't know the time zone: use solar time from longitude,
    // which keeps day and night right for the place (the clock may be off by up to an hour).
    live = { ...FALLBACK, text: 'Weather unavailable', utcOffset: Math.round((c.lng / 15) * 4) * 900 };
  }
  renderInfo();
}

function updatePlaceName(): void {
  const c = map.getCenter();
  const near = CITIES.map((x) => ({ x, d: Math.hypot(x.lng - c.lng, x.lat - c.lat) })).sort((a, b) => a.d - b.d)[0];
  $('place').textContent = near.d < 0.3 ? near.x.name : 'Somewhere new';
}

function clockText(hour: number): string {
  const h = Math.floor(hour) % 24;
  const m = String(Math.round((hour - Math.floor(hour)) * 60) % 60).padStart(2, '0');
  return `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'am' : 'pm'}`;
}

function renderInfo(): void {
  const w = currentWeather();
  const shown = timeMode === 'live' ? localNow().getUTCHours() + localNow().getUTCMinutes() / 60 : timeMode;
  $('clock').textContent = `${clockText(shown)}${timeMode === 'live' ? '' : ' (chosen)'}`;
  const temp = w.temperature === null ? '' : ` · ${Math.round(w.temperature)}°`;
  $('sky').textContent = `${w.text}${temp}${weatherMode === 'live' ? '' : ' (chosen)'}`;
}

/* ---------- the loop ---------- */

let last = performance.now();
let lastSlow = 0;
function frame(now: number): void {
  requestAnimationFrame(frame);
  if (document.hidden) {
    last = now;
    return;
  }
  // Half the frame rate when the window isn't focused: it's background company.
  if (!document.hasFocus() && now - last < 1000 / 30) return;
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  const w = currentWeather();
  const precipitation = w.mood === 'snow' ? 'snow' : ['rain', 'drizzle', 'storm'].includes(w.mood) ? 'rain' : 'none';
  if (drift && !map.isMoving()) map.setBearing(map.getBearing() + dt * 1.2);
  world.frame(dt, { dark: Math.max(0, dark), precipitation, intensity: w.intensity, moment: moment() });

  if (now - lastSlow > 1000) {
    lastSlow = now;
    updateSky();
    renderInfo();
    $('tint').style.background =
      precipitation === 'rain' ? `rgba(140, 150, 210, ${0.03 + w.intensity * 0.06})` : w.mood === 'fog' ? 'rgba(240,240,245,0.25)' : 'transparent';
    sound.setScene({ kind: precipitation, intensity: w.intensity }, Math.max(0, dark), Math.min(1, world.stats.cars / 120));
  }
}
requestAnimationFrame(frame);
void refreshWeather();
updatePlaceName();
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
    pop.innerHTML = `<h2>Places</h2><div class="chips">${CITIES.map((c) => chip(c.name, c.id === city.id, `data-city="${c.id}"`, c.area)).join('')}</div>
      <p class="note">Or drag and zoom anywhere in the world: every street has its own little traffic.</p>`;
  } else if (name === 'weather') {
    pop.innerHTML = `<h2>Weather</h2><div class="chips">${(['live', 'clear', 'rain', 'snow'] as WeatherMode[])
      .map((m) => chip(m === 'live' ? `Live: ${live.text}` : m[0].toUpperCase() + m.slice(1), m === weatherMode, `data-weather="${m}"`))
      .join('')}</div><p class="note">Live weather from Open-Meteo for wherever the map is centred.</p>`;
  } else if (name === 'time') {
    const hour = timeMode === 'live' ? moment().hour : timeMode;
    pop.innerHTML = `<h2>Time of day</h2>
      <div class="chips">${chip('Live', timeMode === 'live', 'data-time="live"')}${QUICK_TIMES.map(([label, h]) => chip(label, timeMode === h, `data-time="${h}"`)).join('')}</div>
      <label class="slider"><span id="time-out">${clockText(hour)}</span>
        <input type="range" id="time" min="0" max="23.75" step="0.25" value="${hour}" aria-label="Time of day"></label>
      <p class="note">Light, crowds and traffic follow the time: the zoo empties at closing, bars fill after dark. Live uses the real local time where you're looking.</p>`;
  } else if (name === 'sound') {
    const on = sound.running;
    pop.innerHTML = `<h2>Sound</h2>
      <div class="chips" style="margin-bottom:12px">${chip(on ? 'Sound on' : 'Sound off', on, 'data-sound="toggle"')}</div>
      <div class="mixer">${(Object.keys(CHANNEL_LABELS) as Channel[])
        .map((c) => `<label>${CHANNEL_LABELS[c]}<input type="range" min="0" max="1" step="0.05" value="${sound.level(c)}" data-channel="${c}" aria-label="${CHANNEL_LABELS[c]} volume"></label>`)
        .join('')}</div>
      <p class="note">All sound is generated live. Rain follows the weather; the city and café quieten at night.</p>`;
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
  if (!btn) return;
  if (btn.dataset.panel) toggle(btn.dataset.panel, btn);
});

pop.addEventListener('click', async (e) => {
  const t = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!t) return;
  if (t.dataset.city) {
    city = CITIES.find((c) => c.id === t.dataset.city)!;
    map.flyTo({ center: [city.lng, city.lat], zoom: city.zoom, pitch: city.pitch, bearing: city.bearing, duration: 4000, essential: true });
  } else if (t.dataset.weather) {
    weatherMode = t.dataset.weather as WeatherMode;
  } else if (t.dataset.time) {
    timeMode = t.dataset.time === 'live' ? 'live' : Number(t.dataset.time);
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

const driftBtn = $('drift');
driftBtn.setAttribute('aria-pressed', String(drift));
driftBtn.addEventListener('click', () => {
  drift = !drift;
  driftBtn.setAttribute('aria-pressed', String(drift));
  save();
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

// Sound keeps playing when the tab is hidden: it's meant to be background company.
// Only drawing pauses (see the loop), which is where the battery goes.
