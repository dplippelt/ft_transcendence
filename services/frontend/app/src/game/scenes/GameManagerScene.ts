import Phaser, { Core, Scene } from "phaser";
import GameScene from "./GameScene";
import CombatScene from "./CombatScene";
import Player from "../gameobjects/Player";
import type { CombatEventData } from "../events/CombatEventData";
import { EventBus } from "../EventBus";
import { CombatEvent, DEFAULT_OPS_MASK, GameEvent, GameState, GameType, isValidOpsMaskStr, OperatorBit, RouteParamKey, RouteParamValue } from "../../utils/utils";
import { Operator, OPERATORS } from "../gameobjects/cards/CardBase";

export enum GameEvents {
  CombatInitiated = "combat-initiated",
  CombatOver = "combat-over",
  PlayerDefeated = "player-defeated",
  EnemyDefeated = "enemy-defeated",
  LevelComplete = "level-complete",
  LevelExit = "level-exit",
  GameOver = "game-over",
}

export interface LevelExitEventData {
  player: Player;
}

export class GameManagerScene extends Scene {
  static readonly EventsCenter = new Phaser.Events.EventEmitter();

  private _isGameVisible = true;
  private _isChatFocused = false;
  private _gameScene!: GameScene;
  private _combatScenes: CombatScene[];
  private _gameType!: GameType;
  private _pendingCombatScene: Phaser.Scene | null = null;
  private _exitedPlayers: Set<Player>;
  private readonly _totalLevels: number = 2; // TODO: Hard-coded for now
                                    // // TODO: change back to intended max level count (was 5)
  private _currentLevel: number = 1;
  private _operators: Operator[];

  constructor() {
    super("game-manager");

    this._combatScenes = [];
    this._exitedPlayers = new Set<Player>();
    this._operators = this.getOperators();
    this._gameType = this.getGameType();
    OPERATORS.splice(0, OPERATORS.length, ...this._operators);
  }

