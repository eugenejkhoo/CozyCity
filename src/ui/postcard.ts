/**
 * Postcards: the view right now, framed on a cream card with the
 * neighbourhood's stamp, a postmark and a caption of the place and moment
 * ("Chinatown, Singapore · 3:00 pm, Saturday · Clear, 27°"), plus the map's
 * credits. Captured from the map's own canvas (and the rain layer), so no
 * controls appear in it.
 */
import type { Map as MlMap } from 'maplibre-gl';

export interface PostcardText {
  place: string;
  city: string;
  when: string;
  /** Weather, festival or a rare moment. */
  extra: string[];
  /** Stamp image (SVG) and the city's colour. */
  stamp: string;
  colour: string;
  /** For the postmark: "1 DEC 2026". */
  date: string;
}

/** The map's pixels from the frame just drawn (the drawing buffer is only readable during the frame). */
function grab(map: MlMap, overlay: HTMLCanvasElement | null): Promise<HTMLCanvasElement> {
  return new Promise((resolve) => {
    map.once('render', () => {
      const src = map.getCanvas();
      const c = document.createElement('canvas');
      c.width = src.width;
      c.height = src.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(src, 0, 0);
      if (overlay && overlay.width) ctx.drawImage(overlay, 0, 0, c.width, c.height);
      resolve(c);
    });
    map.triggerRepaint();
  });
}

const loadImage = (svg: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });

const round = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) => {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
};

export async function makePostcard(map: MlMap, overlay: HTMLCanvasElement | null, t: PostcardText): Promise<Blob> {
  const shot = await grab(map, overlay);
  // The photo at up to 1600 px wide, framed with a margin and a caption strip.
  const pw = Math.min(1600, shot.width);
  const ph = Math.round((shot.height / shot.width) * pw);
  const m = Math.round(pw * 0.035);
  const strip = Math.round(pw * 0.11);
  const W = pw + m * 2;
  const H = ph + m + strip;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fbf6ee';
  ctx.fillRect(0, 0, W, H);
  // The photo, softly rounded.
  ctx.save();
  round(ctx, m, m, pw, ph, m * 0.5);
  ctx.clip();
  ctx.drawImage(shot, m, m, pw, ph);
  ctx.restore();

  // The stamp, top right, slightly tilted; and a postmark over its corner.
  const stamp = await loadImage(t.stamp);
  const ss = Math.round(pw * 0.1);
  ctx.save();
  ctx.translate(W - m - ss * 0.75, m + ss * 0.75);
  ctx.rotate(0.06);
  ctx.shadowColor = 'rgba(60, 40, 80, 0.25)';
  ctx.shadowBlur = ss * 0.08;
  ctx.drawImage(stamp, -ss / 2, -ss / 2, ss, ss);
  ctx.restore();
  ctx.save();
  ctx.translate(W - m - ss * 1.75, m + ss * 1.0);
  ctx.rotate(-0.18);
  ctx.strokeStyle = 'rgba(75, 63, 94, 0.55)';
  ctx.fillStyle = 'rgba(75, 63, 94, 0.6)';
  ctx.lineWidth = Math.max(2, ss * 0.025);
  ctx.beginPath();
  ctx.arc(0, 0, ss * 0.42, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.font = `800 ${Math.round(ss * 0.11)}px Nunito, ui-rounded, sans-serif`;
  ctx.fillText(t.city.toUpperCase(), 0, -ss * 0.08);
  ctx.font = `700 ${Math.round(ss * 0.1)}px Nunito, ui-rounded, sans-serif`;
  ctx.fillText(t.date, 0, ss * 0.12);
  for (const dy of [-0.26, -0.18]) {
    ctx.beginPath();
    ctx.moveTo(ss * 0.5, ss * dy);
    ctx.quadraticCurveTo(ss * 0.9, ss * (dy - 0.06), ss * 1.3, ss * dy);
    ctx.stroke();
  }
  ctx.restore();

  // The caption.
  const y0 = m + ph + strip * 0.44;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#4b3f5e';
  ctx.font = `800 ${Math.round(strip * 0.3)}px Nunito, ui-rounded, sans-serif`;
  ctx.fillText(`${t.place}, ${t.city}`, m * 1.2, y0);
  ctx.fillStyle = '#8a7d99';
  ctx.font = `700 ${Math.round(strip * 0.19)}px Nunito, ui-rounded, sans-serif`;
  ctx.fillText([t.when, ...t.extra].join('  ·  '), m * 1.2, y0 + strip * 0.3);
  // A little heart in the city's colour, and the credits.
  ctx.textAlign = 'right';
  ctx.fillStyle = t.colour;
  ctx.font = `800 ${Math.round(strip * 0.2)}px Nunito, ui-rounded, sans-serif`;
  ctx.fillText('Cozy City', W - m * 1.2, y0);
  ctx.fillStyle = '#a99cb8';
  ctx.font = `600 ${Math.round(strip * 0.12)}px Nunito, ui-rounded, sans-serif`;
  ctx.fillText('Map © OpenStreetMap contributors · OpenMapTiles · OpenFreeMap', W - m * 1.2, y0 + strip * 0.3);

  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('no image'))), 'image/jpeg', 0.9));
}
