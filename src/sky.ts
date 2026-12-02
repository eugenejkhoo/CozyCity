/**
 * Where the sun is, for any place and moment, so the city's light follows
 * the real day. NOAA's simplified solar position formula (accurate to well
 * under a degree, plenty for choosing day, dusk or night).
 */

const rad = Math.PI / 180;

/** Sun altitude above the horizon in degrees (negative at night). */
export function sunAltitude(date: Date, lat: number, lng: number): number {
  return sunPosition(date, lat, lng).altitude;
}

/** Where the sun is, in degrees: altitude above the horizon, and azimuth clockwise from north (90 east, 180 south). */
export function sunPosition(date: Date, lat: number, lng: number): { altitude: number; azimuth: number } {
  const jd = date.getTime() / 86_400_000 + 2440587.5;
  const n = jd - 2451545.0;
  const L = (280.46 + 0.9856474 * n) % 360;
  const g = ((357.528 + 0.9856003 * n) % 360) * rad;
  const lambda = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const epsilon = (23.439 - 0.0000004 * n) * rad;
  const decl = Math.asin(Math.sin(epsilon) * Math.sin(lambda));
  const ra = Math.atan2(Math.cos(epsilon) * Math.sin(lambda), Math.cos(lambda));
  const gmst = (18.697374558 + 24.06570982441908 * n) % 24;
  const hourAngle = (gmst * 15 + lng) * rad - ra;
  const alt = Math.asin(Math.sin(lat * rad) * Math.sin(decl) + Math.cos(lat * rad) * Math.cos(decl) * Math.cos(hourAngle));
  // Measured from south, westward; turned to clockwise from north.
  const fromSouth = Math.atan2(Math.sin(hourAngle), Math.cos(hourAngle) * Math.sin(lat * rad) - Math.tan(decl) * Math.cos(lat * rad));
  return { altitude: alt / rad, azimuth: ((fromSouth / rad + 180) % 360 + 360) % 360 };
}

export type Phase = 'day' | 'golden' | 'dusk' | 'night';

/**
 * How dark it is, 0 (full day) … 1 (full night), with the in-between used for
 * a warm dusk. Day above 10°, dusk blends down to civil twilight (-6°),
 * night below -10°.
 */
export function darkness(altitude: number): number {
  if (altitude >= 10) return 0;
  if (altitude <= -10) return 1;
  return (10 - altitude) / 20;
}

export function phaseOf(dark: number): Phase {
  if (dark <= 0.05) return 'day';
  if (dark < 0.45) return 'golden';
  if (dark < 0.85) return 'dusk';
  return 'night';
}
