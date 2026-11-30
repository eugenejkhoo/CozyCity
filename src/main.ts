import './style.css';
import { CHANNEL_LABELS, Soundscape, type Channel } from './audio.ts';
import { CITIES, type City } from './cities.ts';
import { applyPalette, createMap, prepareStyle } from './map.ts';
import { darkness, FIXED_ALTITUDE, sunAltitude } from './sky.ts';
import { FALLBACK, fetchWeather, PRESET_WEATHER, type Weather } from './weather.ts';
import { World } from './world.ts';

type TimeMode = 'live' | keyof typeof FIXED_ALTITUDE;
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
let timeMode: TimeMode = saved.time ?? 'live';
let weatherMode: WeatherMode = saved.weather ?? 'live';
let drift = saved.drift ?? false;
let live: Weather = FALLBACK;
let liveFetchedAt = { lng: NaN, lat: NaN, at: 0 };
let dark = -1;

/* ---------- map, world, sound ---------- */

const map = createMap($('map'), city);
const world = new World(map, $<HTMLCanvasElement>('sim'));
const sound = new Soundscape();

// MapLibre's isStyleLoaded() stays false while tiles load, so track readiness ourselves.
let styleReady = false;
map.on('load', () => {
  prepareStyle(map);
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

function updateSky(force = false): void {
  const c = map.getCenter();
  const alt = timeMode === 'live' ? sunAltitude(new Date(), c.lat, c.lng) : FIXED_ALTITUDE[timeMode];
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
    live = { ...FALLBACK, text: 'Weather unavailable', utcOffset: -new Date().getTimezoneOffset() * 60 };
  }
  renderInfo();
}

function updatePlaceName(): void {
  const c = map.getCenter();
  const near = CITIES.map((x) => ({ x, d: Math.hypot(x.lng - c.lng, x.lat - c.lat) })).sort((a, b) => a.d - b.d)[0];
  $('place').textContent = near.d < 0.3 ? near.x.name : 'Somewhere new';
}

function renderInfo(): void {
  const w = currentWeather();
  const local = new Date(Date.now() + w.utcOffset * 1000);
  const h = local.getUTCHours();
  const m = String(local.getUTCMinutes()).padStart(2, '0');
  $('clock').textContent = `${((h + 11) % 12) + 1}:${m} ${h < 12 ? 'am' : 'pm'}${timeMode === 'live' ? '' : ` · showing ${timeMode}`}`;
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
  world.frame(dt, { dark: Math.max(0, dark), precipitation, intensity: w.intensity });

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
    pop.innerHTML = `<h2>Time of day</h2><div class="chips">${(['live', 'morning', 'sunset', 'night'] as TimeMode[])
      .map((m) => chip(m === 'live' ? 'Live' : m[0].toUpperCase() + m.slice(1), m === timeMode, `data-time="${m}"`))
      .join('')}</div><p class="note">Live follows the sun over the place you're looking at.</p>`;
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
    timeMode = t.dataset.time as TimeMode;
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
