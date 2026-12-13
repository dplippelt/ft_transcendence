import Phaser, { Scene } from "phaser";
import { type SnapshotEnemy } from "../network/IGameSocket";
import { AssetsKey, DepthOrder } from "../Assets";
import InterpolatedMovementComponent from "../components/InterpolatedMovementComponent";
import type { Dungeon } from "./dungeon/Dungeon";
import { Vector2 } from "../map/math";

export default class EnemyMulti extends Phaser.GameObjects.Sprite {
  readonly id: number;
  readonly movement: InterpolatedMovementComponent;
  readonly dungeon: Dungeon;

  constructor(scene: Scene, state: SnapshotEnemy, dungeon: Dungeon) {
    super(scene, 0, 0, AssetsKey.Skeleton);

    this.id = state.enemy_id;
    this.movement = new InterpolatedMovementComponent(this);
    this.dungeon = dungeon;
    [this.x, this.y] = this.translatePosition(state.x, state.y);
    this.scene.add.existing(this);
    this.setDepth(DepthOrder.playerAndEnemies);
  }

  applyState(state: SnapshotEnemy) {
    const [x, y] = this.translatePosition(state.x, state.y);
    this.movement.setTarget(x, y);
  }

  private translatePosition(x: number, y: number): [number, number] {
    const position: Vector2 = this.dungeon.transformPointToWorld(new Vector2(x + 0.5, y + 0.5));
    return position.unpack();
  }
}
