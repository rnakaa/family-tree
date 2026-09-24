import { z } from 'zod';
import type { ClientMessage } from './protocol.js';

/**
 * 画面から届いたものを確かめる（サーバー専用。画面の束に zod を入れないよう分けてある）。
 * 形が違うものは黙って捨てる。
 */
const coordinate = z.number().finite().min(-1000).max(1000);

const clientMessage = z.discriminatedUnion('t', [
  z.object({
    t: z.literal('move'),
    x: coordinate,
    z: coordinate,
    r: z.number().finite(),
    m: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  }),
  z.object({ t: z.literal('ping'), ts: z.number().finite() }),
]);

export function parseClientMessage(raw: string): ClientMessage | null {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = clientMessage.safeParse(data);
  return parsed.success ? (parsed.data as ClientMessage) : null;
}
