import type {
  RealtimeConnectionStatus,
  RealtimeEventMap,
  RealtimeEventType,
} from '../types';
import { api, getAccessToken, isMockMode } from './api';

type Listener<T extends RealtimeEventType> = (payload: RealtimeEventMap[T]) => void;
type StatusListener = (status: RealtimeConnectionStatus) => void;

export interface RealtimeClient {
  connect(token: string | null): void;
  disconnect(): void;
  send<T extends RealtimeEventType>(type: T, payload: RealtimeEventMap[T]): void;
  on<T extends RealtimeEventType>(type: T, listener: Listener<T>): () => void;
  onStatus(listener: StatusListener): () => void;
  getStatus(): RealtimeConnectionStatus;
}

interface WireEnvelope<T extends RealtimeEventType = RealtimeEventType> {
  type: T;
  payload: RealtimeEventMap[T];
  senderTabId?: string;
}

const MAX_OFFLINE_QUEUE = 100;
const TAB_ID = `tab-${
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID().slice(0, 8)
    : Math.random().toString(36).slice(2, 9)
}`;

class MockBroadcastRealtime implements RealtimeClient {
  private channel: BroadcastChannel | null = null;
  private listeners = new Map<RealtimeEventType, Set<Listener<RealtimeEventType>>>();
  private statusListeners = new Set<StatusListener>();
  private status: RealtimeConnectionStatus = navigator.onLine ? 'connected' : 'offline';
  private queue: WireEnvelope[] = [];

  private handleOnline = () => {
    this.setStatus('connected');
    while (this.queue.length > 0) {
      const next = this.queue.shift();
      if (next && this.channel) {
        this.channel.postMessage(next);
      }
    }
  };

  private handleOffline = () => {
    this.setStatus('offline');
  };

  connect(_token: string | null): void {
    if (this.channel) return;
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel('closestream_realtime_v1');
      this.channel.onmessage = (event: MessageEvent<WireEnvelope>) => {
        const msg = event.data;
        if (!msg || !msg.type || msg.senderTabId === TAB_ID) return;
        this.emitLocal(msg.type, msg.payload);
      };
    }
    window.addEventListener('online', this.handleOnline);
    window.addEventListener('offline', this.handleOffline);
    this.setStatus(navigator.onLine ? 'connected' : 'offline');
  }

  disconnect(): void {
    this.channel?.close();
    this.channel = null;
    window.removeEventListener('online', this.handleOnline);
    window.removeEventListener('offline', this.handleOffline);
  }

  send<T extends RealtimeEventType>(type: T, payload: RealtimeEventMap[T]): void {
    const envelope: WireEnvelope<T> = { type, payload, senderTabId: TAB_ID };
    if (!navigator.onLine) {
      if (this.queue.length >= MAX_OFFLINE_QUEUE) this.queue.shift();
      this.queue.push(envelope);
      return;
    }
    this.channel?.postMessage(envelope);
  }

  on<T extends RealtimeEventType>(type: T, listener: Listener<T>): () => void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener as Listener<RealtimeEventType>);
    this.listeners.set(type, set);
    return () => {
      set.delete(listener as Listener<RealtimeEventType>);
    };
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    this.status = next;
    for (const cb of this.statusListeners) cb(next);
  }

  private emitLocal<T extends RealtimeEventType>(type: T, payload: RealtimeEventMap[T]): void {
    const set = this.listeners.get(type);
    if (!set) return;
    for (const cb of set) {
      cb(payload);
    }
  }
}

class WebSocketRealtime implements RealtimeClient {
  private ws: WebSocket | null = null;
  private listeners = new Map<RealtimeEventType, Set<Listener<RealtimeEventType>>>();
  private statusListeners = new Set<StatusListener>();
  private status: RealtimeConnectionStatus = 'connecting';
  private queue: Array<{ type: string; payload: unknown }> = [];
  private reconnectAttempt = 0;
  private reconnectTimer: number | null = null;
  private heartbeatTimer: number | null = null;
  private manualClose = true;
  private token: string | null = null;

