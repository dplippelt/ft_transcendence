import Phaser from "phaser";
import type { CombatState } from "./CombatTypes";
import type { Bound2D } from "../map/math";

/* ---- Must match backend/app/schemas/game.py ---- */

export enum ActionType {
  NONE = 0,
  MOVE = 1,
  PICK_CARD = 2,
  DRAW_CARD = 3,
  PLAY_CARDS = 4,
  LEAVE = 5,
}

// Python IntFlag + auto() -> 1, 2, 4, 8 (bit flags, so diagonals can be combined)
export enum Direction {
  NONE = 0,
  UP = 1 << 0,
  RIGHT = 1 << 1,
  DOWN = 1 << 2,
  LEFT = 1 << 3,
}

export interface Action {
  type: ActionType;
  direction: Direction;
  card: number;
  cards: string[];
}

export enum WsEvent {
  OPEN = "open",
  MESSAGE = "message",
  ERROR = "error",
  CLOSE = "close",
}

export enum GameWsEvent {
  OPEN = "open",
  DISCONNECTED = "disconnected",
  CONNECTING = "connecting",
  SNAPSHOT = "game.snapshot",
}

export enum GameWsMessageType {
  SNAPSHOT = "game.snapshot",
  PLAYER_ACTION = "game.player.action",
}

export enum ServerGameState {
  PAUSED = 1,
  RUNNING = 2,
  LEVEL_COMPLETE = 3,
  GAME_OVER = 4,
  GAME_WON = 5,
}

export enum PlayerState {
  NONE = 0,
  WAITING = 1 << 0,
  ALIVE = 1 << 1,
  IN_COMBAT = 1 << 2,
  CONNECTED = 1 << 3,
  LEAVE = 1 << 4,
}

export enum PlayerRole {
  Knight = 0,
  Soldier = 1,
}

export interface SnapshotPlayer {
  player_id: number;
  role: PlayerRole;
  x: number;
  y: number;
  sequence: number;
  state: PlayerState;
  hp: number;
  max_hp: number;
  mp: number;
  max_mp: number;
}

export interface SnapshotEnemy {
  enemy_id: number;
  x: number;
  y: number;
}

interface DungeonConfigState {
  room_count: Bound2D;
  room_width: Bound2D;
  room_height: Bound2D;
  door_count: Bound2D;
}

interface GameSceneState {
  dungeon_seed: number;
  dungeon_config: DungeonConfigState;
  enemies: SnapshotEnemy[];
  exit_door_unlocked: boolean;
}

export interface GameSnapshot {
  type: GameWsMessageType.SNAPSHOT;
  game_id: string;
  ticks_per_second: number;
  tick_id: number;
  state: ServerGameState;
  user_player_id: number;
  players: SnapshotPlayer[];
  game_scene: GameSceneState
  level: number;
  total_level: number;
  combat: CombatState[];
  receivedAt: number;
}

export interface IGameSocket extends Phaser.Events.EventEmitter {
  readonly isOpen: boolean;
  sendAction(action: Action): number | null;
  close(): void;
}
