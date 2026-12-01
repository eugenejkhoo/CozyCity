/**
 * A short clip of "Watch it grow": a neighbourhood from 1800 to today,
 * rendered frame by frame (so a slow machine still makes a smooth video),
 * with the year bar showing and the camera turning slowly.
 *
 *   node scripts/clip.mjs [base-url] [area-hash] [seconds] [out.mp4] [WxH]
 *
 * Needs the dev server (or a built site) running, Playwright, and ffmpeg.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';

const BASE = (process.argv[2] ?? 'http://localhost:5173/').replace(/\/?$/, '/');
const HASH = process.argv[3] ?? 'new-york/dumbo';
const SECONDS = Number(process.argv[4] ?? 30);
const OUT = process.argv[5] ?? 'cozy-city-history.mp4';
const [W, H] = (process.argv[6] ?? '1920x1080').split('x').map(Number);
const FPS = 24;
const FROM = 1800;
const TO = new Date().getFullYear();
const frames = SECONDS * FPS;
const dir = join(tmpdir(), `cozy-clip-${Date.now()}`);
mkdirSync(dir, { recursive: true });

const browser = await chromium.launch({
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {}),
});
const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
await page.goto(`${BASE}?debug#${HASH}?w=clear`);
await page.click('#enter-quiet', { timeout: 30_000 });
await page.waitForFunction(() => !document.getElementById('curtain')?.classList.contains('up'), null, { timeout: 60_000 });
// Just the town and the year: no dock, place card or notes (the map's credits stay).
await page.addStyleTag({ content: '#dock, #info, #toast, #pop, #follow, #adopt, #history-scrub, #history-play, #history-today { display: none !important; }' });
await page.evaluate((from) => window.__cozy.startHistory(from), FROM);
await page.waitForTimeout(2500);
const start = await page.evaluate(() => window.__cozy.map.getBearing());
for (let i = 0; i < frames; i++) {
  // Ease in and out a little at the ends; a year every few frames in between.
  const t = i / (frames - 1);
  const year = FROM + (TO + 0.99 - FROM) * t;
  await page.evaluate(
    ({ year, bearing }) => {
      const { world: w, map } = window.__cozy;
      window.__cozy.setHistoryYear(year);
      map.setBearing(bearing);
      w.frame(1 / 24, { dark: 0.1, precipitation: 'none', intensity: 0, moment: { hour: 16.5, weekday: 6, wet: 0 }, pace: 1 });
      map.triggerRepaint();
    },
    { year, bearing: start + i * 0.12 },
  );
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.screenshot({ path: join(dir, `f${String(i).padStart(5, '0')}.png`) });
  if (i % 48 === 0) console.log(`frame ${i}/${frames} (${Math.floor(year)})`);
}
await browser.close();
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', join(dir, 'f%05d.png'), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', '-movflags', '+faststart', OUT]);
rmSync(dir, { recursive: true, force: true });
console.log(`wrote ${OUT}`);
