import type { ReactNode } from 'react';
import { LedText } from '@/components/lights/LedText';
import { Skeleton } from '@/components/ui/misc';
import { cn } from '@/lib/utils';

const widths = {
  narrow: 'max-w-3xl',
  default: 'max-w-5xl',
  wide: 'max-w-7xl',
} as const;

/**
 * 家系図以外のページの枠。上（PC）か下（スマホ）の移動の棒に重ならない余白を取り、
 * 大きな明朝の見出しで「どこにいるか」をはっきりさせる。
 */
export function PageShell({
  eyebrow,
  title,
  lead,
  actions,
  children,
  width = 'default',
  className,
}: {
  eyebrow?: string;
  title: string;
  lead?: string;
  actions?: ReactNode;
  children: ReactNode;
  width?: keyof typeof widths;
  className?: string;
}) {
  return (
    <div className="min-h-dvh bg-paper">
      <main
        className={cn(
          'mx-auto px-4 pb-[calc(6.5rem+env(safe-area-inset-bottom))] pt-6 sm:px-6 md:pb-16 md:pt-24',
          widths[width],
          className,
        )}
      >
        <header className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-4 md:mb-8">
          <div className="min-w-0 animate-rise-in">
            {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
            <h1 className="serif text-[1.875rem] leading-tight text-ink md:text-[2.5rem]">
              <LedText>{title}</LedText>
            </h1>
            {lead && (
              <p className="mt-2 max-w-2xl text-[0.95rem] leading-relaxed text-muted">{lead}</p>
            )}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </header>
        {children}
      </main>
    </div>
  );
}

/** ページを読み込んでいる間の骨組み。 */
export function PageFallback() {
  return (
    <div className="mx-auto max-w-5xl px-4 pt-6 md:pt-24">
      <Skeleton className="mb-3 h-3 w-24" />
      <Skeleton className="mb-8 h-10 w-64" />
      <div className="grid gap-3">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
    </div>
  );
}
