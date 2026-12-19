import Phaser, { Scene } from "phaser";
import type { INetworkScene } from "../network/INetworkScene";
import {
  ActionType,
  Direction,
  type Action,
  type GameSnapshot,
  type SnapshotEnemy,
  type SnapshotPlayer,
  PlayerRole,
} from "../network/IGameSocket";
import { AssetsKey } from "../Assets";
import { Dungeon } from "../gameobjects/dungeon/Dungeon";
import { GameEvent, GameType } from "../../utils/utils";
import { gRandom } from "../map/random";
import { tileSetMap } from "./GameScene";
import KeyboardComponent from "../components/KeyboardComponent";
import { playerConfigs, PlayerNum } from "../gameobjects/Player";
import PlayerMulti from "../gameobjects/PlayerMulti";
import EnemyMulti from "../gameobjects/EnemyMulti";
import type { DungeonConfig } from "../map/DungeonModels";
import { GameEvents, GameManagerScene } from "./GameManagerScene";
import { EventBus } from "../EventBus";

// The server assigns each player a fixed role, so both clients draw the same sprites.
const roleTextures: Record<PlayerRole, AssetsKey> = {
  [PlayerRole.Knight]: AssetsKey.Knight,
  [PlayerRole.Soldier]: AssetsKey.Soldier,
};

function toDirectionFlag(vector: Phaser.Math.Vector2) {
  let flags = Direction.NONE;
  if (vector.y < 0) {
    flags |= Direction.UP;
  }
  if (vector.y > 0) {
    flags |= Direction.DOWN;
  }
  if (vector.x < 0) {
    flags |= Direction.LEFT;
  }
  if (vector.x > 0) {
    flags |= Direction.RIGHT;
  }
  return flags;
}

export default class MultiGameScene extends Scene implements INetworkScene {
  private playerId!: number;
  private level: number | null = null;
  private totalLevel: number | null = null;
  private dungeon!: Dungeon;
  private dungeonSeed: number | null = null;
  private pendingAction: Action | null = null;
  private localPlayer: PlayerMulti | null = null;
  private localInput: KeyboardComponent | null = null;
  private readonly players = new Map<number, PlayerMulti>();
  private readonly enemies = new Map<number, EnemyMulti>();
  private exitDoorUnlocked: boolean = false;
  private cameraTarget: PlayerMulti | null = null;

  constructor() {
    super("MultiGameScene");
  }

