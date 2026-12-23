import { type CSSProperties, type ReactNode, useRef, useState } from 'react';
import { LanguagePicker } from '@/components/LanguagePicker';
import { LightsCanvas } from '@/components/lights/LightsCanvas';
import { LookSwitch } from '@/components/lights/LookSwitch';
import { BrandMark } from '@/components/shell/BrandMark';
import { useLook } from '@/lib/look';
import * as m from '@/paraglide/messages.js';

interface AuthShellProps {
  title: string;
  lead?: string;
  children: ReactNode;
}

/** ログイン前の画面の枠。灯りの演出（試作）と、いままでの見た目を切り替えられる。 */
export function AuthShell(props: AuthShellProps) {
  const look = useLook();
  const [unavailable, setUnavailable] = useState(false);
  return look === 'lights' && !unavailable ? (
    <LightsShell {...props} onUnavailable={() => setUnavailable(true)} />
  ) : (
    <ClassicShell {...props} />
  );
}

/**
 * 灯りの扉。画面全体を夜にして、集まった灯りが家系図・名前・家並みの形に並ぶ。
 * PCでは左に、スマホでは上に形が出る。入力欄は不透明な面に置いて、光に重ねない。
 */
function LightsShell({
  title,
  lead,
  children,
  onUnavailable,
}: AuthShellProps & { onUnavailable: () => void }) {
  const stage = useRef<HTMLDivElement>(null);
  return (
    <main
      data-theme="dark"
      className="look-night relative min-h-dvh overflow-hidden bg-paper text-ink lg:grid lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]"
    >
      <LightsCanvas stage={stage} word={m.app_name()} onUnavailable={onUnavailable} />

      <section className="pointer-events-none relative flex flex-col px-5 pt-6 lg:justify-between lg:p-12">
        <p className="flex items-center gap-2 text-sm text-ink/85 lg:gap-2.5 lg:text-base">
          <BrandMark className="size-5 text-accent lg:size-6" />
          <span className="serif lg:text-lg">{m.app_name()}</span>
        </p>
        <div
          ref={stage}
          className="mx-auto my-3 h-[clamp(9.5rem,25dvh,15rem)] w-full max-w-[24rem] lg:my-0 lg:h-[min(58dvh,34rem)] lg:max-w-[44rem]"
          aria-hidden
        />
        <div className="hidden max-w-md lg:block">
          <p className="serif text-[2rem] leading-snug">{m.auth_tagline()}</p>
          <p className="mt-3 text-sm leading-relaxed text-muted">{m.auth_tagline_lead()}</p>
        </div>
      </section>

      <section className="relative flex items-center justify-center px-5 pb-10 lg:py-10">
        <div className="w-full max-w-sm animate-rise-in">
          <div className="mb-5 lg:mb-8">
            <h1 className="serif text-[1.75rem] leading-snug text-ink lg:text-[2rem]">{title}</h1>
            {lead && <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted">{lead}</p>}
          </div>
          <div className="rounded-[22px] border border-line bg-surface p-6 shadow-float">
            {children}
          </div>
          <div className="mt-6 flex flex-col items-center gap-3">
            <LanguagePicker />
            <LookSwitch />
          </div>
        </div>
      </section>
    </main>
  );
}

/**
 * ログイン前の画面の枠。PCでは左に、家系図の線がひとりでに描かれていく絵を置く。
 * 木の絵ではなく、アプリの中と同じ「夫婦を結ぶ線と、子へ下りる線」で描く（要件 9章）。
 */
function ClassicShell({ title, lead, children }: AuthShellProps) {
  return (
    <main className="grid min-h-dvh bg-paper lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <section className="relative hidden overflow-hidden bg-[#0f1216] p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div
          className="pointer-events-none absolute inset-0 opacity-80"
          style={{
            background:
              'radial-gradient(ellipse at 30% 20%, color-mix(in oklab, var(--color-accent) 35%, transparent), transparent 55%), radial-gradient(ellipse at 80% 90%, color-mix(in oklab, var(--color-accent) 18%, transparent), transparent 50%)',
          }}
          aria-hidden
        />
        <p className="relative flex items-center gap-2.5">
          <BrandMark className="size-6 text-[color-mix(in_oklab,var(--color-accent)_60%,white)]" />
          <span className="serif text-lg">{m.app_name()}</span>
        </p>
        <LineageArt />
        <div className="relative max-w-md">
          <p className="serif text-[2rem] leading-snug">{m.auth_tagline()}</p>
          <p className="mt-3 text-sm leading-relaxed text-white/60">{m.auth_tagline_lead()}</p>
        </div>
      </section>

      <section className="relative flex items-center justify-center px-5 py-10">
        <div
          className="dot-grid pointer-events-none absolute inset-0 opacity-60 lg:hidden"
          aria-hidden
        />
        <div className="relative w-full max-w-sm animate-rise-in">
          <div className="mb-8">
            <p className="flex items-center gap-2 text-sm text-muted lg:hidden">
              <BrandMark className="size-5 text-accent" />
              <span className="serif">{m.app_name()}</span>
            </p>
            <h1 className="serif mt-4 text-[2rem] leading-snug text-ink lg:mt-0">{title}</h1>
            {lead && <p className="mt-2 text-[0.95rem] leading-relaxed text-muted">{lead}</p>}
          </div>

          <div className="rounded-[22px] border border-hairline bg-surface p-6 shadow-float dark:border-line">
            {children}
          </div>

          <div className="mt-6 flex flex-col items-center gap-3">
            <LanguagePicker />
            <LookSwitch />
          </div>
        </div>
      </section>
    </main>
  );
}

/** 3世代の小さな家系図。線が伸び、丸がふわっと現れる。 */
function LineageArt() {
  const people: [number, number, number][] = [
    // x, y, 現れる順（遅れ）
    [120, 70, 0],
    [240, 70, 0.15],
    [420, 70, 0.3],
    [540, 70, 0.45],
    [180, 210, 1.2],
    [300, 210, 1.35],
    [480, 210, 1.4],
    [240, 350, 2.3],
    [360, 350, 2.4],
    [480, 350, 2.5],
  ];
  const lines: [string, number][] = [
    ['M 142 70 H 218', 0.3],
    ['M 442 70 H 518', 0.55],
    ['M 180 70 V 140 H 180 V 188', 0.8],
    ['M 480 70 V 188', 0.95],
    ['M 202 210 H 278', 1.6],
    ['M 240 210 V 280 H 240 V 328 M 240 280 H 480 V 328 M 360 280 V 328', 1.9],
    ['M 300 210 Q 390 150 458 210', 1.8],
  ];
  return (
    <svg
      viewBox="0 0 660 420"
      className="relative mx-auto w-full max-w-[34rem]"
      fill="none"
      aria-hidden
    >
      <g
        stroke="rgb(255 255 255 / 0.38)"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {lines.map(([d, delay]) => (
          <path
            key={d}
            d={d}
            pathLength={1}
            className="lineage-line"
            style={{ '--delay': `${delay}s` } as CSSProperties}
          />
        ))}
      </g>
      {people.map(([x, y, delay], index) => (
        <g
          key={`${x}-${y}`}
          className="lineage-node"
          style={{ '--delay': `${delay}s`, transformOrigin: `${x}px ${y}px` } as CSSProperties}
        >
          <circle
            cx={x}
            cy={y}
            r={22}
            fill={index === 7 ? 'var(--color-accent)' : 'rgb(255 255 255 / 0.1)'}
            stroke="rgb(255 255 255 / 0.55)"
            strokeWidth={1.4}
          />
          <rect x={x - 18} y={y + 32} width={36} height={4} rx={2} fill="rgb(255 255 255 / 0.25)" />
        </g>
      ))}
    </svg>
  );
}
