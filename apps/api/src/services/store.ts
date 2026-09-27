import {
  type CatalogItem,
  catalog,
  catalogItem,
  type EconomyConfig,
  onSale,
  priceOf,
  prices,
  scaledPrice,
  seededRandom,
  tankExpansionPrice,
  windowLastDay,
} from '@family-tree/plaza';
import { and, count, eq } from 'drizzle-orm';
import { type Database, type Executor, schema } from '../db/index.js';
import { ApiError } from '../errors.js';
import { errorText } from '../i18n/errors.js';
import { announceWallet, coinDay, spendWithin } from './coins.js';
import { economyConfig } from './economy-config.js';
import { grantItem, inventory, ownedItems } from './inventory.js';

/**
 * ひろばのお店（rnakaa/family-tree#25）。何をいくらで売るかは品物の表（catalog）が決める。
 * 買うと、コインを使って品物を入れる（1つのトランザクションで。途中で失敗したら、どちらもなかったことになる）。
 */

export class StoreError extends ApiError {}

/** 数を持てる品を、一度に買える袋の数。 */
export const MAX_PACKS = 20;
/** 今日のおすすめの数。 */
const PICKS = 4;

export interface StoreEntry {
  itemId: string;
  kind: CatalogItem['kind'];
  price: number;
  /** 1回（1袋）で入る数。 */
  pack: number;
  /** いま持っている数（服は0か1）。 */
  owned: number;
  /** 期間限定なら、終わる時刻と、あと何回買えるか（上限がなければ null）。 */
  limited: { endsAt: string; remaining: number | null } | null;
}

export interface StoreListing {
  day: string;
  items: StoreEntry[];
  /** 今日のおすすめ（日付から決まる並び。まだ持っていない品を先に）。 */
  picks: string[];
}

function packOf(item: CatalogItem): number {
  return item.kind === 'bait' ? item.bait.pack : 1;
}

/** 期間の最後の日が終わる時刻（その次の日の、日本時間の0時）。 */
function endOf(day: string): string {
  return new Date(Date.parse(`${day}T00:00:00+09:00`) + 24 * 60 * 60 * 1000).toISOString();
}

function hashOf(text: string): number {
  let hash = 2166136261;
  for (const char of text) {
    hash ^= char.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** その品を、これまでに買った回数（期間限定の上限を数える）。 */
async function timesBought(db: Executor, userId: string, itemId: string): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(schema.plazaCoinLedger)
    .where(
      and(
        eq(schema.plazaCoinLedger.userId, userId),
        eq(schema.plazaCoinLedger.reason, 'purchase'),
        eq(schema.plazaCoinLedger.ref, itemId),
      ),
    );
  return row?.total ?? 0;
}

/** 水槽の拡張（#37）の次の値段（特別な品の倍率をかける）。もう最大なら null。 */
function tankPrice(owned: number, config: EconomyConfig): number | null {
  const base = tankExpansionPrice(owned);
  return base === null ? null : scaledPrice(base, config.priceScale.special);
}

/** 今日の品ぞろえ（期間・値段・持っているか）。 */
export async function storeListing(
  db: Database,
  userId: string,
  now: Date = new Date(),
): Promise<StoreListing> {
  const day = coinDay(now);
  const owned = new Map(
    (await inventory(db, userId, now)).map((row) => [row.itemId, row.quantity]),
  );
  // 値段の倍率は、オーナーが変えられる（#30）。
  const config = await economyConfig(db);
  const items: StoreEntry[] = [];
  for (const item of catalog) {
    if (!onSale(item, day)) continue;
    // 水槽の拡張（#37）は、持っている数で値段が上がり、最大まで広げたら並べない。
    const tank = item.kind === 'aquarium-slot' ? tankPrice(owned.get(item.id) ?? 0, config) : 0;
    if (tank === null) continue;
    let limited: StoreEntry['limited'] = null;
    if (item.limited) {
      const perUser = item.limited.perUser;
      limited = {
        endsAt: endOf(windowLastDay(item.limited, day)),
        remaining: perUser ? Math.max(0, perUser - (await timesBought(db, userId, item.id))) : null,
      };
    }
    items.push({
      itemId: item.id,
      kind: item.kind,
      price: item.kind === 'aquarium-slot' ? tank : priceOf(item, config)!,
      pack: packOf(item),
      owned: owned.get(item.id) ?? 0,
      limited,
    });
  }

  // 今日のおすすめ：日付から決まる順に混ぜ（毎日少し変わる）、まだ持っていない品を先に並べる。
  const random = seededRandom(hashOf(day));
  const shuffled = items.filter((entry) => !entry.limited);
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[other]] = [shuffled[other]!, shuffled[index]!];
  }
  const picks = [
    ...shuffled.filter((entry) => entry.owned === 0),
    ...shuffled.filter((entry) => entry.owned > 0),
  ]
    .slice(0, PICKS)
    .map((entry) => entry.itemId);
  return { day, items, picks };
}

