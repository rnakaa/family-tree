import { RefreshCw, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { dismissUpdate, updateNow, useUpdateNotice } from '@/lib/app-update';
import * as m from '@/paraglide/messages.js';

/** 「新しい版があります」。途中のことをさえぎらないよう、小さく出す（いつ出すかは lib/app-update.ts）。 */
export function UpdateNotice() {
  if (!useUpdateNotice()) return null;
  return (
    <div
      data-testid="update-notice"
      // 開いているダイアログには「外を押した」と伝えない（× を押しただけで、書きかけごと閉じてしまう）。
      onPointerDown={(event) => event.stopPropagation()}
      className="glass pointer-events-auto flex max-w-full animate-rise-in items-center gap-2 rounded-full py-1 pl-4 pr-1 text-sm text-ink"
    >
      <span className="min-w-0 leading-tight">{m.update_ready()}</span>
      <Button size="sm" variant="primary" className="rounded-full" onClick={updateNow}>
        <RefreshCw className="size-3.5" aria-hidden />
        {m.update_now()}
      </Button>
      <button
        type="button"
        onClick={dismissUpdate}
        aria-label={m.close()}
        className="grid size-9 shrink-0 place-items-center rounded-full text-muted hover:bg-sunken/70 hover:text-ink"
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
