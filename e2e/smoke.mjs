/**
 * Visual smoke checks: open each city (day and night), wait for the diorama
 * to load, and check that it's alive and drawn: people, buildings, props,
 * landmarks, night glow, no page errors, and a frame-time budget. Screenshots
 * go to e2e/out/ (kept as CI artifacts; no pixel diffs, so map updates don't
 * cause false alarms).
 *
 *   node e2e/smoke.mjs [base-url] [case-name-pattern]
 *
 * The base URL defaults to the dev server (http://localhost:5173/). The page
 * is opened with ?debug so the world is reachable from the checks.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = (process.argv[2] ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const FILTER = process.argv[3] ?? '';
const OUT = new URL('./out/', import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });

/** Each case: where and when, and the least we expect to find there. */
const CASES = [
  { name: 'singapore-chinatown-day', hash: 'singapore/chinatown?t=12.5&d=6', min: { people: 150, buildings: 800, props: 300, landmarks: 1 } },
  { name: 'tokyo-asakusa-night', hash: 'tokyo/asakusa?t=21&d=5', night: true, min: { people: 150, buildings: 2000, props: 300, landmarks: 3 } },
  { name: 'sydney-newtown-day', hash: 'sydney/newtown?t=15&d=6', min: { people: 100, buildings: 1000, props: 200 } },
  { name: 'new-york-west-village-night', hash: 'new-york/west-village?t=21&d=6', night: true, min: { people: 100, buildings: 800, props: 200 } },
  { name: 'shanghai-french-concession-night', hash: 'shanghai/french-concession?t=20', night: true, min: { people: 60, buildings: 500, props: 150 } },
  // Click someone and follow them: a caption appears and the camera keeps them in the middle.
  {
    name: 'follow-someone',
    hash: 'singapore/chinatown?t=12.2&d=3',
    min: { people: 150 },
    async extra(page) {
      const target = await page.evaluate(() => {
        const { world: w, map } = window.__cozy;
        let best = null;
        for (const p of w.crowd.people) {
          const at = w.whereIs(p);
          if (!at || !at.walking || p.leaving || p.goal < 0) continue;
          const s = map.project([at.lng, at.lat]);
          const d = Math.hypot(s.x - innerWidth / 2, s.y - innerHeight / 2);
          if (s.x > 120 && s.x < innerWidth - 120 && s.y > 120 && s.y < innerHeight - 180 && (!best || d < best.d)) best = { x: s.x, y: s.y, d };
        }
        return best;
      });
      if (!target) return { fails: ['nobody to follow'] };
      await page.mouse.click(target.x, target.y - 10);
      await page.waitForTimeout(5000);
      const r = await page.evaluate(() => {
        const box = document.getElementById('follow');
        return { following: !box.hidden, caption: document.getElementById('follow-text').textContent, zoom: window.__cozy.map.getZoom() };
      });
      const fails = [];
      if (!r.following) fails.push('clicking a person did not follow them');
      if (!r.caption) fails.push('no caption while following');
      if (r.zoom < 18.8) fails.push(`follow camera did not move in (zoom ${r.zoom.toFixed(2)})`);
      await page.keyboard.press('Escape');
      if (!(await page.evaluate(() => document.getElementById('follow').hidden))) fails.push('Esc did not stop following');
      return { caption: r.caption, fails };
    },
  },
  // The neighbourhood's cats and dogs: two napping on sills and doorsteps, another wandering by; tap one to meet it.
  {
    name: 'cats-and-dogs',
    hash: 'tokyo/asakusa?t=11&d=6',
    min: { people: 100 },
    async extra(page) {
      const r = await page.evaluate(() => {
        const w = window.__cozy.world;
        const id = window.__cozy.bringPet(0);
        for (let i = 0; i < 30; i++) w.pets.step(0.1);
        const v = w.pets.views().find((x) => x.id === id);
        if (v) window.__cozy.map.jumpTo({ center: [v.lng, v.lat], zoom: 19.5, pitch: 50 });
        return { id, napping: w.pets.napping.length };
      });
      if (!r.id) return { fails: ['nobody wandered by'] };
      await page.waitForTimeout(1500);
      const pt = await page.evaluate((id) => {
        const v = window.__cozy.world.pets.views().find((x) => x.id === id);
        const s = window.__cozy.map.project([v.lng, v.lat]);
        return { x: s.x, y: s.y };
      }, r.id);
      await page.mouse.click(pt.x, pt.y - 15);
      await page.waitForTimeout(800);
      const said = await page.evaluate(() => document.getElementById('toast').textContent);
      const fails = [];
      if (r.napping !== 2) fails.push(`${r.napping} napping, expected 2`);
      if (!/cat|dog/.test(said)) fails.push(`tapping it said "${said}"`);
      return { said, fails };
    },
  },
  // A rare moment: a busker draws a crowd.
  {
    name: 'busker',
    hash: 'singapore/chinatown?t=15&d=6&w=clear',
    min: { people: 100 },
    async extra(page) {
      const r = await page.evaluate(() => {
        const w = window.__cozy.world;
        if (!w.moments.start('busker')) return null;
        for (let i = 0; i < 900; i++) w.moments.step(0.1);
        const m = w.moments.current;
        window.__cozy.map.jumpTo({ center: [m.where.lng, m.where.lat], zoom: 19.5, pitch: 45 });
        return { crowd: w.moments.folk().length };
      });
      if (!r) return { fails: ['no busker spot in Chinatown'] };
      await page.waitForTimeout(1500);
      return { crowd: r.crowd, fails: r.crowd < 6 ? [`only ${r.crowd} people at the busker`] : [] };
    },
  },
  // The focus timer, entered quietly: the controls step aside while it runs and a ring fills; when it's
  // done, a bell rings (even with the sound off), a warm glow breathes in, the controls come back, and a note says so.
  {
    name: 'focus-timer',
    hash: 'tokyo/asakusa?t=15&d=6&w=clear',
    min: { people: 100 },
    async extra(page) {
      await page.click('[data-panel="timer"]');
      await page.click('[data-timer="25"]');
      await page.waitForTimeout(1200);
      const running = await page.evaluate(() => ({ ring: !document.getElementById('timer-ring').hidden, focus: document.body.classList.contains('focus') }));
      await page.evaluate(() => window.__cozy.finishTimer());
      await page.waitForTimeout(800);
      const after = await page.evaluate(() => ({
        ring: !document.getElementById('timer-ring').hidden,
        focus: document.body.classList.contains('focus'),
        glow: document.getElementById('glow').classList.contains('show'),
        rang: window.__cozy.bell.rang,
        said: document.getElementById('toast').textContent,
      }));
      const fails = [];
      if (!running.ring) fails.push('no ring while the timer runs');
      if (!running.focus) fails.push('the controls did not step aside');
      if (after.ring) fails.push('the ring stayed after the timer finished');
      if (after.focus) fails.push('the controls did not come back when it was done');
      if (!after.glow) fails.push('no glow when done');
      if (after.rang !== 1) fails.push(`the bell rang ${after.rang} times`);
      if (!/25 minutes done/.test(after.said)) fails.push(`no note when done ("${after.said}")`);
      return { fails };
    },
  },
  // The drift camera (on unless turned off): it picks someone and follows them close up, then glides to someone else.
  {
    name: 'drift',
    hash: 'new-york/west-village?t=13&d=6&w=clear',
    drifting: true,
    min: { people: 100 },
    async extra(page) {
      const read = () =>
        page.evaluate(() => {
          const { follower, map } = window.__cozy;
          return { auto: follower.auto, id: follower.person ? window.__cozy.world.crowd.people.indexOf(follower.person) : -1, zoom: map.getZoom(), minZoom: map.getMinZoom(), caption: document.getElementById('follow-text').textContent };
        });
      await page.waitForFunction(() => window.__cozy.follower.auto, null, { timeout: 15_000 }).catch(() => {});
      await page.waitForTimeout(6000);
      const first = await read();
      await page.evaluate(() => window.__cozy.driftNext());
      await page.waitForTimeout(6500);
      const second = await read();
      const fails = [];
      if (!first.auto || first.id < 0) fails.push('the drift camera did not pick anyone');
      if (!first.caption) fails.push('no caption while drifting');
      if (first.zoom < 19) fails.push(`not close up (zoom ${first.zoom.toFixed(2)})`);
      if (first.minZoom < 17.5) fails.push(`can zoom out to ${first.minZoom}`);
      if (!second.auto || second.id === first.id) fails.push('it did not move on to someone else');
      return { caption: second.caption, fails };
    },
  },
  // The model look (?look=model): painted figures, real sun shadows, and a café window seat with the
  // controls on the sill. The mug is the timer, the menu card the rest; touch the town to get up, and sit back down.
  {
    name: 'model-window-seat',
    look: 'model',
    hash: 'new-york/west-village?t=13&d=6&w=clear',
    min: { people: 100, buildings: 800 },
    async extra(page) {
      const fails = [];
      const look = await page.evaluate(() => {
        const { room, map, world } = window.__cozy;
        const L = world.layer;
        const drawn = L.people ? Object.values(L.people.drawn).reduce((a, n) => a + n, 0) : 0;
        return { seated: room?.seated, dock: getComputedStyle(document.getElementById('dock')).display, padding: map.getPadding().bottom, figures: drawn, shadows: L.sun.castShadow, cafe: document.body.dataset.room };
      });
      if (!look.seated) fails.push('not seated at the window');
      if (look.dock !== 'none') fails.push('the dock is showing');
      if (look.padding < 60) fails.push(`the camera isn't framed to the glass (bottom padding ${look.padding})`);
      if (look.figures < 20) fails.push(`only ${look.figures} painted figures drawn`);
      if (!look.shadows) fails.push('no sun shadows by day');
      if (look.cafe !== 'newyork') fails.push(`the café is "${look.cafe}"`);
      const heading = () => page.evaluate(() => (!document.getElementById('pop').hidden ? document.querySelector('#pop h2')?.textContent : null));
      await page.click('#room .mug');
      if ((await heading()) !== 'Focus timer') fails.push('the mug did not open the timer');
      await page.click('[data-timer="25"]');
      await page.waitForTimeout(1200);
      const brewing = await page.evaluate(() => document.querySelector('#room .mug').classList.contains('running'));
      await page.evaluate(() => window.__cozy.finishTimer());
      await page.waitForTimeout(600);
      const done = await page.evaluate(() => ({ bell: document.querySelector('#room .bell').classList.contains('ring'), focus: document.body.classList.contains('focus'), rang: window.__cozy.bell.rang }));
      if (!brewing) fails.push('the mug does not show the timer running');
      if (!done.bell || done.rang !== 1) fails.push('the bell on the sill did not ring');
      if (done.focus) fails.push('the sill did not come back when the timer was done');
      await page.click('#room .menu');
      if ((await heading()) !== 'Menu') fails.push('the menu card did not open');
      await page.click('#pop [data-open="time"]');
      if ((await heading()) !== 'Time of day') fails.push('the menu did not lead on to the time of day');
      await page.keyboard.press('Escape');
      const c = await page.evaluate(() => {
        const r = document.querySelector('#room .pane').getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
      });
      await page.mouse.move(c.x, c.y);
      await page.mouse.down();
      await page.mouse.move(c.x + 140, c.y + 50, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(1200);
      const up = await page.evaluate(() => ({ seated: window.__cozy.room.seated, seat: !document.getElementById('seat').hidden }));
      if (up.seated || !up.seat) fails.push('dragging the town did not get up from the window');
      await page.click('#seat');
      await page.waitForTimeout(1500);
      const back = await page.evaluate(() => ({ seated: window.__cozy.room.seated, padding: window.__cozy.map.getPadding().bottom }));
      if (!back.seated || back.padding < 60) fails.push('"Back to my seat" did not sit back down');
      // The note on the sill is a real button: it opens the places.
      await page.focus('#info .note-open');
      await page.keyboard.press('Enter');
      if ((await heading()) !== 'Places') fails.push('the note on the sill did not open the places');
      await page.keyboard.press('Escape');
      // Drifting from the window seat: closer and lower, the person large and a little below the middle of the glass.
      await page.evaluate(() => window.__cozy.setDrift(true));
      await page.waitForFunction(() => window.__cozy.follower.person && window.__cozy.follower.auto, null, { timeout: 20000 }).catch(() => {});
      await page.waitForTimeout(9000);
      const eye = await page.evaluate(() => {
        const { map, world, follower } = window.__cozy;
        const p = follower.person;
        if (!p) return null;
        const at = world.whereIs(p);
        const c = map.getCenter();
        const mpp = (40075016 * Math.cos((c.lat * Math.PI) / 180)) / (512 * 2 ** map.getZoom());
        const s = Math.min(3, Math.max(1.25, 10 * mpp)) * 1.55;
        const pane = document.querySelector('#room .pane').getBoundingClientRect();
        const y = at ? map.project([at.lng, at.lat]).y : 0;
        return { zoom: +map.getZoom().toFixed(2), pitch: +map.getPitch().toFixed(1), px: Math.round((1.95 * s * Math.sin((map.getPitch() * Math.PI) / 180)) / mpp), low: (y - pane.top) / pane.height };
      });
      if (!eye) fails.push('drifting from the window seat watched nobody');
      else {
        if (eye.zoom < 19.8) fails.push(`the window seat is too far away (zoom ${eye.zoom})`);
        if (eye.pitch < 50) fails.push(`the window seat looks straight down (pitch ${eye.pitch})`);
        if (eye.px < 45) fails.push(`the person watched is small on screen (${eye.px} px)`);
        if (eye.low < 0.52 || eye.low > 0.75) fails.push(`the person watched isn't a little below the middle of the glass (${eye.low.toFixed(2)})`);
      }
      return { ...look, eye, fails };
    },
  },
  {
    name: 'model-chinatown-night',
    look: 'model',
    hash: 'singapore/chinatown?t=21&d=6&w=rain',
    night: true,
    min: { people: 100, buildings: 800 },
    async extra(page) {
      const r = await page.evaluate(() => ({ cafe: document.body.dataset.room, rain: getComputedStyle(document.getElementById('room')).getPropertyValue('--rain'), labels: window.__cozy.map.getStyle().layers.filter((l) => l.type === 'symbol' && window.__cozy.map.getLayoutProperty(l.id, 'visibility') !== 'none').length }));
      const fails = [];
      if (r.cafe !== 'singapore') fails.push(`the café is "${r.cafe}"`);
      if (!(Number(r.rain) > 0)) fails.push('no rain on the glass');
      if (r.labels) fails.push(`${r.labels} map label layers still showing`);
      return { ...r, fails };
    },
  },
  // A link to New Year's Eve in Sydney: fireworks, and a crowd out to watch.
  {
    name: 'sydney-new-year-fireworks',
    hash: 'sydney/newtown?t=0.05&date=2027-01-01',
    night: true,
    min: { people: 40 },
    async extra(page) {
      const r = await page.evaluate(() => {
        const { world: w } = window.__cozy;
        const env = { dark: 1, precipitation: 'none', intensity: 0, moment: { hour: 0.05, weekday: 5, wet: 0 }, pace: 1, date: { month: 0, day: 1 } };
        for (let i = 0; i < 40; i++) w.frame(0.1, env);
        const f = w.layer.fireworks;
        const watchers = w.places.filter((p) => p.event === 'show').length;
        return { sparks: f.sparks.live, sites: f.sites.length, watchers };
      });
      const fails = [];
      if (!r.sites) fails.push('no launch sites');
      if (r.sparks < 50) fails.push(`only ${r.sparks} sparks in the air`);
      if (!r.watchers) fails.push('nowhere to watch from');
      return { ...r, fails };
    },
  },
  // Snow settles: roofs, ground and trees whiten.
  {
    name: 'west-village-snow',
    hash: 'new-york/west-village?t=14&w=snow',
    min: { people: 50 },
    async extra(page) {
      const snow = await page.evaluate(() => {
        const { world: w } = window.__cozy;
        const env = { dark: 0.1, precipitation: 'snow', intensity: 0.6, moment: { hour: 14, weekday: 3, wet: 0.6 }, pace: 1 };
        for (let i = 0; i < 40; i++) w.frame(1, env);
        return w.snow;
      });
      await page.waitForTimeout(1500);
      return { snow, fails: snow > 0.8 ? [] : [`snow cover ${snow} after 40 s of snow`] };
    },
  },
].filter((c) => new RegExp(FILTER).test(c.name));

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {}),
});

