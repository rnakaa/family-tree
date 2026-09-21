import type { ReactNode } from 'react';
import { LanguagePicker } from '@/components/LanguagePicker';
import * as m from '@/paraglide/messages.js';

/** ログイン前の画面の枠。静かな紙の上に、文字だけが置かれている状態（要件 9章）。 */
export function AuthShell({
  title,
  lead,
  children,
}: {
  title: string;
  lead?: string;
  children: ReactNode;
}) {
  return (
    <main className="dot-grid grid min-h-dvh place-items-center bg-paper px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <p className="serif text-sm tracking-[0.2em] text-muted">{m.app_name()}</p>
          <h1 className="serif mt-3 text-3xl leading-snug text-ink">{title}</h1>
          {lead && <p className="mt-2 text-sm leading-relaxed text-muted">{lead}</p>}
        </div>

        <div className="rounded-[--radius-card] border border-line bg-surface p-6 shadow-[--shadow-float]">
          {children}
        </div>

        <div className="mt-6 flex justify-center">
          <LanguagePicker />
        </div>
      </div>
    </main>
  );
}
