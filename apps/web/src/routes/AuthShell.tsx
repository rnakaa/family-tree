import { Moon, Play, Sun } from 'lucide-react';
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { LanguagePicker } from '@/components/LanguagePicker';
import { LedText } from '@/components/lights/LedText';
import { CREDIT, LightsCanvas } from '@/components/lights/LightsCanvas';
import { BrandMark } from '@/components/shell/BrandMark';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/misc';
import {
  getDisplaySettings,
  holdNight,
  playNight,
  setDisplaySettings,
} from '@/lib/display-settings';
import { useLook } from '@/lib/look';
import { useReducedMotion } from '@/lib/media';
import { firstVisit, offersPlay, rememberOffer, rememberVisit } from '@/lib/opening';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';
import { AuthLights } from './auth-form';

interface AuthShellProps {
  title: string;
  lead?: string;
  children: ReactNode;
  /** 初めての端末に、最初の演出を見せるか。用があってリンクを開いた画面では出さない。 */
  opening?: boolean;
}

/**
 * ログイン前の画面の枠。はじめは灯りの夜で見せ、ライトモードを選んだ端末では、いままでの見た目にする。
 * 最初の演出は、初めて来た端末で1回だけ流す。あとからは「演出をもう一度見る」で見られる。
 */
export function AuthShell({ opening = true, ...props }: AuthShellProps) {
  const look = useLook();
  const [unavailable, setUnavailable] = useState(false);
  const reduced = useReducedMotion();
  const [run, setRun] = useState(0);
  const [intro, setIntro] = useState(() => opening && firstVisit());
  /** 初めての「動きを減らす」設定の端末に、「演出を見る」を目立つ所に出すか。 */
  const [offer] = useState(() => opening && offersPlay());
  /** 「明るい」の端末で演出を見終えて、紙の画面へ戻るところ。 */
  const [dawn, setDawn] = useState(false);
  useLayoutEffect(() => {
    holdNight(true);
    return () => playNight(false);
  }, []);
  const replay = () => {
    setDisplaySettings({ motion: 'full' });
    playNight(true);
    window.scrollTo(0, 0);
    setIntro(true);
    setRun((value) => value + 1);
  };
  const finish = () => {
    // 動きを減らす設定では、まだ演出を見ていない。動く設定になったときに、あらためて流す。
    if (reduced) rememberOffer();
    else rememberVisit();
    setIntro(false);
    setDawn(getDisplaySettings().theme === 'light');
    playNight(false);
  };
  return look === 'lights' && !unavailable ? (
    <LightsShell
      key={run}
      {...props}
      intro={intro}
      offer={offer && reduced}
      onReveal={finish}
      onUnavailable={() => {
        finish();
        setUnavailable(true);
      }}
      onReplay={replay}
    />
  ) : (
    <div className="bg-[#080607]">
      <div className={cn(dawn && 'animate-[fade-in_1100ms_ease-out_both]')}>
        <ClassicShell {...props} onReplay={unavailable ? undefined : replay} />
      </div>
    </div>
  );
}

/** 作者の名前。どの言語でも、英語のまま小さく出す。 */
function Credit({ className }: { className?: string }) {
  return (
    <p
      className={cn('whitespace-nowrap text-[0.6875rem] tracking-[0.12em] text-subtle', className)}
      lang="en"
      translate="no"
    >
      {CREDIT}
    </p>
  );
}

/** 扉での明るさの切り替え。設定の「テーマ」と同じもの。 */
function ThemeSwitch() {
  const look = useLook();
  return (
    <SegmentedControl
      label={m.settings_theme()}
      value={look === 'lights' ? 'dark' : 'light'}
      onChange={(theme) => setDisplaySettings({ theme })}
      size="sm"
      options={[
        { value: 'dark' as const, label: m.settings_theme_dark(), icon: <Moon /> },
        { value: 'light' as const, label: m.settings_theme_light(), icon: <Sun /> },
      ]}
    />
  );
}

/*
 * 枠の並び。スマホは上から順に1列。PC は左に絵、右に入力欄と切り替え。高さの足りない PC（low）では、
 * 切り替えを下の1列に移して、全部を1枚に収める。それでも足りないとき（とても低い画面・大きな文字・
 * エラーの文）は、切らずに縦へ動く。low と tight は styles.css で決めている。
 */
const page =
  'relative min-h-dvh bg-paper text-ink lg:grid lg:grid-rows-[1fr_auto_auto_1fr] low:grid-rows-[1fr_auto]';
