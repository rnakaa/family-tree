import { Link } from '@tanstack/react-router';
import { Network, TreePalm } from 'lucide-react';
import type { CSSProperties } from 'react';
import { LedText } from '@/components/lights/LedText';
import { Button } from '@/components/ui/button';
import { rememberSide } from '@/lib/side';
import * as m from '@/paraglide/messages.js';

/** ないアドレスを開いたとき。家系図とひろばのどちらへも、1回で戻れる。 */
export function NotFoundPage() {
  return (
    <main
      className="grid min-h-dvh place-items-center bg-paper px-5 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-10 text-ink md:py-28"
      data-testid="not-found"
    >
      <div className="w-full max-w-md animate-rise-in text-center">
        <MissingBranch />
        <h1 className="serif mt-6 text-[1.75rem] leading-snug md:text-[2.25rem]">
          <LedText>{m.not_found_title()}</LedText>
        </h1>
        <p className="mx-auto mt-3 whitespace-pre-line text-balance [word-break:auto-phrase] text-[0.95rem] leading-relaxed text-muted">
          {m.not_found_lead()}
        </p>
        <div className="mt-7 flex flex-col gap-2.5 sm:flex-row sm:justify-center">
          <Button variant="primary" size="lg" asChild>
            {/* / は前に使っていた側を開くことがあるので、家系図の側だと覚えてから移る。 */}
            <Link to="/" search={{ person: undefined }} onClick={() => rememberSide('family')}>
              <Network aria-hidden />
              {m.not_found_family()}
            </Link>
          </Button>
          <Button variant="outline" size="lg" asChild>
            <Link to="/plaza">
              <TreePalm aria-hidden />
              {m.room_back()}
            </Link>
          </Button>
        </div>
      </div>
    </main>
  );
}

/** 家系図の線の1本が、だれもいない所へ続いている絵。 */
function MissingBranch() {
  const people = [
    { x: 80, y: 26, delay: 0 },
    { x: 160, y: 26, delay: 0.1 },
    { x: 60, y: 110, delay: 0.7 },
  ];
  const node = (x: number, y: number, delay: number) =>
    ({ '--delay': `${delay}s`, transformOrigin: `${x}px ${y}px` }) as CSSProperties;
  return (
    <svg viewBox="0 0 240 136" className="mx-auto w-52 text-accent" fill="none" aria-hidden>
      <g stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.8} strokeLinecap="round">
        <path
          d="M 96 26 H 144 M 120 26 V 66 H 60 V 94"
          pathLength={1}
          className="lineage-line"
          style={{ '--delay': '0.2s' } as CSSProperties}
        />
        <path
          d="M 120 66 H 180 V 94"
          strokeDasharray="1 7"
          className="animate-fade-in"
          style={{ animationDelay: '0.9s', animationFillMode: 'backwards' }}
        />
      </g>
      {people.map(({ x, y, delay }) => (
        <circle
          key={`${x}-${y}`}
          cx={x}
          cy={y}
          r={16}
          fill="currentColor"
          fillOpacity={0.16}
          stroke="currentColor"
          strokeWidth={1.6}
          className="lineage-node"
          style={node(x, y, delay)}
        />
      ))}
      <g className="lineage-node" style={node(180, 110, 1.1)}>
        <circle
          cx={180}
          cy={110}
          r={16}
          stroke="currentColor"
          strokeOpacity={0.7}
          strokeWidth={1.6}
          strokeDasharray="4 5"
        />
      </g>
    </svg>
  );
}
