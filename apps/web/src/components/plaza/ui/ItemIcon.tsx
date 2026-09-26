import type { CatalogItem, ItemText } from '@family-tree/plaza';
import { Package, Worm } from 'lucide-react';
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

/** 品物の絵（服は色見本、エサは色の丸に虫、そのほかは箱）。お店とプレゼントで使う。 */
export function ItemIcon({ item, size = 56 }: { item: CatalogItem; size?: number }) {
  if (item.kind === 'wear') return <ItemSwatch item={item.wear} size={size} />;
  const icon = { width: size * 0.43, height: size * 0.43 };
  if (item.kind === 'bait') {
    return (
      <span
        className="grid shrink-0 place-items-center rounded-full shadow-xs ring-1 ring-black/5"
        style={{ width: size, height: size, background: item.bait.color }}
      >
        <Worm style={icon} className="text-black/55" aria-hidden />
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
