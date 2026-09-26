import { BUBBLE_MAX, graphemes, sanitizeBubble } from '@family-tree/plaza';
import { Eraser, MessageCircle, SendHorizontal, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

/**
 * スマホで文字を打つと、画面の下からキーボードが出る。
 * 入力欄がキーボードに隠れないよう、その高さだけ上へずらす。
 */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const update = () =>
      setInset(Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop));
    viewport.addEventListener('resize', update);
    viewport.addEventListener('scroll', update);
    update();
    return () => {
      viewport.removeEventListener('resize', update);
      viewport.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}

/**
 * 吹き出しを変える（rnakaa/family-tree#4）。
 * 入力欄は右下に出す。変換候補は入力欄のそばに出るので、広場のまんなかの人たちを隠さない。
 */
export function BubbleEditor({
  current,
  onSend,
}: {
  current: string | null;
  onSend: (text: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(current ?? '');
  const input = useRef<HTMLInputElement>(null);
  const inset = useKeyboardInset();
  const length = graphemes(text).length;
  const presets = m.plaza_bubble_presets().split('|');

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  const send = (value: string) => {
    onSend(sanitizeBubble(value) ?? '');
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setText(current ?? '');
          setOpen((value) => !value);
        }}
        aria-expanded={open}
        aria-label={m.plaza_bubble_edit()}
        data-tour="plaza-bubble"
        className={cn(
          'grid size-12 place-items-center rounded-full shadow-float transition-transform active:scale-95 [&_svg]:size-5',
          open ? 'bg-ink text-paper' : 'glass text-ink',
        )}
      >
        <MessageCircle aria-hidden />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label={m.plaza_bubble_edit()}
          className="glass pointer-events-auto fixed right-3 z-40 w-[min(22rem,calc(100vw-1.5rem))] animate-rise-in rounded-[22px] p-3 md:right-6"
          style={{
            bottom: inset > 0 ? `${inset + 10}px` : 'calc(10rem + env(safe-area-inset-bottom))',
          }}
          data-testid="bubble-editor"
        >
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <p className="text-xs font-medium text-muted">{m.plaza_bubble_edit()}</p>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={m.close()}
              className="grid size-7 place-items-center rounded-full text-muted hover:bg-sunken/70 hover:text-ink"
            >
              <X className="size-4" aria-hidden />
            </button>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              send(text);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative min-w-0 flex-1">
              <input
                ref={input}
                value={text}
                onChange={(event) => setText(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') setOpen(false);
                  // 変換を確定する Enter では送らない（ブラウザによっては送信してしまう）。
                  if (
                    event.key === 'Enter' &&
                    (event.nativeEvent.isComposing || event.keyCode === 229)
                  ) {
                    event.preventDefault();
                  }
                }}
                placeholder={m.plaza_bubble_placeholder()}
                aria-label={m.plaza_bubble_placeholder()}
                enterKeyHint="send"
                className="h-11 w-full rounded-[14px] border border-line bg-surface pl-3 pr-12 text-[1rem] text-ink outline-none transition-[border-color,box-shadow] focus:border-accent focus:ring-4 focus:ring-accent/15"
              />
              <span
                className={cn(
                  'year pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[0.6875rem]',
                  length > BUBBLE_MAX ? 'text-[var(--color-danger,#d9534f)]' : 'text-subtle',
                )}
              >
                {length}/{BUBBLE_MAX}
              </span>
            </div>
            <button
              type="submit"
              aria-label={m.plaza_bubble_send()}
              className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-ink text-paper transition-transform active:scale-95"
            >
              <SendHorizontal className="size-4" aria-hidden />
            </button>
          </form>
          <div className="no-scrollbar mt-2 flex gap-1.5 overflow-x-auto">
            {current && (
              <button
                type="button"
                onClick={() => send('')}
                className="flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-line px-2.5 py-1 text-xs text-muted hover:text-ink"
              >
                <Eraser className="size-3.5" aria-hidden />
                {m.plaza_bubble_clear()}
              </button>
            )}
            {presets.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => send(preset)}
                className="shrink-0 whitespace-nowrap rounded-full bg-sunken px-2.5 py-1 text-xs text-ink transition-colors hover:bg-accent-soft"
              >
                {preset}
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
