/**
 * Screen-space helpers: map scale, and rain or snow drawn on a canvas over the
 * map. (Cars, people and everything else live in the 3D layer, scene/layer.ts.)
 */

/** Metres per screen pixel for MapLibre's 512-px tiles. */
export function metresPerPixel(lat: number, zoom: number): number {
  return (40_075_016.686 * Math.cos((lat * Math.PI) / 180)) / (512 * 2 ** zoom);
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