async function run(c) {
  const ctx = await browser.newContext({ viewport: { width: 1200, height: 800 } });
  // A fresh visit, with the camera still (the drift camera moves it) unless the case is about drifting.
  await ctx.addInitScript((drifting) => {
    try {
      localStorage.clear();
      localStorage.setItem('cozy-city', JSON.stringify({ drifting }));
    } catch {
      /* fine */
    }
  }, !!c.drifting);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // The weather service rate-limits automated runs (and is sometimes down); the app copes without it.
    if (m.type() === 'error' && !/429|open-meteo/i.test(`${m.text()} ${m.location()?.url ?? ''}`)) errors.push(`console: ${m.text().slice(0, 200)}`);
  });
  const t0 = Date.now();
  await page.goto(`${BASE}?debug${c.look ? `&look=${c.look}` : ''}#${c.hash}`);
  await page.click('#enter-quiet', { timeout: 30_000 });
  await page.waitForFunction(() => !document.getElementById('curtain')?.classList.contains('up'), null, { timeout: 60_000 });
  const loadMs = Date.now() - t0;
  // Let the scene settle (people arrive, lights come on), then measure.
  await page.waitForTimeout(6000);
  const s = await page.evaluate((budgetCase) => {
    const { world: w } = window.__cozy;
    const L = w.layer;
    const env = { dark: budgetCase.night ? 1 : 0.1, precipitation: 'none', intensity: 0, moment: { hour: 12, weekday: 3, wet: 0 }, pace: 1 };
    w.frame(0.016, env);
    const t = performance.now();
    for (let i = 0; i < 20; i++) w.frame(0.016, env);
    const frameMs = (performance.now() - t) / 20;
    return {
      people: w.crowd?.people.length ?? 0,
      buildings: w.data?.buildings.length ?? 0,
      props: L.props.reduce((a, p) => a + p.mesh.count, 0),
      landmarks: L.landmarks.children.length,
      glow: L.glow.value,
      frameMs: Math.round(frameMs * 100) / 100,
    };
  }, { night: !!c.night });
  const more = c.extra ? await c.extra(page) : { fails: [] };
  await page.screenshot({ path: `${OUT}${c.name}.png` });
  await ctx.close();

  const fails = [...errors, ...more.fails];
  for (const [k, v] of Object.entries(c.min)) if ((s[k] ?? 0) < v) fails.push(`${k} ${s[k]} < ${v}`);
  if (c.night && s.glow < 0.3) fails.push(`night glow ${s.glow} too low`);
  const budget = c.budgetMs ?? 6;
  if (s.frameMs > budget * (process.env.CI ? 2 : 1)) fails.push(`frame ${s.frameMs} ms over budget ${budget} ms`);
  return { name: c.name, loadMs, ...s, ...more, fails };
}

