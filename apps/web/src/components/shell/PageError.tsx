import { RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { isMissingPart, recover } from '@/lib/app-update';
import * as m from '@/paraglide/messages.js';
import { PageFallback } from './PageShell';

/**
 * 画面が出せなかったとき。新しい版が出て、古い部品がもう無いのなら、一度だけ読み込み直す。
 * それでも出せなければ、真っ白にせず、押して読み込み直せるようにする。
 */
export function PageError({ error }: { error: unknown }) {
  const [recovering, setRecovering] = useState(() => isMissingPart(error));
  useEffect(() => {
    if (!recovering) return;
    void recover().then((reloading) => setRecovering(reloading));
  }, [recovering]);
  if (recovering) return <PageFallback />;
  return (
    <main
      role="alert"
      data-testid="page-error"
      className="grid min-h-dvh place-items-center bg-paper px-5 py-28 text-ink"
    >
      <div className="max-w-md text-center">
        <h1 className="serif text-[1.75rem] leading-snug">{m.page_error_title()}</h1>
        <p className="mx-auto mt-3 text-balance text-[0.95rem] leading-relaxed text-muted [word-break:auto-phrase]">
          {m.page_error_lead()}
        </p>
        <Button
          variant="primary"
          size="lg"
          className="mt-7"
          onClick={() => window.location.reload()}
        >
          <RefreshCw aria-hidden />
          {m.tree_reload()}
        </Button>
      </div>
    </main>
  );
}
