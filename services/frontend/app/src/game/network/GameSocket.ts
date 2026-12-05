import Phaser from "phaser";
import { getWsUrl } from "../../api/http";
import {
  GameWsEvent,
  GameWsMessageType,
  WsEvent,
  type Action,
  type DisconnectInfo,
  type GameSnapshot,
  type IGameSocket,
} from "./IGameSocket";

export type SocketListener = [GameWsEvent, (...args: never[]) => void];

export default class GameSocket extends Phaser.Events.EventEmitter implements IGameSocket {
  private readonly gameId: string;
  private websocket: WebSocket | null = null;
  private nextSequence: number = 1;
  private closedByClient: boolean = false;
  lastSentAt: number = 0;

  constructor(gameId: string) {
    super();
    this.gameId = gameId;
  }

  async connect(getWebSocketTicket: () => Promise<string>) {
    let ticket: string;
    try {
      ticket = await getWebSocketTicket();
    } catch {
      const info: DisconnectInfo = {
        code: 1008,
        reason: "failed to get a ticket",
      };
      this.emit(GameWsEvent.DISCONNECTED, info);
      return;
    }
    if (this.closedByClient) {
      return;
    }
    let websocket: WebSocket;
    try {
      const url = getWsUrl(`/game/ws/join/${this.gameId}?ticket=${encodeURIComponent(ticket)}`);
      websocket = new WebSocket(url);
    } catch {
      const info: DisconnectInfo = {
        code: 1006,
        reason: "failed to connect",
      };
      this.emit(GameWsEvent.DISCONNECTED, info);
      return;
    }
    this.websocket = websocket;
    this.websocket.addEventListener(WsEvent.OPEN, this.onOpen);
    this.websocket.addEventListener(WsEvent.MESSAGE, this.onMessage);
    this.websocket.addEventListener(WsEvent.CLOSE, this.onClose);
    this.websocket.addEventListener(WsEvent.ERROR, this.onError);
  }

  get isOpen() {
    return this.websocket?.readyState === WebSocket.OPEN;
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
    if (this.closedByClient) {
      return;
    }
    this.closedByClient = true;
    this.removeAllListeners();
    if (!this.websocket) {
      return;
    }
    this.websocket.removeEventListener(WsEvent.OPEN, this.onOpen);
    this.websocket.removeEventListener(WsEvent.MESSAGE, this.onMessage);
    this.websocket.removeEventListener(WsEvent.CLOSE, this.onClose);
    this.websocket.removeEventListener(WsEvent.ERROR, this.onError);
    this.websocket.close(1000, "client closed");
  }

  private onOpen = () => {
    this.emit(GameWsEvent.OPEN);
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
    const info: DisconnectInfo = { code: event.code, reason: event.reason };
    this.emit(GameWsEvent.DISCONNECTED, info);
  };

  private onError = (event: Event) => {
    console.error("GameSocket error", event);
  };
}