  constructor() {
    window.addEventListener('closestream:auth-session', (event) => {
      const token = (event as CustomEvent<{ token: string | null }>).detail?.token ?? null;
      this.token = token;
      if (!token) {
        this.disconnect();
        return;
      }
      if (token && this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'auth', token }));
      }
    });
  }

  private wsUrl(): string | null {
    const configured = (import.meta.env.VITE_WS_URL || '').trim().replace(/\/$/, '');
    if (!configured) return null;
    return `${configured}/ws`;
  }

  connect(token: string | null): void {
    this.token = token || getAccessToken();
    if (!this.token) return;
    this.manualClose = false;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    this.openSocket();
  }

  disconnect(): void {
    this.manualClose = true;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
    this.reconnectTimer = null;
    this.heartbeatTimer = null;
    this.reconnectAttempt = 0;
    this.queue = [];
    this.ws?.close();
    this.ws = null;
    this.setStatus('offline');
  }

  send<T extends RealtimeEventType>(type: T, payload: RealtimeEventMap[T]): void {
    const frame = { type, payload };
    if (this.manualClose) return;
    if (this.status === 'connected' && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(frame));
    } else {
      if (this.queue.length >= MAX_OFFLINE_QUEUE) this.queue.shift();
      this.queue.push(frame);
    }
  }

  on<T extends RealtimeEventType>(type: T, listener: Listener<T>): () => void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener as Listener<RealtimeEventType>);
    this.listeners.set(type, set);
    return () => {
      set.delete(listener as Listener<RealtimeEventType>);
    };
  }

  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  getStatus(): RealtimeConnectionStatus {
    return this.status;
  }

  private openSocket(): void {
    if (this.manualClose || !this.token) return;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const url = this.wsUrl();
    if (!url) {
      console.warn('[CloseStream] VITE_WS_URL is not configured; WebSocket disabled.');
      this.setStatus('offline');
      return;
    }
    this.setStatus(this.reconnectAttempt > 0 ? 'reconnecting' : 'connecting');

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket || this.manualClose) return;
        // REST refresh can rotate the token while the realtime client remains alive.
        const tok = getAccessToken() || this.token;
        this.token = tok;
        if (tok) {
          // Authenticate via first WebSocket frame (never URL query params)
          socket.send(JSON.stringify({ type: 'auth', token: tok }));
        }
      };

      socket.onmessage = (event: MessageEvent<string>) => {
        if (this.ws !== socket || this.manualClose) return;
        try {
          const parsed = JSON.parse(event.data) as {
            type?: RealtimeEventType | 'pong' | 'ready';
            payload?: RealtimeEventMap[RealtimeEventType];
          };
          if (parsed.type === 'ready') {
            this.reconnectAttempt = 0;
            this.setStatus('connected');

            while (this.queue.length > 0 && socket.readyState === WebSocket.OPEN) {
              const item = this.queue.shift();
              if (item) socket.send(JSON.stringify(item));
            }

            if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
            this.heartbeatTimer = window.setInterval(() => {
              if (socket.readyState === WebSocket.OPEN) {
                socket.send(JSON.stringify({ type: 'ping', ts: Date.now() }));
              }
            }, 25_000);
            return;
          }
          if (!parsed.type || parsed.type === 'pong' || parsed.payload === undefined) return;
          const set = this.listeners.get(parsed.type);
          if (!set) return;
          for (const cb of set) cb(parsed.payload);
        } catch {
          // Ignore malformed WS frame
        }
      };

      socket.onclose = (event) => {
        if (this.ws !== socket) return;
        this.ws = null;
        if (this.heartbeatTimer !== null) window.clearInterval(this.heartbeatTimer);
        if (this.manualClose) return;
        if (event.code === 4401) {
          this.setStatus('reconnecting');
          void api.refresh().catch(() => {}).finally(() => this.scheduleReconnect());
        } else this.scheduleReconnect();
      };

      socket.onerror = () => {
        socket.close();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (this.manualClose || this.reconnectTimer !== null) return;
    this.setStatus('reconnecting');
    const delay = Math.min(30_000, 1000 * Math.pow(2, this.reconnectAttempt));
    this.reconnectAttempt += 1;
    this.reconnectTimer = window.setTimeout(() => {
      this.openSocket();
    }, delay);
  }

  private setStatus(next: RealtimeConnectionStatus): void {
    this.status = next;
    for (const cb of this.statusListeners) cb(next);
  }
}

export const realtime: RealtimeClient = isMockMode
  ? new MockBroadcastRealtime()
  : new WebSocketRealtime();
