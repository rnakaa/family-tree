import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { LedText } from '@/components/lights/LedText';
import { Button } from '@/components/ui/button';
import * as m from '@/paraglide/messages.js';

/** 画面の真ん中に出す、最初の流れの質問。ほかのカードが出ているあいだは待つ。 */
function Card({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const [clear, setClear] = useState(false);
  useEffect(() => {
    if (clear) {
      card.current?.querySelector('button')?.focus({ preventScroll: true });
      return;
    }
    const look = () => setClear(!document.querySelector('[data-tour-block]'));
    const timer = window.setInterval(look, 300);
    return () => window.clearInterval(timer);
  }, [clear]);
  if (!clear) return null;
  return createPortal(
    <div
      className="fixed inset-0 z-[90] grid place-items-center bg-[rgb(12_14_18/0.5)] p-3 dark:bg-[rgb(4_3_3/0.55)]"
      data-tour-overlay
      aria-live="polite"
    >
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-labelledby="first-title"
        aria-describedby="first-body"
        className="glass tour-card w-full max-w-md animate-rise-in rounded-[24px] p-6"
      >
        <h2 id="first-title" className="serif text-2xl leading-snug text-ink">
          <LedText>{title}</LedText>
        </h2>
        <p id="first-body" className="mt-3 text-sm leading-relaxed text-muted">
          <LedText small>{body}</LedText>
        </p>
        {children}
      </div>
    </div>,
    document.body,
  );
}

export function PlazaInvitation({ onAnswer }: { onAnswer: (go: boolean) => void }) {
  return (
    <Card title={m.first_plaza_title()} body={m.first_plaza_body()}>
      <div className="mt-5 flex flex-row-reverse flex-wrap gap-2">
        <Button variant="primary" onClick={() => onAnswer(true)}>
          {m.first_plaza_go()}
        </Button>
        <Button variant="quiet" onClick={() => onAnswer(false)}>
          {m.first_plaza_no()}
        </Button>
      </div>
    </Card>
  );
}

/** 小さな家系図。左は灯りの粒、右は紙の上の線で描いた、それぞれの見本。 */
function Sample({ dark }: { dark: boolean }) {
  return (
    <svg
      viewBox="0 0 120 64"
      className="w-full rounded-[12px]"
      style={{ background: dark ? '#080607' : '#f6f6f3' }}
      fill="none"
      strokeLinecap="round"
      aria-hidden
    >
      <g
        stroke={dark ? '#ffcf86' : '#9aa1a9'}
        strokeWidth={dark ? 2 : 1.4}
        strokeDasharray={dark ? '0 3' : undefined}
        style={dark ? { filter: 'drop-shadow(0 0 2px #ff8a1c)' } : undefined}
      >
        <path d="M42 15H78M60 15V33M33 47V33H87V47M60 33V47" />
      </g>
      {[
        [38, 15],
        [82, 15],
        [33, 50],
        [60, 50],
        [87, 50],
      ].map(([x, y]) => (
        <circle
          key={`${x}`}
          cx={x}
          cy={y}
          r={5.5}
          fill={dark ? '#ffb454' : '#ffffff'}
          stroke={dark ? '#ffe7a6' : '#0e7a5a'}
          strokeWidth={1.2}
          style={dark ? { filter: 'drop-shadow(0 0 4px #ff8a1c)' } : undefined}
        />
      ))}
    </svg>
  );
}

/** 最初の流れのいちばん最後。このまま灯りで使うか、ライトモードにするか。 */
export function ThemeQuestion({ onAnswer }: { onAnswer: (theme: 'dark' | 'light') => void }) {
  return (
    <Card title={m.first_theme_title()} body={m.first_theme_body()}>
      <div className="mt-5 grid grid-cols-2 gap-3">
        {[
          { theme: 'dark' as const, label: m.first_theme_stay(), hint: m.first_theme_stay_hint() },
          {
            theme: 'light' as const,
            label: m.first_theme_switch(),
            hint: m.first_theme_switch_hint(),
          },
        ].map(({ theme, label, hint }) => (
          <button
            key={theme}
            type="button"
            onClick={() => onAnswer(theme)}
            className="flex flex-col gap-2 rounded-[18px] border border-line bg-surface p-2.5 text-left transition-[border-color,transform] hover:border-accent active:scale-[0.98]"
          >
            <Sample dark={theme === 'dark'} />
            <span className="px-1 pb-0.5">
              <span className="block text-[0.95rem] font-medium text-ink">{label}</span>
              <span className="block text-xs text-muted">{hint}</span>
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}
