/**
 * Live weather from Open-Meteo (free, no key, browser-friendly, worldwide).
 * Their free tier is for non-commercial use; a paid product needs their
 * commercial plan or a small server of our own.
 */

export type Mood = 'clear' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'storm' | 'snow';

export interface Weather {
  mood: Mood;
  /** 0 … 1: how hard it's raining or snowing, for particles and sound. */
  intensity: number;
  temperature: number | null;
  /** e.g. "Light drizzle". */
  text: string;
  /** The place's offset from UTC in seconds, for showing local time. */
  utcOffset: number;
  timezone: string;
}

/** WMO weather codes, as Open-Meteo reports them. */
export function moodOf(code: number): { mood: Mood; intensity: number; text: string } {
  if (code === 0) return { mood: 'clear', intensity: 0, text: 'Clear' };
  if (code <= 2) return { mood: 'clear', intensity: 0, text: 'Mostly clear' };
  if (code === 3) return { mood: 'cloudy', intensity: 0, text: 'Overcast' };
  if (code === 45 || code === 48) return { mood: 'fog', intensity: 0.3, text: 'Foggy' };
  if (code >= 51 && code <= 57) return { mood: 'drizzle', intensity: code >= 55 ? 0.35 : 0.2, text: code >= 55 ? 'Drizzle' : 'Light drizzle' };
  if (code >= 61 && code <= 67) return { mood: 'rain', intensity: code >= 65 ? 0.9 : code >= 63 ? 0.6 : 0.4, text: code >= 65 ? 'Heavy rain' : code >= 63 ? 'Rain' : 'Light rain' };
  if (code >= 71 && code <= 77) return { mood: 'snow', intensity: code >= 75 ? 0.8 : 0.45, text: code >= 75 ? 'Heavy snow' : 'Snow' };
  if (code >= 80 && code <= 82) return { mood: 'rain', intensity: code === 82 ? 1 : code === 81 ? 0.7 : 0.45, text: 'Showers' };
  if (code >= 85 && code <= 86) return { mood: 'snow', intensity: 0.6, text: 'Snow showers' };
  if (code >= 95) return { mood: 'storm', intensity: 1, text: 'Thunderstorm' };
  return { mood: 'cloudy', intensity: 0, text: 'Cloudy' };
}

export const FALLBACK: Weather = { mood: 'clear', intensity: 0, temperature: null, text: 'Clear', utcOffset: 0, timezone: 'UTC' };

export async function fetchWeather(lat: number, lng: number): Promise<Weather> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(3)}&longitude=${lng.toFixed(3)}` +
    '&current=temperature_2m,weather_code&timezone=auto';
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`weather answered ${res.status}`);
  const body = (await res.json()) as {
    utc_offset_seconds: number;
    timezone: string;
    current: { temperature_2m: number; weather_code: number };
  };
  return {
    ...moodOf(body.current.weather_code),
    temperature: body.current.temperature_2m,
    utcOffset: body.utc_offset_seconds,
    timezone: body.timezone,
  };
}

/** Weather the person can pick instead of live. */
export const PRESET_WEATHER: Record<'clear' | 'rain' | 'snow', Omit<Weather, 'utcOffset' | 'timezone' | 'temperature'>> = {
  clear: { mood: 'clear', intensity: 0, text: 'Clear' },
  rain: { mood: 'rain', intensity: 0.6, text: 'Rain' },
  snow: { mood: 'snow', intensity: 0.6, text: 'Snow' },
};
