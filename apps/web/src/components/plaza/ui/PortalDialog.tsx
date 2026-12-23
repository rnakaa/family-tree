import type { PortalSpec } from '@family-tree/plaza';
import { DoorOpen, Flower2, Hourglass } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { portalLead, portalName } from '@/lib/games';
import * as m from '@/paraglide/messages.js';

/** 入口の前に立ったときの「入りますか？」。 */
export function PortalDialog({
  spec,
  onYes,
  onNo,
}: {
  spec: PortalSpec;
  onYes: () => void;
  onNo: () => void;
}) {
  const yes = useRef<HTMLButtonElement>(null);
  const name = portalName(spec.id);
  // 遊べるゲームの入口と、入ると移る場所（みんなの花壇 #45・ディープライン #61）は「入りますか？」。準備中は見るだけ。
  const ready = !!spec.game || !!spec.place;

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
        aria-label={ready ? m.portal_enter_question({ name }) : m.portal_soon_title({ name })}
        data-testid="portal-dialog"
        className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center"
      >
        <span className="mx-auto mb-2 grid size-11 place-items-center rounded-full bg-accent-soft text-accent [&_svg]:size-5">
          {spec.place === 'garden' ? (
            <Flower2 aria-hidden />
          ) : ready ? (
            <DoorOpen aria-hidden />
          ) : (
            <Hourglass aria-hidden />
          )}
        </span>
        <p className="serif text-xl text-ink">
          {ready ? m.portal_enter_question({ name }) : m.portal_soon_title({ name })}
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-muted">{portalLead(spec.id)}</p>
        <div className="mt-4 flex justify-center gap-2">
          {ready ? (
            <>
              <Button variant="quiet" onClick={onNo}>
                {m.portal_no()}
              </Button>
              <Button ref={yes} variant="primary" onClick={onYes} data-testid="portal-yes">
                {m.portal_yes()}
              </Button>
            </>
          ) : (
            <Button ref={yes} variant="outline" onClick={onNo}>
              {m.close()}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
