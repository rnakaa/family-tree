import type { subdive } from '@family-tree/plaza';
import { RotateCcw, Undo2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useDeepLineSrc } from '@/lib/deep-line';
import * as m from '@/paraglide/messages.js';
import type { GameViewProps } from '../registry';

/**
 * 潜水艇（ディープラインの2人で遊ぶモード、rnakaa/family-tree#61）。
 * 画面はディープライン（Godot の Web 書き出し）を部屋の中にはめこんで描く。
 * ひろばの通信はこの画面が持ち、ゲームとは postMessage でやり取りする：
 * - ゲーム → ここ：{ deepline: 'ready' }（読みこみ終わった）・{ deepline: 'act', action }（操作。steer・net・loadout（潜水艇の強化の段階））
 * - ここ → ゲーム：{ deepline: 'init', json }・{ deepline: 'state', json }（10分の1秒ごと）
 *   中身は JSON の文字列で渡す（Godot は、JS のオブジェクトより文字列の方が読みやすく速い）
 * ゲームの書き出しは games/deep-line/export-web.sh で public/games/deep-line に置く。
 */

/** ゲームから受けつける操作（サーバーでも確かめる）。 */
const ACTIONS = new Set(['steer', 'net', 'loadout']);

type State = subdive.SubdiveState;

function isState(value: unknown): value is State {
  return !!value && typeof value === 'object' && 'subs' in value && 'hazards' in value;
}

export function SubdiveGame({ room, state, selfId, send }: GameViewProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const src = useDeepLineSrc('subdive');
  const sendRef = useRef(send);
  sendRef.current = send;

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      const data = event.data as { deepline?: string; action?: Record<string, unknown> } | null;
      if (data?.deepline === 'ready') setReady(true);
      if (data?.deepline === 'act' && data.action && ACTIONS.has(String(data.action.type))) {
        sendRef.current(data.action);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  const players = room.members
    .filter((member) => member.role === 'player')
    .map((member) => ({ id: member.id, name: member.name }));
  const playersKey = JSON.stringify(players);

  useEffect(() => {
    if (!ready) return;
    frame.current?.contentWindow?.postMessage(
      { deepline: 'init', json: JSON.stringify({ self: selfId, players: JSON.parse(playersKey) }) },
      window.location.origin,
    );
  }, [ready, selfId, playersKey]);

  useEffect(() => {
    if (!ready || !isState(state)) return;
    frame.current?.contentWindow?.postMessage(
      { deepline: 'state', json: JSON.stringify(state) },
      window.location.origin,
    );
  }, [ready, state]);

  const over = isState(state) && state.status === 'over';
  const mine = isState(state) ? state.subs.find((sub) => sub.id === selfId) : undefined;
  const isHost = room.host === selfId;
  return (
    <div
      className="absolute inset-0 bg-[#060a1c]"
      data-testid="subdive"
      data-ready={ready}
      data-status={isState(state) ? state.status : 'waiting'}
      data-result={isState(state) ? (state.result ?? '') : ''}
      data-depth={mine ? Math.round(mine.y) : 0}
      data-nets={isState(state) ? state.events.filter((e) => e.k === 'net').length : 0}
    >
      {src && (
        <iframe
          ref={frame}
          title={m.game_subdive()}
          data-testid="subdive-frame"
          src={src}
          className="size-full border-0"
          allow="autoplay; gamepad; fullscreen"
        />
      )}
      {!ready && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center text-sm text-white/70">
          {m.subdive_loading()}
        </p>
      )}
      {over && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(1rem+env(safe-area-inset-bottom))] z-10 flex justify-center px-3">
          {isHost ? (
            <div className="glass pointer-events-auto flex gap-2 rounded-full p-1.5">
              <Button variant="quiet" onClick={() => send({ type: 'lobby' })}>
                <Undo2 className="size-4" aria-hidden />
                {m.game_to_lobby()}
              </Button>
              <Button
                variant="primary"
                onClick={() => send({ type: 'rematch' })}
                data-testid="rematch"
              >
                <RotateCcw className="size-4" aria-hidden />
                {m.game_rematch()}
              </Button>
            </div>
          ) : (
            <p className="glass rounded-full px-4 py-2 text-sm text-ink">{m.game_waiting_host()}</p>
          )}
        </div>
      )}
    </div>
  );
}
