import { EventEmitter } from 'node:events';

export interface ChangeEvent {
  type: 'tree' | 'person' | 'answer';
  entityId?: string;
  actorUserId?: string | null;
  at: string;
}

/**
 * 他の人の編集を知らせる（要件 10章）。
 * 最初はサーバー内で配信し、APIを複数台にする段階で Valkey の Pub/Sub に差し替える。
 * 差し替えるのはこのモジュールだけで済むようにしてある。
 */
const emitter = new EventEmitter();
emitter.setMaxListeners(500);

export function publishChange(event: Omit<ChangeEvent, 'at'>): void {
  emitter.emit('change', { ...event, at: new Date().toISOString() } satisfies ChangeEvent);
}

export function subscribeChanges(listener: (event: ChangeEvent) => void): () => void {
  emitter.on('change', listener);
  return () => emitter.off('change', listener);
}