/**
 * Offline: after one visit, a reload with no network still opens the
 * neighbourhood (from the service worker's cache). Only for built sites;
 * the dev server has no service worker.
 */
async function offline() {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  const t0 = Date.now();
  await page.goto(`${BASE}?debug#tokyo/asakusa?t=11&d=6`);
  await page.click('#enter-quiet', { timeout: 30_000 });
  await page.waitForFunction(() => !document.getElementById('curtain')?.classList.contains('up'), null, { timeout: 60_000 });
  await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 20_000 });
  // The page hands its first-visit downloads to the service worker after a few seconds.
  await page.waitForTimeout(12_000);
  await ctx.setOffline(true);
  await page.reload();
  await page.click('#enter-quiet', { timeout: 20_000 });
  await page.waitForFunction(() => !document.getElementById('curtain')?.classList.contains('up'), null, { timeout: 40_000 });
  await page.waitForTimeout(3000);
  const s = await page.evaluate(() => {
    const w = window.__cozy.world;
    return { people: w.crowd?.people.length ?? 0, buildings: w.data?.buildings.length ?? 0 };
  });
  await page.screenshot({ path: `${OUT}offline-reload.png` });
  await ctx.close();
  const fails = [...errors];
  if (s.buildings < 2000) fails.push(`offline buildings ${s.buildings} < 2000`);
  if (s.people < 100) fails.push(`offline people ${s.people} < 100`);
  return { name: 'offline-reload', loadMs: Date.now() - t0, ...s, fails };
}

// A built site (not the dev server, which has no service worker).
const built = await fetch(BASE).then((r) => r.text()).then((html) => !html.includes('/@vite/client'), () => false);
if (built && new RegExp(FILTER).test('offline-reload')) CASES.push({ name: 'offline-reload', run: offline });

const results = [];
for (const c of CASES) {
  let r;
  // One retry: the checks depend on the map tile service being reachable.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      r = await (c.run ? c.run() : run(c));
    } catch (e) {
      r = { name: c.name, fails: [`crashed: ${e.message.split('\n')[0]}`] };
    }
    if (!r.fails.length) break;
  }
  results.push(r);
  console.log(`${r.fails.length ? 'FAIL' : 'ok  '} ${r.name}  ${JSON.stringify({ ...r, name: undefined, fails: undefined })}${r.fails.length ? `\n     ${r.fails.join('\n     ')}` : ''}`);
}
await browser.close();
writeFileSync(`${OUT}results.json`, JSON.stringify(results, null, 2));
const failed = results.filter((r) => r.fails.length);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
