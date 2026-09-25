import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { closeDb, getDb, schema } from '../db/index.js';
import { logger } from '../logger.js';
import { findPlaceNames, geocodingEnabled } from '../services/geocode.js';

/**
 * 登録済みの場所に、言語ごとの名前をあとから埋める（rnakaa/family-tree#16）。
 * 英語やロシア語の画面でも、地名をその言語で出せるようにする。
 *
 * OpenStreetMap（Nominatim）に1か所ずつ、1秒あけて問い合わせる。
 * 何度流してもよい（まだ名前のない場所だけを探す）。見つからなかった場所は、そのまま残る。
 */
async function main(): Promise<void> {
  if (!geocodingEnabled()) {
    console.log('GEOCODER_URL が空なので、地名を探せません。');
    return;
  }
  const db = getDb();
  const places = await db
    .select({
      id: schema.places.id,
      name: schema.places.name,
      lat: schema.places.lat,
      lng: schema.places.lng,
    })
    .from(schema.places)
    .where(
      and(isNull(schema.places.names), isNotNull(schema.places.lat), isNotNull(schema.places.lng)),
    );
  console.log(`まだ言語ごとの名前がない場所：${places.length}か所`);

  let filled = 0;
  for (const place of places) {
    const names = await findPlaceNames({ name: place.name, lat: place.lat!, lng: place.lng! });
    if (!names) {
      console.log(`  見つかりませんでした：${place.name}`);
      continue;
    }
    await db.update(schema.places).set({ names }).where(eq(schema.places.id, place.id));
    filled += 1;
    console.log(`  ${place.name} → ${[names.en, names.ru].filter(Boolean).join(' / ')}`);
  }
  console.log(`${filled}か所に名前を入れました。`);
  await closeDb();
}

main().catch((error) => {
  logger.fatal({ err: error }, '地名を埋められませんでした');
  process.exit(1);
});
