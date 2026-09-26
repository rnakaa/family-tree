import { useQuery } from '@tanstack/react-query';
import { Coins } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';

/**
 * ひろばのコインの数（rnakaa/family-tree#22）。増えたら、ぴょんとはねて「+20」が浮かぶ。
 * 押すと、今日もらった量と、コインの記録が開く。
 */
export function CoinBadge({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const wallet = useQuery({ queryKey: ['plaza-wallet'], queryFn: api.plazaWallet });
  const balance = wallet.data?.balance ?? null;
  const previous = useRef<number | null>(null);
  const [gain, setGain] = useState<{ amount: number; key: number } | null>(null);

  useEffect(() => {
    if (balance === null) return;
    const before = previous.current;
    previous.current = balance;
    if (before !== null && balance > before) setGain({ amount: balance - before, key: Date.now() });
  }, [balance]);

  useEffect(() => {
    if (!gain) return;
    const timer = window.setTimeout(() => setGain(null), 1400);
    return () => window.clearTimeout(timer);
  }, [gain]);

  const locale = getLocale();
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-label={balance === null ? m.coins_title() : m.coins_label({ count: balance })}
      data-testid="coin-balance"
      data-balance={balance ?? undefined}
      className="relative flex items-center gap-1.5 whitespace-nowrap rounded-full bg-[#fff3c4] px-2.5 py-1 text-xs font-semibold text-[#7a5200] shadow-xs transition-colors hover:bg-[#ffeaa0] dark:bg-[#4a3a10] dark:text-[#ffd970]"
    >
      {/* はねるたびに作り直す（key を変える）。浮かぶ「+20」とは別の key にする。 */}
      <Coins
        key={`coin-${gain?.key ?? 0}`}
        className={cn('size-3.5', gain && 'animate-bounce-once')}
        aria-hidden
      />
      <span className="tabular-nums">
        {balance === null ? '…' : balance.toLocaleString(locale)}
      </span>
      {gain && (
        <span
          key={`gain-${gain.key}`}
          className="coin-gain pointer-events-none absolute right-full top-1/2 mr-1.5 -translate-y-1/2 text-xs font-bold text-[#b07800] dark:text-[#ffd970]"
          aria-hidden
        >
          +{gain.amount}
        </span>
      )}
    </button>
  );
}
