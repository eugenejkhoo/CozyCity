/**
 * Visual smoke checks: open each city (day and night), wait for the diorama
 * to load, and check that it's alive and drawn: people, buildings, props,
 * landmarks, night glow, no page errors, and a frame-time budget. Screenshots
 * go to e2e/out/ (kept as CI artifacts; no pixel diffs, so map updates don't
 * cause false alarms).
 *
 *   node e2e/smoke.mjs [base-url] [case-name-filter]
 *
 * The base URL defaults to the dev server (http://127.0.0.1:5180/). The page
 * is opened with ?debug so the world is reachable from the checks.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';

const BASE = (process.argv[2] ?? 'http://127.0.0.1:5180/').replace(/\/?$/, '/');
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
].filter((c) => c.name.includes(FILTER));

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
  }, c);
  await page.screenshot({ path: `${OUT}${c.name}.png` });
  await ctx.close();

  const fails = [...errors];
  for (const [k, v] of Object.entries(c.min)) if ((s[k] ?? 0) < v) fails.push(`${k} ${s[k]} < ${v}`);
  if (c.night && s.glow < 0.3) fails.push(`night glow ${s.glow} too low`);
  const budget = c.budgetMs ?? 6;
  if (s.frameMs > budget * (process.env.CI ? 2 : 1)) fails.push(`frame ${s.frameMs} ms over budget ${budget} ms`);
  return { name: c.name, loadMs, ...s, fails };
}

const results = [];
for (const c of CASES) {
  let r;
  // One retry: the checks depend on the map tile service being reachable.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      r = await run(c);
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
