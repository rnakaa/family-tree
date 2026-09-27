import { type Locale, locales, type PlaceNames } from '@family-tree/shared';
import { env } from '../env.js';
import { logger } from '../logger.js';

export interface GeocodeResult {
  name: string;
  /** 言語ごとの名前（OpenStreetMap にあるものだけ）。場所を登録するときに一緒に保存する。 */
  names: PlaceNames;
  address: string;
  lat: number;
  lng: number;
}

/** OpenStreetMap の name:ja・name:en・name:ru を拾う。 */
export function namesFrom(
  details: Record<string, string> | undefined,
  fallback: { locale: string; name: string },
): PlaceNames {
  const names: PlaceNames = {};
  for (const locale of locales) {
    const value = details?.[`name:${locale}`]?.trim();
    if (value) names[locale] = value;
  }
  // 検索した言語の名前は、name:xx がなくても分かっている。
  const own = fallback.locale as Locale;
  if (locales.includes(own) && !names[own] && fallback.name) names[own] = fallback.name;
  return names;
}

/**
 * 住所や地名から緯度経度を引く（OpenStreetMapのNominatim）。
 * 地図にピンを立てるには座標が要るが、手で入力させるのは酷なので用意する。
 *
 * Nominatimは「1秒に1回まで」「連絡先の分かるUser-Agentを付ける」のが条件なので、
 * サーバー側で間隔を空けてから投げる。`GEOCODER_URL` を空にすれば止められる。
 */
let lastCall = 0;

async function waitTurn(): Promise<void> {
  const since = Date.now() - lastCall;
  if (since < 1100) await new Promise((resolve) => setTimeout(resolve, 1100 - since));
  lastCall = Date.now();
}

export function geocodingEnabled(): boolean {
  return env().GEOCODER_URL.trim() !== '';
}

export async function geocode(query: string, locale: string): Promise<GeocodeResult[]> {
  if (!geocodingEnabled()) return [];
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  await waitTurn();
  const url = new URL(env().GEOCODER_URL);
  url.searchParams.set('q', trimmed);
  url.searchParams.set('format', 'jsonv2');
  url.searchParams.set('limit', '6');
  url.searchParams.set('accept-language', locale);
  // 言語ごとの名前も受け取る（ほかの言語の画面でも、その言語の地名を出せるように）。
  url.searchParams.set('namedetails', '1');

  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': `family-tree (${env().APP_URL})`,
        'Accept-Language': locale,
      },
      signal: AbortSignal.timeout(6000),
    });
    if (!response.ok) return [];
    const body = (await response.json()) as {
      name?: string;
      display_name?: string;
      lat?: string;
      lon?: string;
      namedetails?: Record<string, string>;
    }[];
    return body
      .map((row) => {
        const name = row.name || (row.display_name ?? '').split(',')[0]?.trim() || '';
        return {
          name,
          names: namesFrom(row.namedetails, { locale, name }),
          address: row.display_name ?? '',
          lat: Number(row.lat),
          lng: Number(row.lon),
        };
      })
      .filter((row) => row.name !== '' && Number.isFinite(row.lat) && Number.isFinite(row.lng));
  } catch (error) {
    // 地名が引けなくても、名前だけの場所は登録できる。ここで止めない。
    logger.warn({ err: error }, '地名の検索に失敗しました');
    return [];
  }
}

/** 2点のあいだの距離（km）。 */
function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lng - a.lng) * rad) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 登録済みの場所の、言語ごとの名前を探す（あとから埋めるとき）。
 * 同じ名前の別の場所をつかまないよう、登録した座標から10km以内の結果だけを使う。
 */
export async function findPlaceNames(place: {
  name: string;
  lat: number;
  lng: number;
}): Promise<PlaceNames | null> {
  const results = await geocode(place.name, 'ja');
  const near = results
    .filter((result) => distanceKm(result, place) < 10)
    .sort((a, b) => distanceKm(a, place) - distanceKm(b, place))[0];
  if (!near) return null;
  const names = { ...near.names };
  // 日本語の名前は、家族が登録したときの名前を正とする。
  names.ja = place.name;
  return Object.keys(names).length > 1 ? names : null;
}
