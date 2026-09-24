import { avatarColor, type Emote } from '@family-tree/plaza';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { RefreshCw, Shirt, Users } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { createCameraView } from '@/components/plaza/controls/CameraRig';
import { Joystick } from '@/components/plaza/controls/Joystick';
import { LabelLayer, LabelRegistry } from '@/components/plaza/Labels';
import { PlazaScene } from '@/components/plaza/PlazaScene';
import { plazaPalette } from '@/components/plaza/palette';
import { detectQuality } from '@/components/plaza/quality';
import { BubbleEditor } from '@/components/plaza/ui/BubbleEditor';
import { EmoteBar } from '@/components/plaza/ui/EmoteBar';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/misc';
import { api } from '@/lib/api';
import { type ConnectionStatus, PlazaConnection } from '@/lib/plaza/connection';
import { PlazaState } from '@/lib/plaza/state';
import { cn } from '@/lib/utils';
import * as m from '@/paraglide/messages.js';

function supportsWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return !!(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

/** いまのテーマが暗いか（切り替えにもついていく）。 */
function useDarkTheme(): boolean {
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme === 'dark');
  useEffect(() => {
    const observer = new MutationObserver(() =>
      setDark(document.documentElement.dataset.theme === 'dark'),
    );
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, []);
  return dark;
}

const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
const PROMPT_KEY = 'family-tree.plaza-avatar-prompt';

function promptDismissed(): boolean {
  try {
    return localStorage.getItem(PROMPT_KEY) === 'later';
  } catch {
    return false;
  }
}

/**
 * ひろば。ログインしている家族が、アバターで集まる3Dの広場（rnakaa/family-tree#1）。
 */
export function PlazaPage() {
  const [state] = useState(() => new PlazaState());
  const [connection] = useState(() => new PlazaConnection((message) => state.handle(message)));
  const [status, setStatus] = useState<ConnectionStatus>(connection.status);
  const view = useRef(createCameraView()).current;
  const dark = useDarkTheme();
  const palette = useMemo(() => plazaPalette(dark), [dark]);
  const [webgl] = useState(supportsWebGL);
  const [hintVisible, setHintVisible] = useState(true);
  const [listOpen, setListOpen] = useState(false);
  const [quality] = useState(detectQuality);
  const [labels] = useState(() => new LabelRegistry());

  useSyncExternalStore(state.subscribe, state.getVersion);
  const players = state.list();
  const avatar = useQuery({ queryKey: ['plaza-avatar'], queryFn: api.plazaAvatar });
  const [promptHidden, setPromptHidden] = useState(promptDismissed);
  const showPrompt = avatar.data?.saved === false && !promptHidden;

  const emote = useCallback(
    (e: Emote) => {
      if (!state.selfId) return;
      state.playEmote(state.selfId, e);
      connection.send({ t: 'emote', e });
      setHintVisible(false);
    },
    [state, connection],
  );

  useEffect(() => {
    const off = connection.onStatus(setStatus);
    // 開発時の StrictMode は effect を2回走らせるので、すぐには繋がず一拍おく。
    const timer = setTimeout(() => connection.connect(), 0);
    return () => {
      clearTimeout(timer);
      off();
      connection.close();
    };
  }, [connection]);

  useEffect(() => {
    const timer = setTimeout(() => setHintVisible(false), 9000);
    return () => clearTimeout(timer);
  }, []);

  if (!webgl) {
    return (
      <div className="grid h-dvh place-items-center bg-paper px-6 text-center text-muted">
        {m.plaza_no_webgl()}
      </div>
    );
  }

  return (
    <div className="plaza-page fixed inset-0 overflow-hidden" data-plaza-status={status}>
      <PlazaScene
        state={state}
        connection={connection}
        view={view}
        palette={palette}
        quality={quality}
        labels={labels}
        onTap={() => setHintVisible(false)}
      />
      <LabelLayer state={state} registry={labels} />

      {/* 左上：ひろばの名前と、いまいる人 */}
      <div className="pointer-events-none absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 flex max-w-[calc(100vw-1.5rem)] flex-col gap-2 md:top-[5.25rem] md:w-[19rem]">
        <section className="glass pointer-events-auto animate-rise-in rounded-[22px] p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="eyebrow whitespace-nowrap">{m.plaza_eyebrow()}</p>
              <h1 className="serif mt-1 whitespace-nowrap text-2xl leading-tight text-ink">
                {m.plaza_title()}
              </h1>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <button
                type="button"
                onClick={() => setListOpen((value) => !value)}
                aria-expanded={listOpen}
                className="flex items-center gap-2 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <span className="flex -space-x-1.5" aria-hidden>
                  {players.slice(0, 5).map((player) => (
                    <span
                      key={player.id}
                      className="size-4 rounded-full ring-2 ring-[var(--color-surface)]"
                      style={{ background: avatarColor(player.avatar) }}
                    />
                  ))}
                </span>
                <Users className="size-3.5" aria-hidden />
                <span data-testid="plaza-count">{m.plaza_count({ count: players.length })}</span>
              </button>
              <Link
                to="/plaza/avatar"
                className="flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-xs text-muted transition-colors hover:bg-sunken/70 hover:text-ink"
              >
                <Shirt className="size-3.5" aria-hidden />
                {m.plaza_avatar_button()}
              </Link>
            </div>
          </div>
          {listOpen && (
            <ul className="mt-3 flex max-h-56 flex-col gap-1 overflow-y-auto border-t border-line pt-2">
              {players.map((player) => (
                <li key={player.id} className="flex items-center gap-2 px-1 py-1 text-sm text-ink">
                  <span
                    className="size-3 shrink-0 rounded-full"
                    style={{ background: avatarColor(player.avatar) }}
                    aria-hidden
                  />
                  <span className="truncate">{player.name}</span>
                  {player.id === state.selfId && (
                    <span className="ml-auto shrink-0 text-xs text-subtle">{m.plaza_you()}</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* 上の真ん中：つながり具合 */}
      {status !== 'open' && (
        <div className="pointer-events-none absolute inset-x-0 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex justify-center md:top-5">
          <div
            role="status"
            className="glass pointer-events-auto flex items-center gap-3 rounded-full py-2 pl-4 pr-2 text-sm text-ink"
          >
            {status === 'replaced' ? (
              <>
                <span>{m.plaza_replaced()}</span>
                <Button size="sm" onClick={() => connection.takeOver()}>
                  <RefreshCw className="size-3.5" aria-hidden />
                  {m.plaza_take_over()}
                </Button>
              </>
            ) : (
              <>
                <Spinner className="size-4" />
                <span className="pr-2">
                  {status === 'reconnecting' ? m.plaza_reconnecting() : m.plaza_connecting()}
                </span>
              </>
            )}
          </div>
        </div>
      )}

      {/* 下の真ん中：はじめての人への案内 */}
      <p
        className={cn(
          'glass pointer-events-none absolute bottom-[calc(6.25rem+env(safe-area-inset-bottom))] left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full px-4 py-2 text-xs text-ink transition-opacity duration-700 md:bottom-6',
          hintVisible && status === 'open' && !showPrompt ? 'opacity-100' : 'opacity-0',
          coarse && 'bottom-auto top-[8.5rem]',
        )}
      >
        {coarse ? m.plaza_hint_touch() : m.plaza_hint_desktop()}
      </p>

      {showPrompt && (
        <div className="pointer-events-none absolute inset-x-0 top-[9.5rem] z-30 flex justify-center px-4 md:top-[5.25rem]">
          <div className="glass pointer-events-auto w-full max-w-sm animate-rise-in rounded-[24px] p-5 text-center">
            <p className="serif text-xl text-ink">{m.plaza_avatar_prompt_title()}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{m.plaza_avatar_prompt()}</p>
            <div className="mt-4 flex justify-center gap-2">
              <Button
                variant="quiet"
                onClick={() => {
                  setPromptHidden(true);
                  try {
                    localStorage.setItem(PROMPT_KEY, 'later');
                  } catch {
                    // 残せなくても、この画面では閉じる。
                  }
                }}
              >
                {m.plaza_avatar_prompt_later()}
              </Button>
              <Button asChild>
                <Link to="/plaza/avatar">{m.plaza_avatar_prompt_make()}</Link>
              </Button>
            </div>
          </div>
        </div>
      )}

      <EmoteBar onEmote={emote}>
        <BubbleEditor
          current={state.selfId ? (state.players.get(state.selfId)?.bubble ?? null) : null}
          onSend={(text) => connection.send({ t: 'bubble', text })}
        />
      </EmoteBar>
      {coarse && <Joystick state={state} />}
    </div>
  );
}
