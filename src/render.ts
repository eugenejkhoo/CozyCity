/**
 * Drawing the little world on a canvas over the map: soft chunky cars, bobbing
 * blob people, and rain or snow. Everything is drawn in screen pixels at an
 * exaggerated, toy-like size so it reads as cute rather than realistic.
 */

/** Metres per screen pixel for MapLibre's 512-px tiles. */
export function metresPerPixel(lat: number, zoom: number): number {
  return (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
}

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));

export function carSize(mpp: number): { len: number; wid: number } {
  const len = clamp(9 / mpp, 5, 34); // about twice life size: toy cars
  return { len, wid: len * 0.52 };
}

export function personSize(mpp: number): number {
  return clamp(2.4 / mpp, 2.5, 9);
}

/**
 * A rounded little car centred at (x, y), pointing along `angle`.
 * `side` shifts it into its lane (+1 right of travel, -1 left).
 */
export function drawCar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  angle: number,
  len: number,
  wid: number,
  colour: string,
  dark: number,
  alpha: number,
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(angle);
  const r = wid * 0.42;
  // Soft shadow.
  ctx.fillStyle = `rgba(60, 40, 90, ${0.16 + dark * 0.1})`;
  ctx.beginPath();
  ctx.ellipse(wid * 0.12, wid * 0.22, len * 0.56, wid * 0.62, 0, 0, Math.PI * 2);
  ctx.fill();
  // Body.
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.roundRect(-len / 2, -wid / 2, len, wid, r);
  ctx.fill();
  // Roof and windscreen: a lighter cap and a pale glass strip.
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.roundRect(-len * 0.22, -wid * 0.34, len * 0.42, wid * 0.68, r * 0.6);
  ctx.fill();
  ctx.fillStyle = 'rgba(120,160,210,0.55)';
  ctx.beginPath();
  ctx.roundRect(len * 0.18, -wid * 0.32, len * 0.1, wid * 0.64, r * 0.3);
  ctx.fill();
  if (dark > 0.45) {
    const glow = Math.min(1, (dark - 0.45) / 0.3);
    // Headlight pool ahead, then two warm lamps and red tail lights.
    const g = ctx.createRadialGradient(len * 0.9, 0, 0, len * 0.9, 0, len * 0.9);
    g.addColorStop(0, `rgba(255, 236, 170, ${0.38 * glow})`);
    g.addColorStop(1, 'rgba(255, 236, 170, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(len * 0.9, 0, len * 0.9, wid * 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = `rgba(255, 246, 200, ${glow})`;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(len * 0.47, s * wid * 0.28, Math.max(1, wid * 0.11), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(255, 90, 110, ${glow})`;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(-len * 0.48, s * wid * 0.3, Math.max(0.8, wid * 0.09), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** A round little person; `bob` lifts them as they walk. */
export function drawPerson(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, colour: string, bob: number, alpha: number): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = 'rgba(60, 40, 90, 0.18)';
  ctx.beginPath();
  ctx.ellipse(x, y + r * 0.55, r * 0.85, r * 0.38, 0, 0, Math.PI * 2);
  ctx.fill();
  const cy = y - r * 0.35 - Math.max(0, bob) * r * 0.35;
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, cy, r, 0, Math.PI * 2);
  ctx.fill();
  // A soft highlight makes them look like little gummy blobs.
  ctx.fillStyle = 'rgba(255,255,255,0.5)';
  ctx.beginPath();
  ctx.arc(x - r * 0.35, cy - r * 0.35, r * 0.32, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

interface Drop {
  x: number;
  y: number;
  v: number;
  len: number;
  sway: number;
}

/** Rain streaks or drifting snowflakes in screen space, plus little splash rings. */
export class Precipitation {
  private drops: Drop[] = [];
  private splashes: { x: number; y: number; t: number }[] = [];

  update(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    dt: number,
    kind: 'rain' | 'snow' | 'none',
    intensity: number,
    dark: number,
    splashes: boolean,
  ): void {
    const target = kind === 'none' ? 0 : Math.round((kind === 'snow' ? 160 : 260) * intensity);
    while (this.drops.length < target) this.drops.push(this.newDrop(w, h, kind, true));
    if (this.drops.length > target) this.drops.length = target;
    if (!target && !this.splashes.length) return;

    ctx.save();
    if (kind === 'rain') {
      ctx.strokeStyle = dark > 0.5 ? 'rgba(200, 210, 255, 0.35)' : 'rgba(110, 140, 190, 0.35)';
      ctx.lineWidth = 1.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (const d of this.drops) {
        d.y += d.v * dt;
        d.x += d.v * 0.18 * dt;
        if (d.y > h) Object.assign(d, this.newDrop(w, h, kind, false));
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - d.len * 0.18, d.y - d.len);
      }
      ctx.stroke();
      if (splashes && Math.random() < intensity * dt * 25) this.splashes.push({ x: Math.random() * w, y: Math.random() * h, t: 0 });
    } else if (kind === 'snow') {
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      for (const d of this.drops) {
        d.sway += dt;
        d.y += d.v * dt;
        d.x += Math.sin(d.sway) * 12 * dt;
        if (d.y > h) Object.assign(d, this.newDrop(w, h, kind, false));
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.len, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // Rings where drops land, fading out.
    ctx.strokeStyle = dark > 0.5 ? 'rgba(200, 210, 255, 0.4)' : 'rgba(110, 140, 190, 0.4)';
    ctx.lineWidth = 1;
    this.splashes = this.splashes.filter((s) => (s.t += dt) < 0.6);
    for (const s of this.splashes) {
      ctx.globalAlpha = 1 - s.t / 0.6;
      ctx.beginPath();
      ctx.ellipse(s.x, s.y, 2 + s.t * 14, 1 + s.t * 6, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private newDrop(w: number, h: number, kind: 'rain' | 'snow' | 'none', anywhere: boolean): Drop {
    const snow = kind === 'snow';
    return {
      x: Math.random() * w * 1.1 - w * 0.1,
      y: anywhere ? Math.random() * h : -20,
      v: snow ? 25 + Math.random() * 35 : 520 + Math.random() * 260,
      len: snow ? 1.2 + Math.random() * 2.2 : 9 + Math.random() * 12,
      sway: Math.random() * 6,
    };
  }
}
