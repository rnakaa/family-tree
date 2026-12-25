import type { Locale } from '@family-tree/shared';

/**
 * 合言葉の例を作るための言葉。身近で、打ちまちがえにくく、書き方が1通りのもの。
 * 日本語は、漢字とかなの違いで入れなくなるのを避けて、ひらがなだけにする。
 * どれも64語（この端末の乱数から、かたよりなく選べる数）。
 */
export const exampleWords: Record<Locale, string> = {
  ja: `あさひ あじさい あまぐも いずみ いちご いなほ うぐいす うさぎ うちわ えんぴつ おにぎり かえで
    かざぐるま かばん かもめ きつね きなこ くじら くるみ けやき こおり こたつ ことり さくら ざぶとん
    しおり しずく すいか すずめ せんろ そよかぜ たいこ たけのこ たんぽぽ ちょうちん つくし つばめ
    てがみ とうだい どんぐり なぎさ にじいろ ねこやなぎ のれん はちみつ はなび ひまわり ひつじ
    ふうせん ふくろう へちま ほたる まつぼっくり みかん みなと むぎわら めだか もみじ やかん ゆうやけ
    ゆきだるま よもぎ らっこ りんご`,
  en: `acorn apple autumn basket bicycle blanket breeze bridge button candle canyon castle cherry cinnamon
    cloud clover compass copper cottage cricket daisy dolphin feather forest garden ginger harbor
    honey island jacket kettle ladder lantern lemon maple marble meadow mitten morning mountain
    nutmeg orchard otter paddle pebble pepper picnic pillow planet pocket pumpkin rabbit ribbon
    river saddle silver sparrow sunset teapot thunder tulip violet walnut window`,
  ru: `апельсин арбуз барабан береза варежка василек веранда ветер вишня гитара гнездо дельфин дерево
    дорога дубрава жемчуг звезда зеркало капля карандаш качели клубника ключик колокол компас корабль
    корзина костер кружка лампа ландыш лестница лимон лодка луна малина маяк мельница молоко мостик
    облако огонек озеро орех остров парус песня пирог подушка подкова радуга ракушка ромашка рябина
    самовар сирень скрипка снегирь сосна тропинка фонарь чайник шишка яблоко`,
};

/** 5つの言葉をつなげた、合言葉の例。 */
export function examplePassphrase(locale: Locale): string {
  const words = exampleWords[locale].split(/\s+/);
  const picked = new Set<string>();
  while (picked.size < 5) {
    const [byte] = crypto.getRandomValues(new Uint8Array(1));
    picked.add(words[byte! % words.length]!);
  }
  return [...picked].join(' ');
}
