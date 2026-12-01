/**
 * Where a fireworks show goes up from, and where people gather to watch:
 * over open water near the middle of the neighbourhood when there is some
 * (a harbour, a river), otherwise from the tallest roof nearby. Watchers
 * stand along the paths within a few hundred metres, facing the show.
 */
import { walkable } from './path.ts';
import type { Place } from './places.ts';
import { offset } from './ambient.ts';
import { metres, type RoadGraph } from '../sim.ts';

type LngLat = { lng: number; lat: number };

/** Up to three launch sites, spread apart, nearest the middle first. */
export function launchSites(
  centre: LngLat,
  radius: number,
  wet: (lng: number, lat: number) => boolean,
  roofs: { lng: number; lat: number; height: number }[],
): LngLat[] {
  for (const reach of [45, 15]) {
    const open: (LngLat & { d: number })[] = [];
    for (let y = -radius; y <= radius; y += 30) {
      for (let x = -radius; x <= radius; x += 30) {
        if (Math.hypot(x, y) > radius * 0.9) continue;
        const p = offset(centre.lng, centre.lat, x, y);
        if (!wet(p.lng, p.lat)) continue;
        const around = [
          [reach, 0],
          [-reach, 0],
          [0, reach],
          [0, -reach],
        ].every(([dx, dy]) => {
          const q = offset(p.lng, p.lat, dx, dy);
          return wet(q.lng, q.lat);
        });
        if (around) open.push({ ...p, d: Math.hypot(x, y) });
      }
    }
    open.sort((a, b) => a.d - b.d);
    const sites: LngLat[] = [];
    for (const p of open) {
      if (sites.length >= 3) break;
      if (sites.every((s) => metres(s, p) > 160)) sites.push({ lng: p.lng, lat: p.lat });
    }
    if (sites.length) return sites;
  }
  // No water: from the tallest roof near the middle.
  const tall = roofs.filter((r) => metres(r, centre) < radius * 0.5).sort((a, b) => b.height - a.height)[0];
  return tall ? [{ lng: tall.lng, lat: tall.lat }] : [{ ...centre }];
}

/** Spots along the paths near the launch sites, where crowds gather to watch (facing the show). */
export function viewingPlaces(sites: LngLat[], g: RoadGraph, ok: (lng: number, lat: number) => boolean, limit = 10): Place[] {
  const out: Place[] = [];
  const perSite = Math.ceil(limit / Math.max(1, sites.length));
  for (const site of sites) {
    const near = g.nodes
      .map((n, i) => ({ n, i, d: metres(n, site) }))
      .filter(({ n, d }) => d > 50 && d < 280 && n.edges.some((e) => walkable(g.edges[e])) && ok(n.lng, n.lat))
      .sort((a, b) => a.d - b.d);
    let added = 0;
    for (const { n } of near) {
      if (added >= perSite || out.length >= limit) break;
      if (out.some((p) => metres(p, n) < 35)) continue;
      out.push({ lng: n.lng, lat: n.lat, category: 'attraction', weight: 14, face: site, event: 'show' });
      added++;
    }
  }
  return out;
}
