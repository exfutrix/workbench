export type WeatherIconKind =
  | 'clear'
  | 'partly'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'storm';

export interface WeatherSnapshot {
  city: string;
  resolvedName: string;
  tempC: number;
  weatherCode: number;
  isDay: boolean;
  description: string;
  iconKind: WeatherIconKind;
  fetchedAt: number;
}

const WEATHER_CACHE_KEY = 'workbench_weather_cache_v1';
const WEATHER_TTL_MS = 30 * 60 * 1000;

export function mapWmoWeather(code: number): {
  description: string;
  iconKind: WeatherIconKind;
} {
  if (code === 0) return { description: '晴朗', iconKind: 'clear' };
  if (code === 1 || code === 2) return { description: '晴间多云', iconKind: 'partly' };
  if (code === 3) return { description: '多云', iconKind: 'cloudy' };
  if (code === 45 || code === 48) return { description: '有雾', iconKind: 'fog' };
  if (code >= 51 && code <= 57) return { description: '细雨', iconKind: 'drizzle' };
  if (code === 61 || code === 63 || code === 80 || code === 81) {
    return { description: '小雨', iconKind: 'rain' };
  }
  if (code === 65 || code === 66 || code === 67 || code === 82) {
    return { description: '大雨', iconKind: 'rain' };
  }
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) {
    return { description: '降雪', iconKind: 'snow' };
  }
  if (code >= 95 && code <= 99) return { description: '雷阵雨', iconKind: 'storm' };
  return { description: '多云', iconKind: 'cloudy' };
}

export function formatTemperature(tempC: number, unit: 'c' | 'f'): number {
  return unit === 'f' ? Math.round((tempC * 9) / 5 + 32) : Math.round(tempC);
}

function readRawCache(): WeatherSnapshot | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as WeatherSnapshot;
    if (
      !parsed ||
      typeof parsed.city !== 'string' ||
      typeof parsed.tempC !== 'number' ||
      typeof parsed.fetchedAt !== 'number'
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function readCachedWeather(city: string): WeatherSnapshot | null {
  const norm = city.trim().toLowerCase();
  if (!norm) return null;
  const cached = readRawCache();
  if (!cached || cached.city.trim().toLowerCase() !== norm) return null;
  if (Date.now() - cached.fetchedAt > WEATHER_TTL_MS) return null;
  return cached;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 6000): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchWeatherForCity(
  city: string,
  options?: { force?: boolean }
): Promise<WeatherSnapshot | null> {
  const trimmed = city.trim();
  if (!trimmed) return null;

  const norm = trimmed.toLowerCase();
  const cachedRaw = readRawCache();
  const sameCityCached =
    cachedRaw && cachedRaw.city.trim().toLowerCase() === norm ? cachedRaw : null;

  if (!options?.force && sameCityCached && Date.now() - sameCityCached.fetchedAt <= WEATHER_TTL_MS) {
    return sameCityCached;
  }

  try {
    const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
      trimmed
    )}&count=1&language=zh&format=json`;
    const geoData = (await fetchJsonWithTimeout(geoUrl)) as {
      results?: Array<{ latitude?: number; longitude?: number; name?: string }>;
    } | null;
    const hit = geoData?.results?.[0];
    if (
      !hit ||
      typeof hit.latitude !== 'number' ||
      typeof hit.longitude !== 'number'
    ) {
      return sameCityCached;
    }

    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${hit.latitude}&longitude=${hit.longitude}&current=temperature_2m,weather_code,is_day&timezone=auto`;
    const wxData = (await fetchJsonWithTimeout(forecastUrl)) as {
      current?: {
        temperature_2m?: number;
        weather_code?: number;
        is_day?: number;
      };
    } | null;
    const cur = wxData?.current;
    if (!cur || typeof cur.temperature_2m !== 'number') {
      return sameCityCached;
    }

    const weatherCode = typeof cur.weather_code === 'number' ? cur.weather_code : 0;
    const mapped = mapWmoWeather(weatherCode);
    const snapshot: WeatherSnapshot = {
      city: trimmed,
      resolvedName: (hit.name || trimmed).trim(),
      tempC: cur.temperature_2m,
      weatherCode,
      isDay: cur.is_day !== 0,
      description: mapped.description,
      iconKind: mapped.iconKind,
      fetchedAt: Date.now(),
    };
    try {
      localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(snapshot));
    } catch {
      // 忽略存储限制
    }
    return snapshot;
  } catch {
    return sameCityCached;
  }
}
