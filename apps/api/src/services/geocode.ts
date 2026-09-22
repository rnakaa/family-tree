import { env } from '../env.js';
import { logger } from '../logger.js';

export interface GeocodeResult {
  name: string;
  address: string;
  lat: number;
  lng: number;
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
    }[];
    return body
      .map((row) => ({
        name: row.name || (row.display_name ?? '').split(',')[0]?.trim() || '',
        address: row.display_name ?? '',
        lat: Number(row.lat),
        lng: Number(row.lon),
      }))
      .filter((row) => row.name !== '' && Number.isFinite(row.lat) && Number.isFinite(row.lng));
  } catch (error) {
    // 地名が引けなくても、名前だけの場所は登録できる。ここで止めない。
    logger.warn({ err: error }, '地名の検索に失敗しました');
    return [];
  }
}
