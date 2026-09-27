import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';
import { FishDex } from '@/components/plaza/games/fishing/FishDex';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import { PageShell } from '@/components/shell/PageShell';
import { Button } from '@/components/ui/button';
import * as m from '@/paraglide/messages.js';

/** 魚の図鑑（rnakaa/family-tree#34）。釣り場の中からは、同じものをシートで開ける。 */
export function DexPage() {
  const { setLocation } = usePlaza();
  // ひろばには立っていない（実績の一覧と同じ）。
  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに一度だけ
  useEffect(() => setLocation({ kind: 'away' }), []);
  return (
    <PageShell
      title={m.dex_title()}
      eyebrow={m.plaza_title()}
      width="narrow"
      actions={
        <Button variant="outline" size="sm" asChild>
          <Link to="/plaza">
            <ArrowLeft className="size-4" aria-hidden />
            {m.avatar_back()}
          </Link>
        </Button>
      }
    >
      <FishDex />
    </PageShell>
  );
}