const aside = 'lg:col-start-1 lg:row-span-4 lg:row-start-1 low:row-span-1';
const entry =
  'relative flex items-center justify-center lg:col-start-2 lg:row-start-2 lg:pt-10 low:row-start-1 low:py-[clamp(0.5rem,2dvh,2.5rem)]';
const heading =
  'leading-snug tight:text-[1.75rem] tight:leading-tight low:text-[clamp(1.75rem,4.6dvh,2.5rem)]';
const card =
  'rounded-[22px] border bg-surface p-6 shadow-float tight:p-[clamp(0.95rem,2.6dvh,1.5rem)]';

/** 言語・明るさ・演出の切り替えと、作者の名前。 */
function Switches({
  note,
  play,
  onReplay,
  className,
}: {
  note?: string | false;
  /** まだ動いていない端末。「もう一度見る」ではなく「演出を見る」にする。 */
  play: boolean;
  onReplay?: () => void;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'relative mt-6 flex flex-col items-center gap-3 px-5 pb-10 lg:col-start-2 lg:row-start-3 low:col-span-2 low:col-start-1 low:row-start-2 low:mt-0 low:flex-row low:gap-x-3 low:px-10 low:pb-2.5',
        className,
      )}
    >
      <LanguagePicker />
      <ThemeSwitch />
      {note && (
        <p className="max-w-sm text-center text-xs leading-relaxed text-muted low:order-first low:mr-auto low:text-left low:leading-snug">
          {note}
        </p>
      )}
      {onReplay && (
        <Button size="sm" variant={play ? 'outline' : 'ghost'} onClick={onReplay}>
          <Play aria-hidden />
          {play ? m.motion_play() : m.motion_replay()}
        </Button>
      )}
      <Credit className={cn('low:order-first', !note && 'low:mr-auto')} />
    </div>
  );
}

/**
 * 灯りの扉。初めての端末では、真ん中でツリー・題字・作者の名前が順に灯り、足元の箱が開いて、あふれた光から地球が生まれる。
 * PCでは左に、スマホでは上に形が出る。入力欄は不透明な面に置いて、光に重ねない。
 * 演出のあいだも入力欄はそこにあり、押す・打つなどすればすぐに出る。
 */
