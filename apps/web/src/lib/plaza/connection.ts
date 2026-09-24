import {
  type ClientMessage,
  CloseCode,
  PLAZA_WS_PATH,
  type ServerMessage,
} from '@family-tree/plaza';

export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'replaced' | 'closed';

/**
 * ひろばへの WebSocket。切れたら少しずつ間をあけてつなぎ直す。
 * 別のタブで開き直したとき（replaced）は、取り合いにならないよう自分からはつなぎ直さない。
 */
export class PlazaConnection {
  status: ConnectionStatus = 'connecting';
  private socket: WebSocket | null = null;
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  private readonly statusListeners = new Set<(status: ConnectionStatus) => void>();

  constructor(private readonly onMessage: (message: ServerMessage) => void) {}

  connect(): void {
    this.stopped = false;
    this.open();
  }

  /** 別のタブから取り戻す。 */
  takeOver(): void {
    this.attempt = 0;
    this.connect();
  }

  send(message: ClientMessage): void {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
  }

  close(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.socket?.close(1000, 'bye');
    this.socket = null;
    this.setStatus('closed');
  }

  onStatus(listener: (status: ConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    return () => this.statusListeners.delete(listener);
  }

  private setStatus(status: ConnectionStatus): void {
    if (this.status === status) return;
    this.status = status;
    for (const listener of this.statusListeners) listener(status);
  }

  private open(): void {
    const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
    const socket = new WebSocket(`${protocol}://${location.host}${PLAZA_WS_PATH}`);
    this.socket = socket;
    this.setStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');

    socket.onopen = () => {
      this.attempt = 0;
      this.setStatus('open');
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.send({ t: 'ping', ts: Date.now() }), 15_000);
    };
    socket.onmessage = (event) => {
      if (typeof event.data !== 'string') return;
      try {
        this.onMessage(JSON.parse(event.data) as ServerMessage);
      } catch {
        // 壊れた1通は捨てる。
      }
    };
    socket.onclose = (event) => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (this.stopped) return;
      if (event.code === CloseCode.replaced) {
        this.setStatus('replaced');
        return;
      }
      this.scheduleRetry();
    };
  }

  private scheduleRetry(): void {
    this.attempt++;
    this.setStatus('reconnecting');
    const delay = Math.min(8000, 400 * 2 ** Math.min(5, this.attempt - 1));
    this.retryTimer = setTimeout(() => this.open(), delay + Math.random() * 300);
  }
}
