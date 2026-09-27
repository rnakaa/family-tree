import { catalogItem, type GameReward } from '@family-tree/plaza';
import { Coins, Gift } from 'lucide-react';
import * as m from '@/paraglide/messages.js';
import { RarityBadge } from '../ui/Closet';
import { catalogName, ItemIcon } from '../ui/ItemIcon';

/**
 * ゲームが終わったときに届いた報酬（#27）：コインと、トロッコのゴールなら宝箱の中身。
 * まだ届いていなければ「開けています…」。
 */
export function RewardLine({
  reward,
  showChest = false,
}: {
  reward: GameReward | undefined;
  /** 宝箱の行も出す（トロッコのゴール）。 */
  showChest?: boolean;
}) {
  if (!reward) {
    return (
      <span className="text-xs text-muted" data-testid="reward-wait">
        {m.trolley_prize_wait()}
      </span>
    );
  }
  const chest = reward.chest;
  const item = chest?.item ? catalogItem(chest.item) : undefined;
  return (
    <span className="flex flex-col items-start gap-1" data-testid="reward">
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm">
        {reward.coins > 0 ? (
          <span
            className="flex items-center gap-1 font-semibold text-[#9a6a00] dark:text-[#ffd970]"
            data-testid="reward-coins"
          >
            <Coins className="size-3.5" aria-hidden />
            {m.stamp_reward({ count: reward.coins })}
          </span>
        ) : (
          !reward.capped && <span className="text-xs text-muted">{m.reward_short_game()}</span>
        )}
        {reward.capped && (
          <span className="text-xs text-muted" data-testid="reward-capped">
            {m.reward_capped()}
          </span>
        )}
      </span>
      {showChest && chest && (
        <span
          className="flex items-center gap-2 text-xs text-muted"
          data-testid="reward-chest"
          data-item={chest.item && !chest.duplicate ? chest.item : undefined}
        >
          {item ? (
            <>
              <ItemIcon item={item} size={24} />
              <span className="text-ink">{catalogName(item)}</span>
              <RarityBadge rarity={item.rarity} />
              {chest.duplicate && <span>{m.chest_duplicate({ count: chest.coins })}</span>}
            </>
          ) : (
            <>
              <Gift className="size-4 text-accent" aria-hidden />
              <span>{m.chest_coins({ count: chest.coins })}</span>
            </>
          )}
        </span>
      )}
    </span>
  );
}