function LightsShell({
  title,
  lead,
  children,
  intro,
  offer,
  onReveal,
  onUnavailable,
  onReplay,
}: AuthShellProps & {
  intro: boolean;
  offer: boolean;
  onReveal: () => void;
  onUnavailable: () => void;
  onReplay: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(!intro);
  /** 扉の絵がゆらいでいるか。描くのが追いつかない端末では、動かない1枚になる。 */
  const [breathing, setBreathing] = useState(true);
  // 位置は動かさない（題字のあいだに押したボタンが、指の下からずれないように）。
  // 完全に透明にすると、ブラウザは中身を描かずに後回しにし、出す瞬間に画面が詰まる。
  // 見えないくらいの濃さで、始まりのうちに描かせておく。
  const veil = cn(
    'transition-opacity duration-1000 ease-out will-change-[opacity]',
    !open && 'opacity-[0.004]',
  );
  return (
    <main className={cn('overflow-clip lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]', page)}>
      <LightsCanvas
        stage={stage}
        word={m.app_name()}
        intro={intro}
        onReveal={() => {
          setOpen(true);
          onReveal();
        }}
        onUnavailable={onUnavailable}
        onStill={(still) => setBreathing(!still)}
      />

      <section
        className={cn(
          'pointer-events-none relative flex flex-col px-5 pt-6 tight:pt-3.5 lg:justify-between lg:p-12 low:px-10 low:py-[clamp(1rem,3.6dvh,3rem)]',
          aside,
        )}
      >
        <p className={cn('flex items-center gap-2 lg:gap-3', veil)}>
          <BrandMark className="size-5 text-accent lg:size-7" />
          <LedText className="text-xl lg:text-[1.75rem]" delay={open ? 0.2 : null}>
            {m.app_name()}
          </LedText>
        </p>
        <div className="relative mx-auto my-3 h-[clamp(6rem,calc(100dvh-34rem),min(25dvh,15rem))] w-full max-w-[24rem] tight:my-2 lg:my-0 lg:h-[min(56dvh,34rem)] lg:max-w-[44rem] low:h-auto low:min-h-36 low:flex-1">
          <div ref={stage} className="absolute inset-0" aria-hidden />
          {offer && (
            <div className="absolute inset-0 grid place-items-center">
              <Button
                variant="primary"
                size="lg"
                onClick={onReplay}
                className="pointer-events-auto rounded-full px-7 shadow-float lg:min-h-14 lg:text-lg"
              >
                <Play aria-hidden />
                {m.motion_play()}
              </Button>
            </div>
          )}
        </div>
        <div className={cn('hidden max-w-xl lg:block', veil)}>
          <p className="text-[2.25rem] leading-snug low:text-[clamp(1.5rem,4.4dvh,2.25rem)]">
            <LedText delay={open ? 0.5 : null}>{m.auth_tagline()}</LedText>
          </p>
          <p className="mt-3 text-sm leading-relaxed text-muted low:mt-[clamp(0.25rem,1.2dvh,0.75rem)]">
            <LedText small delay={open ? 0.8 : null}>
              {m.auth_tagline_lead()}
            </LedText>
          </p>
        </div>
      </section>

      <section className={cn('px-5', entry)}>
        <div className={cn('w-full max-w-sm', veil)}>
          <div className="mb-5 tight:mb-[clamp(0.6rem,2.2dvh,2rem)] lg:mb-8">
            <h1 className={cn('text-[2rem] text-ink lg:text-[2.5rem]', heading)}>
              <LedText delay={open ? 0.15 : null}>{title}</LedText>
            </h1>
            {lead && (
              <p className="mt-1.5 text-[0.95rem] leading-relaxed text-muted tight:mt-0.5 tight:leading-normal">
                <LedText small delay={open ? 0.4 : null}>
                  {lead}
                </LedText>
              </p>
            )}
          </div>
          <div className={cn('auth-card border-line', card)}>
            <AuthLights value={{ open }}>{children}</AuthLights>
          </div>
        </div>
      </section>

      <Switches
        className={veil}
        note={reduced && (breathing ? m.motion_gentle_note() : m.motion_off_note())}
        play={reduced}
        onReplay={offer ? undefined : onReplay}
      />

      {!open && (
        <p
          className="pointer-events-none fixed inset-x-0 bottom-8 animate-fade-in text-center text-sm text-muted"
          aria-hidden
        >
          {m.intro_skip()}
        </p>
      )}
    </main>
  );
}

/**
 * ログイン前の画面の枠。PCでは左に、家系図の線がひとりでに描かれていく絵を置く。
 * 木の絵ではなく、アプリの中と同じ「夫婦を結ぶ線と、子へ下りる線」で描く（要件 9章）。
 */
function ClassicShell({
  title,
  lead,
  children,
  onReplay,
}: AuthShellProps & { onReplay?: () => void }) {
  return (
    <main
      className={cn(
        'flex flex-col justify-center lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]',
        page,
      )}
    >
      <div
        className="dot-grid pointer-events-none absolute inset-0 opacity-60 lg:hidden"
        aria-hidden
      />
      <section
        className={cn(
          'relative hidden overflow-hidden bg-[#0f1216] p-12 text-white lg:flex lg:flex-col lg:justify-between low:px-10 low:py-[clamp(1rem,3.6dvh,3rem)]',
          aside,
        )}
      >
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
          <p className="serif text-[2rem] leading-snug low:text-[clamp(1.4rem,4dvh,2rem)]">
            {m.auth_tagline()}
          </p>
          <p className="mt-3 text-sm leading-relaxed text-white/60">{m.auth_tagline_lead()}</p>
        </div>
      </section>

      <section className={cn('px-5 pt-10 tight:pt-5', entry)}>
        <div className="relative w-full max-w-sm animate-rise-in">
          <div className="mb-8 tight:mb-[clamp(0.6rem,2.2dvh,2rem)]">
            <p className="flex items-center gap-2 text-sm text-muted lg:hidden">
              <BrandMark className="size-5 text-accent" />
              <span className="serif">{m.app_name()}</span>
            </p>
            <h1 className={cn('serif mt-4 text-[2rem] text-ink tight:mt-1.5 lg:mt-0', heading)}>
              {title}
            </h1>
            {lead && (
              <p className="mt-2 text-[0.95rem] leading-relaxed text-muted tight:mt-0.5 tight:leading-normal">
                {lead}
              </p>
            )}
          </div>

          <div className={cn('auth-card border-hairline dark:border-line', card)}>{children}</div>
        </div>
      </section>
      <Switches className="animate-rise-in low:pt-2.5" play={false} onReplay={onReplay} />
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
      className="relative mx-auto w-full max-w-[34rem] low:h-0 low:min-h-36 low:flex-1"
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
