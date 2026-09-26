import { avatarColor, type RoomView, roomCapacity } from '@family-tree/plaza';
import { Check, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { gameName } from '@/lib/games';
import * as m from '@/paraglide/messages.js';
import { usePlaza } from '../PlazaProvider';

const INVITE_COOLDOWN_MS = 10_000;

/** ログイン中の人を選んで招待する。 */
export function InvitePanel({ room }: { room: RoomView }) {
  const { online, selfId, connection } = usePlaza();
  const [sent, setSent] = useState<Map<string, number>>(() => new Map());
  const [, tick] = useState(0);
  const candidates = online.filter(
    (user) => user.id !== selfId && !room.members.some((member) => member.id === user.id),
  );
  const full = room.members.length >= roomCapacity(room.game);

  // 「招待しました」を10秒で戻す。
  useEffect(() => {
    if (sent.size === 0) return;
    const timer = setInterval(() => tick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [sent]);

  return (
    <div>
      <h2 className="mb-2 text-xs font-medium text-muted">{m.room_invite_title()}</h2>
      {full ? (
        <p className="text-sm text-muted">{m.room_full()}</p>
      ) : candidates.length === 0 ? (
        <p className="rounded-[14px] bg-sunken/60 px-3 py-3 text-sm text-muted">
          {m.room_invite_none()}
        </p>
      ) : (
        <ul className="flex flex-col gap-1">
          {candidates.map((user) => {
            const at = sent.get(user.id);
            const waiting = at !== undefined && Date.now() - at < INVITE_COOLDOWN_MS;
            return (
              <li
                key={user.id}
                data-testid="invite-candidate"
                className="flex items-center gap-3 rounded-[14px] px-2 py-1.5 hover:bg-sunken/60"
              >
                <span
                  className="size-3 shrink-0 rounded-full"
                  style={{ background: avatarColor(user.avatar) }}
                  aria-hidden
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm text-ink">{user.name}</span>
                  <span className="block truncate text-xs text-subtle">
                    {user.where === 'plaza'
                      ? m.room_where_plaza()
                      : user.where === 'room' && user.game
                        ? m.room_where_room({ game: gameName(user.game) })
                        : m.room_where_away()}
                  </span>
                </span>
                <Button
                  size="xs"
                  variant={waiting ? 'quiet' : 'outline'}
                  disabled={waiting}
                  onClick={() => {
                    connection.send({ t: 'invite', to: [user.id] });
                    setSent((map) => new Map(map).set(user.id, Date.now()));
                  }}
                >
                  {waiting ? (
                    <Check className="size-3.5" aria-hidden />
                  ) : (
                    <Send className="size-3.5" aria-hidden />
                  )}
                  {waiting ? m.room_invited() : m.room_invite()}
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
