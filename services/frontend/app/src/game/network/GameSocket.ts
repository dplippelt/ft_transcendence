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
const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, ms);
  });

export enum ConnectionStatus {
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
  lastSentAt: number = 0;

  constructor(gameId: string, fetchTicket: () => Promise<string>) {
    super();
    this.gameId = gameId;
    this.fetchTicket = fetchTicket;
  }

  async connect() {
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
    return this.websocket?.readyState === WebSocket.OPEN;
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
    this.lastSentAt = performance.now();
    return seq;
  }

  close() {
    this.removeAllListeners();
    if (this.isClosed) {
      return;
    }
    this.status = ConnectionStatus.DISCONNECTED;
    if (!this.websocket) {
      return;
    }
    this.removeWebSocketListeners(this.websocket);
    this.websocket.close(WebSocketCloseCode.NORMAL, "client closed");
    this.websocket = null;
  }

  private onOpen = () => {
    this.connectAttempt = 0;
    this.nextSequence = 1;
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
    message.receivedAt = performance.now();
    if (message.type === GameWsMessageType.SNAPSHOT) {
      this.emit(GameWsEvent.SNAPSHOT, message);
    }
  };

  private onClose = (event: CloseEvent) => {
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
}