  create(snapshot: GameSnapshot) {
    this.playerId = snapshot.user_player_id;
    this.level = null;
    this.totalLevel = null;
    this.dungeon = new Dungeon(this, GameType.OnlineCoop);
    this.dungeonSeed = null;
    this.pendingAction = null;
    this.localPlayer = null;
    this.localInput = null;
    this.players.clear();
    this.enemies.clear();
    this.exitDoorUnlocked = false;
    this.cameraTarget = null;

    const listeners = this.activateUIActions();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.removeUIListeners(listeners);
    });

    this.applyState(snapshot);
  }

  nextAction(): Action | null {
    if (this.pendingAction) {
      const action = this.pendingAction;
      this.pendingAction = null;
      return action;
    }
    if (!this.localInput) {
      return null;
    }
    const direction = toDirectionFlag(this.localInput.getInputDirection());
    if (direction === Direction.NONE) {
      return null;
    }
    const move: Action = {
      type: ActionType.MOVE,
      direction: direction,
      card: 0,
      cards: [],
    };
    return move;
  }

  onActionSent(action: Action, seq: number): void {
    // TODO: client-side prediction of the movement (next PR)
    void action;
    void seq;
  }

  applyState(snapshot: GameSnapshot) {
    this.playerId = snapshot.user_player_id;
    if (snapshot.game_scene.dungeon_seed !== this.dungeonSeed) {
      const config: DungeonConfig = {
        roomCount: snapshot.game_scene.dungeon_config.room_count,
        roomWidth: snapshot.game_scene.dungeon_config.room_width,
        roomHeight: snapshot.game_scene.dungeon_config.room_height,
        doorCount: snapshot.game_scene.dungeon_config.door_count,
      };

      this.buildDungeon(snapshot.game_scene.dungeon_seed, config);
      this.exitDoorUnlocked = false;
    }
    this.syncPlayers(snapshot.players);
    this.syncEnemies(snapshot.game_scene.enemies);
    this.syncExitDoor(snapshot.game_scene.exit_door_unlocked);
    this.syncLevelInfo(snapshot.level, snapshot.total_level);
  }

  private buildDungeon(seed: number, config: DungeonConfig) {
    this.dungeonSeed = seed;
    gRandom.init_seed(seed);
    this.dungeon.build(config, tileSetMap, 1.5);
  }

  private syncPlayers(players: SnapshotPlayer[]) {
    const inSnapshot = new Set(players.map((p) => p.player_id));

    const idToDelete = [...this.players.keys()].filter((id) => !inSnapshot.has(id));
    for (const id of idToDelete) {
      const player = this.players.get(id)!;
      if (player === this.localPlayer) {
        this.localPlayer = null;
        this.localInput = null;
      }
      player.destroy();
      this.players.delete(id);
    }

    for (const state of players) {
      let player = this.players.get(state.player_id);
      if (!player) {
        const isLocal = state.player_id === this.playerId;
        player = new PlayerMulti(this, state, roleTextures[state.role], this.dungeon);
        if (isLocal) {
          this.localPlayer = player;
          // Controls do not depend on the role: the local player always uses player one's keys.
          this.localInput = new KeyboardComponent(player, playerConfigs[PlayerNum.One].keySchema);
        }
        this.players.set(state.player_id, player);
      }
      player.applyState(state);
    }
    this.updateCameraTarget();
  }

  private updateCameraTarget() {
    const target = this.localPlayer ?? this.players.values().next().value ?? null;
    if (target === this.cameraTarget) {
      return;
    }
    this.cameraTarget = target;
    if (target) {
      this.cameras.main.startFollow(target);
    } else {
      this.cameras.main.stopFollow();
    }
  }

  private syncEnemies(enemies: SnapshotEnemy[]) {
    const inSnapshot = new Set(enemies.map((e) => e.enemy_id));

    const idToDelete = [...this.enemies.keys()].filter((id) => !inSnapshot.has(id));
    for (const id of idToDelete) {
      const enemy = this.enemies.get(id)!;
      enemy.destroy();
      this.enemies.delete(id);
    }

    for (const state of enemies) {
      let enemy = this.enemies.get(state.enemy_id);
      if (!enemy) {
        enemy = new EnemyMulti(this, state, this.dungeon);
        this.enemies.set(state.enemy_id, enemy);
      }
      enemy.applyState(state);
    }
  }

  private syncExitDoor(unlocked: boolean): void {
    if (this.exitDoorUnlocked || !unlocked) {
      return;
    }

    GameManagerScene.EventsCenter.emit(GameEvents.LevelComplete);
    this.exitDoorUnlocked = unlocked;
  }

  private syncLevelInfo(level: number, totalLevel: number) {
    if (level === this.level && totalLevel === this.totalLevel) {
      return;
    }
    this.level = level;
    this.totalLevel = totalLevel;
    this.emitLevelInfo();
  }

  private activateUIActions() {
    const listeners: [string, () => void][] = [[GameEvent.getLevelInfo, () => this.emitLevelInfo()]];
    for (const [event, handler] of listeners) {
      EventBus.addListener(event, handler);
    }
    return listeners;
  }

  private removeUIListeners(listeners: [string, () => void][]) {
    for (const [event, handler] of listeners) {
      EventBus.removeListener(event, handler);
    }
  }

  private emitLevelInfo() {
    if (this.level === null) {
      return;
    }
    EventBus.emit(GameEvent.levelInfo, this.level, this.totalLevel);
  }
}
