import Phaser, { Scene } from "phaser";
import { type SnapshotPlayer } from "../network/IGameSocket";
import { type IPlayerConfig } from "../gameobjects/Player";
import InterpolatedMovementComponent from "../components/InterpolatedMovementComponent";
import { DepthOrder } from "../Assets";
import type { Dungeon } from "./dungeon/Dungeon";
import { Vector2 } from "../map/math";

export default class PlayerMulti extends Phaser.GameObjects.Sprite {
  readonly id: number;
  readonly movement: InterpolatedMovementComponent;
  readonly dungeon: Dungeon;

  constructor(scene: Scene, state: SnapshotPlayer, config: IPlayerConfig, dungeon: Dungeon) {
    const worldPoint = dungeon.transformPointToWorld(new Vector2(state.x + 0.5, state.y + 0.5));
    const dungeonSpawnpoint = dungeon.spawnPoint();
    console.log(`Initial position: <${state.x}, ${state.y}> | ${dungeonSpawnpoint}`);

    super(scene, worldPoint.x, worldPoint.y, config.texture);
    this.id = state.player_id;
    this.name = `player_${state.player_id}`;
    this.dungeon = dungeon;
    this.movement = new InterpolatedMovementComponent(this);
    this.scene.add.existing(this);
    this.setDepth(DepthOrder.playerAndEnemies);
  }

  applyState(state: SnapshotPlayer) {
    const worldPoint = this.dungeon.transformPointToWorld(new Vector2(state.x + 0.5, state.y + 0.5));
    // if (state.player_id == 1) {
    //   console.log(`${this.id} move to <${state.x}, ${state.y}> => ${worldPoint}`)
    // }
    this.movement.setTarget(worldPoint.x, worldPoint.y);
  }
}
