/**
 * New York's building years, for the "Watch it grow" history playback.
 *
 * Pulls the city's Building Footprints from NYC Open Data (construction year
 * and roof height for every building) around each New York neighbourhood
 * that has a playback, and writes public/history/<area>.json:
 *   { area, source, retrieved, count, missing, years: [[lng, lat, year, heightM], …] }
 * (one entry per footprint, at its centroid). Footprints without a year are
 * left out; the app estimates those from their neighbours and says so.
 *
 *   node scripts/history/nyc.mjs [out-dir]
 *
 * Meant to run on GitHub (.github/workflows/history-data.yml), where the
 * open data host is reachable. The dataset id and its field names are
 * discovered, so a renamed column doesn't break it; the schema is logged.
 */
import { mkdirSync, writeFileSync } from 'node:fs';

const OUT = process.argv[2] ?? 'public/history';
const HOST = 'https://data.cityofnewyork.us/resource';
/** Candidate dataset ids for "Building Footprints", newest first. */
const DATASETS = ['5zhs-2jue', 'nqwf-w8eh', 'qb5r-6dgf'];
/** Neighbourhoods with a playback (centres and radii from src/cities.ts, plus a margin). */
const AREAS = [
  { id: 'dumbo', lng: -73.989, lat: 40.7033, radius: 800 },
  { id: 'west-village', lng: -74.0037, lat: 40.7343, radius: 800 },
];

async function get(url) {
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`${res.status} ${res.statusText} for ${url}\n${(await res.text()).slice(0, 300)}`);
  return res.json();
}

/** Find a dataset with building years, and its year, height and shape columns. */
async function discover() {
  for (const id of DATASETS) {
    try {
      const [row] = await get(`${HOST}/${id}.json?$limit=1`);
      if (!row) continue;
      const keys = Object.keys(row);
      const year = keys.find((k) => /construct|cnstrct/i.test(k));
      const height = keys.find((k) => /height.?roof|heightroof/i.test(k));
      const geom = keys.find((k) => row[k] && typeof row[k] === 'object' && /polygon/i.test(row[k].type ?? ''));
      console.log(`dataset ${id}: columns ${keys.join(', ')}`);
      if (year && geom) return { id, year, height, geom };
    } catch (e) {
      console.log(`dataset ${id}: ${e.message.split('\n')[0]}`);
    }
  }
  throw new Error('No Building Footprints dataset with construction years was found.');
}

/** Centroid of a (Multi)Polygon's first outer ring. */
function centroid(g) {
  const ring = g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.coordinates[0];
  const n = ring.length - 1 || 1;
  let x = 0;
  let y = 0;
  for (let i = 0; i < n; i++) {
    x += ring[i][0];
    y += ring[i][1];
  }
  return [x / n, y / n];
}

const ds = await discover();
console.log(`using ${ds.id}: year=${ds.year} height=${ds.height ?? '(none)'} shape=${ds.geom}`);
mkdirSync(OUT, { recursive: true });
for (const a of AREAS) {
  const select = [ds.year, ds.height, ds.geom].filter(Boolean).join(',');
  const where = `within_circle(${ds.geom}, ${a.lat}, ${a.lng}, ${a.radius})`;
  const rows = await get(`${HOST}/${ds.id}.json?$select=${encodeURIComponent(select)}&$where=${encodeURIComponent(where)}&$limit=50000`);
  const years = [];
  let missing = 0;
  for (const r of rows) {
    const year = Number(r[ds.year]);
    if (!r[ds.geom] || !year || year < 1600 || year > 2100) {
      missing++;
      continue;
    }
    const [lng, lat] = centroid(r[ds.geom]);
    // The city gives roof heights in feet; kept here in metres.
    const h = ds.height && r[ds.height] ? Math.round(Number(r[ds.height]) * 0.3048 * 10) / 10 : null;
    years.push([Math.round(lng * 1e6) / 1e6, Math.round(lat * 1e6) / 1e6, year, h]);
  }
  years.sort((p, q) => p[2] - q[2]);
  const out = {
    area: a.id,
    source: { name: 'NYC Open Data: Building Footprints', dataset: `https://data.cityofnewyork.us/d/${ds.id}`, licence: 'NYC Open Data Terms of Use', field: ds.year },
    retrieved: new Date().toISOString().slice(0, 10),
    count: years.length,
    missing,
    years,
  };
  writeFileSync(`${OUT}/${a.id}.json`, JSON.stringify(out));
  const decades = {};
  for (const [, , y] of years) decades[Math.floor(y / 10) * 10] = (decades[Math.floor(y / 10) * 10] ?? 0) + 1;
  console.log(`${a.id}: ${years.length} buildings with a year, ${missing} without; by decade ${JSON.stringify(decades)}`);
}
