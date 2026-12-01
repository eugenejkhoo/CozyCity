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
  { name: 'tokyo-shibuya-night', hash: 'tokyo/shibuya?t=22.5&d=5', night: true, min: { people: 300, buildings: 1500, props: 200 }, budgetMs: 8 },
  { name: 'sydney-circular-quay-day', hash: 'sydney/circular-quay?t=15&d=6', min: { people: 40, buildings: 400, props: 200, landmarks: 1 } },
  { name: 'new-york-times-square-night', hash: 'new-york/times-square?t=21&d=6', night: true, min: { people: 100, buildings: 1500, props: 200 } },
  { name: 'shanghai-the-bund-night', hash: 'shanghai/the-bund?t=20', night: true, min: { people: 20, buildings: 150, props: 100, landmarks: 4 } },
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
      // Adopt them as your resident: they get a name, a routine and a diary.
      await page.click('#follow-adopt');
      await page.click('[data-resident="yes"]');
      await page.waitForTimeout(1500);
      const res = await page.evaluate(() => ({ name: window.__cozy.journal.data.resident?.name, stops: window.__cozy.journal.data.resident?.weekday.length ?? 0, here: !!window.__cozy.world.residentPerson }));
      if (!res.name || res.stops < 3) fails.push('adopting a resident did not give them a routine');
      if (!res.here) fails.push('the resident is not out and about');
      await page.keyboard.press('Escape');
      if (!(await page.evaluate(() => document.getElementById('follow').hidden))) fails.push('Esc did not stop following');
      await page.click('#journal-open');
      await page.click('[data-tab="resident"]');
      const diaryShown = await page.evaluate(() => document.querySelectorAll('#journal .routine p').length);
      if (diaryShown < 6) fails.push('the Resident tab does not show their week');
      await page.click('[data-journal-close]');
      return { caption: r.caption, resident: res.name, fails };
    },
  },
  // A stray turns up in Asakusa: tap it, adopt it, and it's in the shelter.
  {
    name: 'adopt-a-stray',
    hash: 'tokyo/asakusa?t=11&d=6',
    min: { people: 100 },
    async extra(page) {
      const id = await page.evaluate(() => window.__cozy.bringStray(0));
      if (!id) return { fails: ['no stray came'] };
      await page.evaluate(() => {
        const w = window.__cozy.world;
        for (let i = 0; i < 30; i++) w.pets.step(0.1);
        const v = w.pets.views()[0];
        window.__cozy.map.jumpTo({ center: [v.lng, v.lat], zoom: 19.5, pitch: 50 });
      });
      await page.waitForTimeout(1500);
      const pt = await page.evaluate(() => {
        const v = window.__cozy.world.pets.views()[0];
        const s = window.__cozy.map.project([v.lng, v.lat]);
        return { x: s.x, y: s.y };
      });
      await page.mouse.click(pt.x, pt.y - 15);
      await page.waitForTimeout(600);
      const card = await page.evaluate(() => !document.getElementById('adopt').hidden);
      if (!card) return { fails: ['tapping the stray did not offer to adopt it'] };
      await page.click('[data-adopt="yes"]');
      await page.click('#journal-open');
      await page.waitForTimeout(400);
      const r = await page.evaluate(() => ({ pets: window.__cozy.journal.data.pets.length, cards: document.querySelectorAll('#journal .pet').length }));
      const fails = [];
      if (r.pets !== 1) fails.push(`${r.pets} pets adopted, expected 1`);
      if (r.cards !== 1) fails.push(`the shelter shows ${r.cards} pets`);
      return { adopted: id, fails };
    },
  },
  // A rare moment: a busker draws a crowd; seeing it earns a stamp, and the stamp book shows it.
  {
    name: 'busker-and-stamps',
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
      // Seen for a couple of seconds: stamped.
      await page.waitForFunction(() => !!window.__cozy.journal.data.stamps['moment:busker'], null, { timeout: 15_000 }).catch(() => undefined);
      await page.click('#journal-open');
      await page.click('[data-tab="stamps"]');
      await page.waitForTimeout(400);
      const s = await page.evaluate(() => ({ stamped: !!window.__cozy.journal.data.stamps['moment:busker'], place: !!window.__cozy.journal.data.stamps['place:chinatown'], shown: document.querySelectorAll('#journal .stamp.earned').length }));
      const fails = [];
      if (r.crowd < 6) fails.push(`only ${r.crowd} people at the busker`);
      if (!s.stamped) fails.push('seeing the busker did not earn its stamp');
      if (!s.place) fails.push('visiting Chinatown did not earn its stamp');
      if (s.shown < 2) fails.push(`the stamp book shows ${s.shown} stamps`);
      return { crowd: r.crowd, stamps: s.shown, fails };
    },
  },
  // A focus session: when it's done, something grows in the neighbourhood.
  {
    name: 'focus-session-grows',
    hash: 'tokyo/asakusa?t=15&d=6&w=clear',
    min: { people: 100 },
    async extra(page) {
      await page.click('#journal-open');
      await page.click('[data-tab="grow"]');
      await page.click('[data-session-focus]');
      await page.click('[data-session="15"]');
      const ring = await page.evaluate(() => !document.getElementById('session-ring').hidden);
      await page.evaluate(() => window.__cozy.finishSession());
      await page.waitForTimeout(1500);
      const r = await page.evaluate(() => ({ done: window.__cozy.journal.data.sessions.done.asakusa ?? 0, planters: window.__cozy.world.layer.props.filter((p) => p.list[0]?.model === 'planter').reduce((a, p) => a + p.mesh.count, 0) }));
      const fails = [];
      if (!ring) fails.push('no progress ring while the session runs');
      if (r.done !== 1) fails.push(`sessions done ${r.done}`);
      if (r.planters < 1) fails.push('nothing grew');
      await page.click('[data-journal-close]').catch(() => undefined);
      return { grown: r.planters, fails };
    },
  },
  // A postcard of the view: framed, with its caption, ready to save or share.
  {
    name: 'postcard',
    hash: 'new-york/west-village?t=16&d=6&w=clear',
    min: { people: 50 },
    async extra(page) {
      await page.click('#postcard-open');
      await page.waitForFunction(() => !document.getElementById('postcard').hidden && document.getElementById('postcard-img').naturalWidth > 0, null, { timeout: 20_000 }).catch(() => undefined);
      const r = await page.evaluate(() => {
        const img = document.getElementById('postcard-img');
        return { open: !document.getElementById('postcard').hidden, w: img.naturalWidth, h: img.naturalHeight, save: document.getElementById('postcard-save').getAttribute('download') };
      });
      const fails = [];
      if (!r.open || r.w < 800) fails.push(`no postcard (${r.w}×${r.h})`);
      if (!r.save?.includes('west-village')) fails.push('the postcard cannot be saved');
      return { postcard: `${r.w}x${r.h}`, fails };
    },
  },
  // "Watch it grow": a link opens DUMBO in 1850; buildings rise by their year, bridges open in theirs.
  {
    name: 'history-dumbo',
    hash: 'new-york/dumbo?history=1850',
    min: { people: 20 },
    async extra(page) {
      await page.waitForFunction(() => !!window.__cozy.historyState(), null, { timeout: 15_000 }).catch(() => undefined);
      const at = (y) =>
        page.evaluate((y) => {
          window.__cozy.setHistoryYear(y);
          const w = window.__cozy.world;
          return { built: w.builtShare, bridges: w.layer.landmarks.children.length, era: w.era, bar: !document.getElementById('history').hidden, year: document.getElementById('history-year').textContent };
        }, y);
      const fails = [];
      const y1850 = await at(1850);
      if (!y1850.bar) fails.push('the playback did not start from the link');
      if (y1850.year !== '1850') fails.push(`the bar shows ${y1850.year}`);
      if (!(y1850.built > 0 && y1850.built < 0.8)) fails.push(`in 1850, ${Math.round(y1850.built * 100)}% of buildings stand`);
      if (y1850.bridges !== 0) fails.push('bridges stand in 1850');
      if (y1850.era !== 'carriage') fails.push(`1850 has ${y1850.era} traffic`);
      const y1890 = await at(1890);
      if (y1890.bridges < 1) fails.push('no Brooklyn Bridge in 1890');
      await page.click('#history-today');
      const today = await page.evaluate(() => ({ playing: !!window.__cozy.historyState(), built: window.__cozy.world.builtShare }));
      if (today.playing || today.built !== 1) fails.push('"Today" did not bring back today');
      return { built1850: Math.round(y1850.built * 100), fails };
    },
  },
  // A link to New Year's Eve in Sydney: fireworks over the harbour and a crowd by the water.
  {
    name: 'sydney-new-year-fireworks',
    hash: 'sydney/circular-quay?t=0.05&date=2027-01-01',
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
  await ctx.addInitScript(() => {
    try {
      localStorage.clear();
    } catch {
      /* fine */
    }
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => {
    // The weather service rate-limits automated runs; the app copes without it.
    if (m.type() === 'error' && !/429|open-meteo/i.test(m.text())) errors.push(`console: ${m.text().slice(0, 200)}`);
  });
  const t0 = Date.now();
  await page.goto(`${BASE}?debug#${c.hash}`);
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
