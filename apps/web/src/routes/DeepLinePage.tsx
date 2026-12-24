import { useNavigate } from '@tanstack/react-router';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { usePlaza } from '@/components/plaza/PlazaProvider';
import { useDeepLineReady, useDeepLineSrc } from '@/lib/deep-line';
import * as m from '@/paraglide/messages.js';

/**
 * 灯台の先の、1人の釣りゲーム「ディープライン」（rnakaa/family-tree#61）。
 * Godot の Web 書き出し（games/deep-line/export-web.sh で public/games/deep-line に置く）を
 * 全画面ではめこむだけ。記録はゲームが端末に保存する（ひろばとはまだつないでいない）。
 */
export function DeepLinePage() {
  const { setLocation, cover, reveal } = usePlaza();
  const navigate = useNavigate();
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const src = useDeepLineSrc();
  const missing = useDeepLineReady() === false;

  // biome-ignore lint/correctness/useExhaustiveDependencies: 開いたときに一度だけ
  useEffect(() => {
    setLocation({ kind: 'away' });
    reveal();
  }, []);

  const leave = async () => {
    await cover();
    await navigate({ to: '/plaza' });
  };

  return (
    <div className="fixed inset-0 bg-[#060a1c]" data-testid="deep-line-page">
      {missing && (
        <p className="absolute inset-0 grid place-items-center px-8 text-center leading-relaxed text-white/80">
          {m.deep_line_missing()}
        </p>
      )}
      {src && !missing && (
        <iframe
          ref={frame}
          title={m.game_deep_line()}
          data-testid="deep-line-frame"
          src={src}
          onLoad={() => {
            setLoaded(true);
            // キーの操作がすぐゲームに届くように。
            frame.current?.focus();
          }}
          className="size-full border-0"
          allow="autoplay; gamepad; fullscreen"
        />
      )}
      {!loaded && !missing && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-white/70">
          {m.subdive_loading()}
        </p>
      )}
      <button
        type="button"
        onClick={() => void leave()}
        data-testid="deep-line-leave"
        className="glass absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex items-center gap-1.5 rounded-full py-2 pl-3 pr-4 text-sm text-ink md:top-[5.25rem]"
      >
        <ArrowLeft className="size-4" aria-hidden />
        {m.garden_back()}
      </button>
    </div>
  );
}