export interface PurchaseInput {
  itemId: string;
  /** 袋の数（服は1）。 */
  quantity: number;
  /** 二度押しで二重に買わないための、1回の「買う」ごとの鍵。 */
  key: string;
}

export interface PurchaseResult {
  itemId: string;
  /** 入った数。 */
  quantity: number;
  /** 使ったコイン。 */
  spent: number;
  balance: number;
  /** 同じ鍵で、もう買ってあった（今回は何もしていない）。 */
  duplicate: boolean;
}

/**
 * 買う。売っていない品・期間の外は 409（not_on_sale）、コインが足りなければ 409（coins_short）、
 * もう持っている服は 409（already_owned）、期間限定の上限に届いたら 409（purchase_limit）。
 * 財布をロックしてから確かめるので、二度押ししても1回分しか買えない。
 */
export async function purchase(
  db: Database,
  userId: string,
  input: PurchaseInput,
  now: Date = new Date(),
): Promise<PurchaseResult> {
  const item = catalogItem(input.itemId);
  const day = coinDay(now);
  if (!item || !onSale(item, day)) {
    throw new StoreError(409, 'not_on_sale', errorText.notOnSale);
  }
  const limitedOnce = !!item.limited?.perUser;
  const packs = input.quantity;
  if (
    !Number.isInteger(packs) ||
    packs < 1 ||
    packs > MAX_PACKS ||
    ((!item.stackable || limitedOnce) && packs !== 1)
  ) {
    throw new StoreError(422, 'purchase_quantity', errorText.purchaseQuantity);
  }
  const quantity = packOf(item) * packs;
  // 値段の倍率は、オーナーが変えられる（#30）。水槽の拡張（#37）は、持っている数で値段が上がる。
  const config = await economyConfig(db);
  let price = priceOf(item, config)!;
  if (item.kind === 'aquarium-slot') {
    if (packs !== 1) throw new StoreError(422, 'purchase_quantity', errorText.purchaseQuantity);
    const owned = (await inventory(db, userId, now)).find((row) => row.itemId === item.id);
    const next = tankPrice(owned?.quantity ?? 0, config);
    if (next === null) throw new StoreError(409, 'tank_full', errorText.tankFull);
    price = next;
  }
  const result = await db.transaction(async (tx) => {
    const change = await spendWithin(tx, userId, price * packs, 'purchase', {
      key: `purchase:${userId}:${input.key}`,
      ref: item.id,
      now,
    });
    if (change.duplicate) return change;
    // ここから先で断ると、上で使ったコインも元に戻る（同じトランザクションなので）。
    if (!item.stackable && (await ownedItems(tx, userId, now)).includes(item.id)) {
      throw new StoreError(409, 'already_owned', errorText.alreadyOwned);
    }
    // いまの買い物も台帳に入ったので、それも含めて数える。
    if (item.limited?.perUser && (await timesBought(tx, userId, item.id)) > item.limited.perUser) {
      throw new StoreError(409, 'purchase_limit', errorText.purchaseLimit);
    }
    // 同時に2回押しても、最大を超えては広げない（ここで断ると、使ったコインも戻る）。
    if (item.kind === 'aquarium-slot') {
      const owned = (await inventory(tx, userId, now)).find((row) => row.itemId === item.id);
      if ((owned?.quantity ?? 0) >= prices.tankExpansions.length) {
        throw new StoreError(409, 'tank_full', errorText.tankFull);
      }
    }
    await grantItem(tx, userId, item.id, 'purchase', { quantity, now });
    return change;
  });
  await announceWallet(userId, result, 'purchase');
  return {
    itemId: item.id,
    quantity,
    spent: -result.delta,
    balance: result.balance,
    duplicate: result.duplicate,
  };
}
