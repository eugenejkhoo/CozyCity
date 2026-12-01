/**
 * Snow on the ground (0 … 1): it settles while it snows (faster when it's
 * heavy), and melts slowly once it stops, faster in rain. Arriving while
 * it's already snowing, the town is already white.
 */
export function settleSnow(cover: number, dt: number, precipitation: 'none' | 'rain' | 'snow', intensity: number, pace = 1): number {
  const snowing = precipitation === 'snow';
  if (cover < 0) return snowing ? 0.9 : 0;
  const k = dt * Math.min(4, pace);
  if (snowing) return Math.min(1, cover + k * (0.012 + 0.03 * intensity));
  return Math.max(0, cover - k * (precipitation === 'rain' ? 0.02 : 0.004));
}
