import Phaser from "phaser";
import { ApiError, HTTPStatus, getWsUrl } from "../../api/http";
import {
  GameWsEvent,
  GameWsMessageType,
  WsEvent,
  type Action,
  type GameSnapshot,
  type IGameSocket,
} from "./IGameSocket";
import { WebSocketCloseCode } from "./utils";

const MAX_RECONNECT_ATTEMPT: number = 5;
const RECONNECT_DELAY_MS: number = 3000;
const STALL_MS: number = 500;
const DEAD_MS: number = 3000;
const WATCHDOG_INTERVAL_MS: number = 500;
const STABLE_CONNECTION_MS: number = 10000;
const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

enum ConnectionStatus {
  CONNECTING = "connecting",
  CONNECTED = "connected",
  DISCONNECTED = "disconnected",
}

const STATUS_EVENT: Record<ConnectionStatus, GameWsEvent> = {
  [ConnectionStatus.CONNECTING]: GameWsEvent.CONNECTING,
  [ConnectionStatus.CONNECTED]: GameWsEvent.OPEN,
  [ConnectionStatus.DISCONNECTED]: GameWsEvent.DISCONNECTED,
};

export type SocketListener = [GameWsEvent, (...args: never[]) => void];

export default class GameSocket extends Phaser.Events.EventEmitter implements IGameSocket {
  private readonly gameId: string;
  private readonly fetchTicket: () => Promise<string>;
  private websocket: WebSocket | null = null;
  private status: ConnectionStatus | null = null;
  private connectAttempt: number = 0;
  private nextSequence: number = 1;
  private watchdog: number | null = null;
  private openAt: number | null = null;
  private lastMessageAt: number = 0;

  constructor(gameId: string, fetchTicket: () => Promise<string>) {
    super();
    this.gameId = gameId;
    this.fetchTicket = fetchTicket;
  }

  async connect() {
    this.resetAttemptsIfStable();
    while (!this.isClosed) {
      if (this.connectAttempt >= MAX_RECONNECT_ATTEMPT) {
        this.setStatus(ConnectionStatus.DISCONNECTED);
        return;
      }
      if (this.connectAttempt > 0) {
        await sleep(RECONNECT_DELAY_MS);
        if (this.isClosed) {
          return;
        }
      }
      this.connectAttempt++;
      this.setStatus(ConnectionStatus.CONNECTING);

      const ticket = await this.getWebSocketTicket();
      if (this.isClosed) {
        return;
      }
      if (ticket === null) {
        continue;
      }

      const websocket = this.openWebSocket(ticket);
      if (websocket === null) {
        continue;
      }
      this.websocket = websocket;
      return;
    }
  }

  private resetAttemptsIfStable() {
    if (this.openAt !== null && performance.now() - this.openAt >= STABLE_CONNECTION_MS) {
      this.connectAttempt = 0;
    }
    this.openAt = null;
  }

  private async getWebSocketTicket() {
    try {
      return await this.fetchTicket();
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === HTTPStatus.UNAUTHORIZED || error.status === HTTPStatus.FORBIDDEN) {
          this.setStatus(ConnectionStatus.DISCONNECTED);
        }
      }
      return null;
    }
  }

  private openWebSocket(ticket: string) {
    const url = getWsUrl(`/game/ws/join/${this.gameId}?ticket=${encodeURIComponent(ticket)}`);
    try {
      const websocket = new WebSocket(url);
      this.addWebSocketListeners(websocket);
      return websocket;
    } catch {
      this.setStatus(ConnectionStatus.DISCONNECTED);
      return null;
    }
  }

  private addWebSocketListeners(websocket: WebSocket) {
    websocket.addEventListener(WsEvent.OPEN, this.onOpen);
    websocket.addEventListener(WsEvent.MESSAGE, this.onMessage);
    websocket.addEventListener(WsEvent.CLOSE, this.onClose);
  }

  private removeWebSocketListeners(websocket: WebSocket) {
    websocket.removeEventListener(WsEvent.OPEN, this.onOpen);
    websocket.removeEventListener(WsEvent.MESSAGE, this.onMessage);
    websocket.removeEventListener(WsEvent.CLOSE, this.onClose);
  }

  get isOpen() {
    const msgInterval = performance.now() - this.lastMessageAt;
    return this.websocket?.readyState === WebSocket.OPEN && msgInterval <= STALL_MS;
  }

  get isClosed() {
    return this.status === ConnectionStatus.DISCONNECTED;
  }

  sendAction(action: Action) {
    if (!this.isOpen || !this.websocket) {
      return null;
    }
    const seq = this.nextSequence++;
    this.websocket.send(
      JSON.stringify({
        type: GameWsMessageType.PLAYER_ACTION,
        game_id: this.gameId,
        sequence: seq,
        action: action,
      }),
    );
    return seq;
  }

  close() {
    this.stopWatchdog();
    this.removeAllListeners();
    if (this.isClosed) {
      return;
    }
    this.status = ConnectionStatus.DISCONNECTED;
    this.discardWebSocket();
  }

  private onOpen = () => {
    const time = performance.now();
    this.openAt = time;
    this.lastMessageAt = time;
    this.nextSequence = 1;
    this.startWatchdog();
    this.setStatus(ConnectionStatus.CONNECTED);
  };

  private onMessage = (event: MessageEvent) => {
    let message: GameSnapshot;
    try {
      message = JSON.parse(event.data) as GameSnapshot;
    } catch {
      console.warn("GameSocket: invalid JSON", event.data);
      return;
    }
    if (typeof message.type !== "string") {
      return;
    }
    this.lastMessageAt = performance.now();
    message.receivedAt = this.lastMessageAt;
    if (message.type === GameWsMessageType.SNAPSHOT) {
      this.emit(GameWsEvent.SNAPSHOT, message);
    }
  };

  private onClose = (event: CloseEvent) => {
    this.stopWatchdog();
    this.removeWebSocketListeners(this.websocket!);
    this.websocket = null;
    if (event.code === WebSocketCloseCode.NORMAL || event.code === WebSocketCloseCode.POLICY_VIOLATION) {
      this.setStatus(ConnectionStatus.DISCONNECTED);
    } else {
      void this.connect();
    }
  };

  private setStatus(status: ConnectionStatus) {
    if (this.status === status) {
      return;
    }
    this.status = status;
    this.emit(STATUS_EVENT[status]);
  }

  private discardWebSocket() {
    const websocket = this.websocket;
    if (!websocket) {
      return;
    }
    this.websocket = null;
    this.removeWebSocketListeners(websocket);
    websocket.close(WebSocketCloseCode.NORMAL, "client closed");
  }

  private startWatchdog() {
    this.stopWatchdog();
    this.watchdog = window.setInterval(() => {
      if (performance.now() - this.lastMessageAt > DEAD_MS) {
        this.stopWatchdog();
        this.discardWebSocket();
        void this.connect();
      }
    }, WATCHDOG_INTERVAL_MS);
  }

  private stopWatchdog() {
    if (this.watchdog !== null) {
      window.clearInterval(this.watchdog);
      this.watchdog = null;
    }
  }
}
