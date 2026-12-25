import { RefreshCw, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { dismissUpdate, updateNow, useUpdateNotice } from '@/lib/app-update';
import * as m from '@/paraglide/messages.js';

/** 文で出しておく長さ。そのあとは、見出しやゲームの札にかぶり続けないよう、右はしの丸に縮む。 */
const WORDS_MS = 15_000;

/** 「新しい版があります」。途中のことをさえぎらないよう、小さく出す（いつ出すかは lib/app-update.ts）。 */
export function UpdateNotice() {
  return useUpdateNotice() ? <Notice /> : null;
}

function Notice() {
  const [words, setWords] = useState(true);
  useEffect(() => {
    if (!words) return;
    const timer = window.setTimeout(() => setWords(false), WORDS_MS);
    return () => window.clearTimeout(timer);
  }, [words]);
  return (
    <div
      data-testid="update-notice"
      // 開いているダイアログには「外を押した」と伝えない（× を押しただけで、書きかけごと閉じてしまう）。
      onPointerDown={(event) => event.stopPropagation()}
      // PCで人物の欄が開いているあいだは、その左に寄せる（ナビの検索と同じ）。
      style={{ marginRight: 'var(--panel-offset, 0px)' }}
      className="glass pointer-events-auto flex max-w-full animate-rise-in items-center gap-2 self-end rounded-full p-1 text-sm text-ink"
    >
      {words ? (
        <>
          <span className="min-w-0 pl-3 leading-tight">{m.update_ready()}</span>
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
        </>
      ) : (
        <button
          type="button"
          onClick={() => setWords(true)}
          aria-label={m.update_ready()}
          title={m.update_ready()}
          className="grid size-9 place-items-center rounded-full text-accent hover:bg-sunken/70"
        >
          <RefreshCw className="size-4" aria-hidden />
        </button>
      )}
    </div>
  );
}
