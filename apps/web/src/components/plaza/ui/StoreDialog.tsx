import { Store } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import * as m from '@/paraglide/messages.js';

/** お店の前に立ったときの「お店に入りますか？」（#25）。部屋へは移らず、お店の画面が開く。 */
export function StoreDialog({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  const yes = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    yes.current?.focus({ preventScroll: true });
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onNo();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onNo]);

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-[calc(10.5rem+env(safe-area-inset-bottom))] z-30 flex justify-center px-4 md:bottom-24">
      <div
        role="dialog"
        aria-label={m.store_enter_question()}
        data-testid="store-dialog"
        className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
      >
        <span className="mx-auto mb-2 grid size-11 place-items-center rounded-full bg-accent-soft text-accent [&_svg]:size-5">
          <Store aria-hidden />
        </span>
        <p className="serif text-xl text-ink">{m.store_enter_question()}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{m.store_lead()}</p>
        <div className="mt-4 flex justify-center gap-2">
          <Button variant="quiet" onClick={onNo}>
            {m.portal_no()}
          </Button>
          <Button ref={yes} variant="primary" onClick={onYes} data-testid="store-yes">
            {m.portal_yes()}
          </Button>
        </div>
      </div>
    </div>
  );
}