  init() {
    GameManagerScene.EventsCenter.on(GameEvents.CombatInitiated, this.onCombatInitiated, this);
    GameManagerScene.EventsCenter.on(GameEvents.CombatOver, this.onCombatOver, this);
    GameManagerScene.EventsCenter.on(GameEvents.LevelExit, this.onExitLevel, this);

    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      GameManagerScene.EventsCenter.off(GameEvents.CombatInitiated, this.onCombatInitiated, this);
      GameManagerScene.EventsCenter.off(GameEvents.CombatOver, this.onCombatOver, this);
      GameManagerScene.EventsCenter.off(GameEvents.LevelExit, this.onExitLevel, this);
    });

    this._gameScene = new GameScene(this._gameType);
    this.scene.add("GameScene", this._gameScene, true);
  }

  create() {
    this.input.keyboard?.on("keydown-ESC", () => {
      if (!this._isGameVisible) return; // Ignore ESC when game is not visible.
      EventBus.emit(GameEvent.gameMenu);
    });

    this.game.events.on(Core.Events.BLUR, this.onBlur, this);
    this.game.events.on(Core.Events.HIDDEN, this.onBlur, this);
    EventBus.addListener(GameEvent.gameVis, this.onGameVisChange, this);
    EventBus.addListener(GameEvent.chatFocus, this.onChatFocusChange, this);
    EventBus.addListener(GameEvent.gameMenu, this.onGameMenu, this);
    EventBus.addListener(GameEvent.blur, this.onGameBlur, this);
    EventBus.addListener(GameEvent.getLevelInfo, this.emitLevelInfo, this);

    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.game.events.off(Core.Events.BLUR, this.onBlur, this);
      this.game.events.off(Core.Events.HIDDEN, this.onBlur, this);
      EventBus.removeListener(GameEvent.gameVis, this.onGameVisChange, this);
      EventBus.removeListener(GameEvent.chatFocus, this.onChatFocusChange, this);
      EventBus.removeListener(GameEvent.gameMenu, this.onGameMenu, this);
      EventBus.removeListener(GameEvent.blur, this.onGameBlur, this);
      EventBus.removeListener(GameEvent.getLevelInfo, this.emitLevelInfo, this);
    });
  }

  /* Update global capture for the (re-)launched combat scene.
   * Namely this should prevent capture from re-enabling if
   * the chat window happened to be open during combat initiation.
   * Note: _pendingCombatScene is set inside onCombatInitiated() */
  update() {
    if (this._pendingCombatScene && this.scene.isActive(this._pendingCombatScene)) {
      this.updateGlobalCapture();
      this._pendingCombatScene = null;
    }
  }

  private onCombatInitiated(combatEventData: CombatEventData) {
    let combatScene = this._combatScenes.find((scene) => !this.scene.isActive(scene));
    if (combatScene !== undefined) {
      this.scene.launch(combatScene, combatEventData);
    } else {
      const scenekey = `CombatScene_${this._combatScenes.length}`;
      combatScene = new CombatScene(scenekey);
      this.scene.add(scenekey, combatScene, true, combatEventData);
      this._combatScenes.push(combatScene);
    }

    this._pendingCombatScene = combatScene;

    this.scene.moveUp(combatScene);
    if (this._gameType !== GameType.OnlineCoop) {
      this.scene.sleep(this._gameScene);
    }

    EventBus.emit(GameEvent.inCombat, true);
  }

  private onCombatOver(combatEventData: CombatEventData) {
    if (!combatEventData.player.isAlive) {
      combatEventData.player.destroy(true); // this fixes the bug where the enemy would keep trying to follow the dead player (it was just disabling and hiding the player object before)
      this._gameScene.untetherPlayers(); // so the remaining player isn't tethered to the dead player's last position
      if (!this.anyPlayerAlive()) {
        this.onGameOver(GameState.lost);
        return;
      }
    }

    if (this.allEnemiesDefeated()) {
      GameManagerScene.EventsCenter.emit(GameEvents.LevelComplete);
    }

    this.scene.moveDown(combatEventData.sceneInvoker);
    this.scene.stop(combatEventData.sceneInvoker);
    if (this._gameType !== GameType.OnlineCoop) {
      this.scene.wake(this._gameScene);
    }

    /* Update global capture for game scene
     * No need for an event as the game scene is never stopped */
    this.updateGlobalCapture();

    EventBus.emit(GameEvent.inCombat, false);
    EventBus.removeListener(CombatEvent.getInitPlayerHp);
    EventBus.removeListener(CombatEvent.getInitPlayerMp);
    EventBus.removeListener(CombatEvent.getInitEnemyHp);
    EventBus.removeListener(CombatEvent.getInitTargetNumbers);
    EventBus.removeListener(CombatEvent.getCurrPlayerHp);
    EventBus.removeListener(CombatEvent.getCurrPlayerMp);
    EventBus.removeListener(CombatEvent.getCurrEnemyHp);
    EventBus.removeListener(CombatEvent.getCurrTargetNumbers);
    EventBus.removeListener(CombatEvent.getTurnTimerState);
    EventBus.removeListener(CombatEvent.attack);
    EventBus.removeListener(CombatEvent.draw);
    EventBus.removeListener(CombatEvent.completeFillHand);
  }

  private updateGlobalCapture() {
    const shouldCapture = this._isGameVisible && !this._isChatFocused;

    // Per scene: stop the game/combat scenes from reading keys
    for (const scene of this.getActiveScenes()) {
      if (scene.input.keyboard) {
        scene.input.keyboard.enabled = shouldCapture;
      }
    }
    // Global (shared KeyboardManager): whether the browser's default key handling is prevented
    if (shouldCapture) {
      this.input.keyboard?.enableGlobalCapture();
    } else {
      this.input.keyboard?.disableGlobalCapture();
    }
  }

  private pause() {
    for (const scene of this.getActiveScenes()) {
      if (this.scene.isPaused(scene)) continue;
      this.scene.pause(scene);
      EventBus.emit(CombatEvent.pauseTimer, true);
    }
  }

  private togglePause() {
    for (const scene of this.getActiveScenes()) {
      if (this.scene.isPaused(scene)) {
        this.scene.resume(scene);
        EventBus.emit(CombatEvent.pauseTimer, false);
      } else {
        this.scene.pause(scene);
        EventBus.emit(CombatEvent.pauseTimer, true);
      }
    }
  }

  private getActiveScenes(): Phaser.Scene[] {
    return [this._gameScene, ...this._combatScenes]
      .filter((scene) => scene !== null)
      .filter((scene) => this.scene.isActive(scene) || this.scene.isPaused(scene));
  }

  private onGameOver(state: GameState): void {
    EventBus.emit(GameEvent.gameState, state);
  }

  private onExitLevel(player: Player): void {
    if (!this._gameScene) {
      return;
    }
    if (!this.anyPlayerAlive() || !this.allEnemiesDefeated()) {
      return;
    }
    this._exitedPlayers.add(player);
    player.disableBody(true, true);
    this._gameScene.untetherPlayers(); // so the remaining player can't get stuck when the path to the exit leads more than a screen away from it

    if (this.allPlayersExited()) {
      this._exitedPlayers.clear();
      if (this._currentLevel < this._totalLevels) {
        ++this._currentLevel;
        this._gameScene.nextLevel();
        this.emitLevelInfo();
      } else {
        this.onGameOver(GameState.won);
      }
    }
  }

  private emitLevelInfo(): void {
    EventBus.emit(GameEvent.levelInfo, this._currentLevel, this._totalLevels);
  }

  private allPlayersExited(): boolean {
    return this._exitedPlayers.size === (this._gameScene?.getAlivePlayerCount() ?? 0);
  }

  private allEnemiesDefeated(): boolean {
    return (this._gameScene?.getEnemyCount() ?? 0) === 0;
  }

  private anyPlayerAlive() {
    return (this._gameScene?.getAlivePlayerCount() ?? 0) > 0;
  }

  private onBlur(doBlur: boolean = true) {
    if (!doBlur) return; // so it doesn't blur the game and open the game menu when BLUR is emitted by a focus on the side bar chat
    EventBus.emit(GameEvent.blur);
  }

  private onGameVisChange(visible: boolean) {
    this._isGameVisible = visible;
    this.updateGlobalCapture();
  }

  private onChatFocusChange(focused: boolean) {
    this._isChatFocused = focused;
    this.updateGlobalCapture();
    if (focused) this.game.events.emit(Core.Events.BLUR, false);
  }

  private onGameMenu() {
    if (this._gameType === GameType.OnlineCoop) return;
    this.togglePause();
  }

  private onGameBlur() {
    if (this._gameType === GameType.OnlineCoop) return;
    this.pause();
  }

  // Just a temporary helper function that builds the Operator[] for you change/move it however you like
  getOperators() {
    const searchParams = new URLSearchParams(window.location.search);
    let opsMaskString = searchParams.get(RouteParamKey.ops);
    if (!opsMaskString || !isValidOpsMaskStr(opsMaskString)) opsMaskString = DEFAULT_OPS_MASK; // this should never be necessary because PhaserGame already checks and fixes the url but good to keep anyway

    const opsFlags = parseInt(opsMaskString, 2);
    const ops: Operator[] = [];
    if (opsFlags & OperatorBit.plus) ops.push(Operator.Plus);
    if (opsFlags & OperatorBit.minus) ops.push(Operator.Minus);
    if (opsFlags & OperatorBit.multiply) ops.push(Operator.Multiply);
    if (opsFlags & OperatorBit.divide) ops.push(Operator.Divide);
    if (opsFlags & OperatorBit.modulo) ops.push(Operator.Modulo);
    return ops;
  }

  getGameType() {
    const searchParams = new URLSearchParams(window.location.search);
    const gameType = searchParams.get(RouteParamKey.type);

    switch (gameType) {
      case RouteParamValue.singlePlayer:
        return GameType.SinglePlayer;
      case RouteParamValue.localCoop:
        return GameType.LocalCoop;
      default:
        return GameType.SinglePlayer;
    }
  }
}
