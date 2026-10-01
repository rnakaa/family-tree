import { type CatalogItem, flowers, type ItemText } from '@family-tree/plaza';
import { CloudSun, Package, PawPrint, Sparkles, Sprout, Ticket } from 'lucide-react';
import { getLocale } from '@/paraglide/runtime.js';
import { ItemSwatch } from './Closet';

/** 品物の名前（画面の言語で）。 */
export function catalogName(item: CatalogItem): string {
  return textOf(item.name);
}

/** 3つの言語を持つ文を、画面の言語で。 */
export function textOf(text: ItemText): string {
  const locale = getLocale() as keyof ItemText;
  return text[locale] ?? text.ja;
}

/** 特別な品の絵と色（景色チケット・お天気玉・花火）。 */
const specialLooks = {
  scenery: { Icon: Ticket, background: 'linear-gradient(135deg, #f7a8c4, #6b74d6)' },
  weather: { Icon: CloudSun, background: 'linear-gradient(135deg, #bfe3ff, #ffe08a)' },
  fireworks: { Icon: Sparkles, background: 'linear-gradient(135deg, #2b2f5a, #ff6b8f)' },
} as const;

/** 品物の絵（服は色見本、ペット・花の種・特別な品は色の丸に印、そのほかは箱）。お店とプレゼントで使う。 */
export function ItemIcon({ item, size = 56 }: { item: CatalogItem; size?: number }) {
  if (item.kind === 'wear') return <ItemSwatch item={item.wear} size={size} />;
  const icon = { width: size * 0.43, height: size * 0.43 };
  if (item.kind === 'pet') {
    // おとものペット（#44）：体の色の丸に、足あと。
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full shadow-xs ring-1 ring-black/5"
        style={{
          width: size,
          height: size,
          background: `linear-gradient(135deg, ${item.pet.accent}, ${item.pet.color})`,
        }}
      >
        <PawPrint style={icon} className="text-white drop-shadow-sm" aria-hidden />
      </span>
    );
  }
  if (item.kind === 'seed') {
    // 花の種（#45）：その花の色の丸に、芽。
    const flower = flowers[item.seed.flower];
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full shadow-xs ring-1 ring-black/5"
        style={{
          width: size,
          height: size,
          background: `linear-gradient(135deg, ${flower.petals[0]}, ${flower.petals[1] ?? flower.center})`,
        }}
      >
        <Sprout style={icon} className="text-emerald-800/80 drop-shadow-sm" aria-hidden />
      </span>
    );
  }
  if (item.kind === 'special') {
    const { Icon, background } = specialLooks[item.special.effect];
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full shadow-xs ring-1 ring-black/5"
        style={{ width: size, height: size, background }}
      >
        <Icon style={icon} className="text-white drop-shadow-sm" aria-hidden />
      </span>
    );
  }
  return (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-sunken"
      style={{ width: size, height: size }}
    >
      <Package style={icon} className="text-muted" aria-hidden />
    </span>
  );
}
