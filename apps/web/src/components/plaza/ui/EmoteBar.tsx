import { type Emote, emotes } from '@family-tree/plaza';
import { ChevronsUp, Hand, Music, RotateCw, Smile, ThumbsUp, X } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Kbd } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

const icons: Record<Emote, ReactNode> = {
  wave: <Hand />,
  jump: <ChevronsUp />,
  spin: <RotateCw />,
  nod: <ThumbsUp />,
  dance: <Music />,
};

export const emoteLabel: Record<Emote, () => string> = {
  wave: m.plaza_emote_wave,
  jump: m.plaza_emote_jump,
  spin: m.plaza_emote_spin,
  nod: m.plaza_emote_nod,
  dance: m.plaza_emote_dance,
};

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * 身ぶりのボタン（右下）。PCは 1〜5 のキー、スペースでジャンプ。
 */
export function EmoteBar({
  onEmote,
  children,
}: {
  onEmote: (e: Emote) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (typing(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.code === 'Space') {
        event.preventDefault();
        onEmote('jump');
        return;
      }
      const index = Number(event.key) - 1;
      const emote = emotes[index];
      if (emote) onEmote(emote);
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [onEmote]);

  return (
    <div className="pointer-events-none absolute bottom-[calc(6.25rem+env(safe-area-inset-bottom))] right-3 z-30 flex flex-col items-end gap-2 md:bottom-6 md:right-6">
      {open && (
        <div
          role="menu"
          aria-label={m.plaza_emotes()}
          className="glass pointer-events-auto flex animate-rise-in flex-col gap-0.5 rounded-[20px] p-1.5"
        >
          {emotes.map((emote, index) => (
            <button
              key={emote}
              type="button"
              role="menuitem"
              onClick={() => onEmote(emote)}
              className="flex min-h-10 items-center gap-2.5 rounded-[14px] px-3 text-sm text-ink transition-colors hover:bg-sunken/70 active:scale-[0.97] [&_svg]:size-4"
            >
              <span className="text-accent" aria-hidden>
                {icons[emote]}
              </span>
              <span className="flex-1 text-left">{emoteLabel[emote]()}</span>
              <Kbd className="hidden md:inline-flex">{index + 1}</Kbd>
            </button>
          ))}
        </div>
      )}
      <div className="pointer-events-auto flex items-center gap-2">
        {children}
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-expanded={open}
          aria-label={m.plaza_emotes()}
          data-tour="plaza-emotes"
          className={cn(
            'grid size-12 place-items-center rounded-full shadow-float transition-transform active:scale-95 [&_svg]:size-5',
            open ? 'bg-ink text-paper' : 'glass text-ink',
          )}
        >
          {open ? <X aria-hidden /> : <Smile aria-hidden />}
        </button>
      </div>
    </div>
  );
}
