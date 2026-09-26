import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/** 設定の画面の、まとまり（見出しと、その中の行）。 */
export function Section({
  id,
  title,
  icon,
  lead,
  children,
}: {
  id: string;
  title: string;
  icon: ReactNode;
  lead?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      className="scroll-mt-24 animate-rise-in rounded-card border border-hairline bg-surface shadow-soft dark:border-line"
    >
      <header className="flex items-start gap-3 border-b border-line px-5 py-4">
        <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-sunken text-muted [&_svg]:size-[18px]">
          {icon}
        </span>
        <div>
          <h2 className="serif text-lg leading-snug text-ink">{title}</h2>
          {lead && <p className="mt-0.5 text-xs leading-relaxed text-muted">{lead}</p>}
        </div>
      </header>
      <div className="flex flex-col divide-y divide-line">{children}</div>
    </section>
  );
}

export function Row({
  label,
  description,
  children,
  stack,
}: {
  label: string;
  description?: string;
  children: ReactNode;
  stack?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex gap-3 px-5 py-4',
        stack ? 'flex-col' : 'flex-wrap items-center justify-between',
      )}
    >
      <div className="min-w-0">
        <p className="text-[0.95rem] text-ink">{label}</p>
        {description && <p className="text-xs leading-relaxed text-muted">{description}</p>}
      </div>
      {children}
    </div>
  );
}
