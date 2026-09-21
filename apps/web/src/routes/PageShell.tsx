import { Link } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

/** 家系図以外のページの枠。戻る先はいつも家系図。 */
export function PageShell({
  title,
  lead,
  actions,
  children,
  wide,
}: {
  title: string;
  lead?: string;
  actions?: ReactNode;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="min-h-dvh bg-paper">
      <header className="sticky top-0 z-20 border-b border-line bg-paper/90 backdrop-blur">
        <div
          className={cn(
            'mx-auto flex items-center gap-3 px-4 py-3',
            wide ? 'max-w-6xl' : 'max-w-3xl',
          )}
        >
          <Button variant="ghost" size="icon" asChild aria-label={m.nav_tree()}>
            <Link to="/" search={{ person: undefined }}>
              <ArrowLeft className="size-5" aria-hidden />
            </Link>
          </Button>
          <h1 className="serif flex-1 truncate text-xl text-ink">{title}</h1>
          {actions}
        </div>
      </header>
      <main className={cn('mx-auto px-4 pb-24 pt-5', wide ? 'max-w-6xl' : 'max-w-3xl')}>
        {lead && <p className="mb-6 text-sm leading-relaxed text-muted">{lead}</p>}
        {children}
      </main>
    </div>
  );
}
