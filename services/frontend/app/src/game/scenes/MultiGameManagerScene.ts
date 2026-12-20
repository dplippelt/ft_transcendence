import Phaser, { Scene } from "phaser";
import GameSocket, { type SocketListener } from "../network/GameSocket";
import MultiGameScene from "./MultiGameScene";
import { GameConnectionStatus, GameEvent, GameState, RegistryKey, type GameURL } from "../../utils/utils";
import {
  ActionType,
  Direction,
  GameWsEvent,
  ServerGameState,
  type Action,
  type GameSnapshot,
} from "../network/IGameSocket";
import MultiCombatScene from "./MultiCombatScene";
import { EventBus } from "../EventBus";
import { type CombatState } from "../network/CombatTypes";

const NONE_ACTION: Action = {
  type: ActionType.NONE,
  direction: Direction.NONE,
  card: 0,
  cards: [],
};

const MAX_TICKS_PER_FRAME: number = 5; // avoid a "spiral of death" after the tab was hidden

export class MultiGameManagerScene extends Scene {
  private _gameSocket: GameSocket | null = null;
  private _gameScene: MultiGameScene | null = null;
  private _combatScene: MultiCombatScene | null = null;
  private _combatId: string | null = null;
  private _fixedTimeStep: number | null = null;
  private _elapsedTime: number = 0;
  private _isGameOver: boolean = false;
  private _isGameVisible: boolean = true;
  private _isChatFocused: boolean = false;
  private _isGameMenuOpen: boolean = false;

  constructor() {
    super("multi-game-manager");
  }

  init() {
    const gameURL = this.registry.get(RegistryKey.gameURL) as GameURL;
    const fetchTicket = this.registry.get(RegistryKey.fetchTicket) as () => Promise<string>;

    const socket = new GameSocket(gameURL.sessionId!, fetchTicket);
    this._gameSocket = socket;
    const listeners = this.activateGameSocketListeners(socket);
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.removeGameSocket(socket, listeners);
    });
    void socket.connect();
  }

  private activateGameSocketListeners(socket: GameSocket) {
    const listeners: SocketListener[] = [
      [GameWsEvent.SNAPSHOT, (snap: GameSnapshot) => this.onSnapshot(snap)],
      [GameWsEvent.OPEN, () => this.onOpen()],
      [GameWsEvent.CONNECTING, () => this.onConnecting()],
      [GameWsEvent.DISCONNECTED, () => this.onSocketDisconnected()],
    ];
    for (const [event, handler] of listeners) {
      socket.on(event, handler);
    }
    return listeners;
  }

  private removeGameSocket(socket: GameSocket, listeners: SocketListener[]) {
    for (const [event, handler] of listeners) {
      socket.off(event, handler);
    }
    socket.close();
  }

  create() {
    const keepAlive = window.setInterval(() => {
      if (document.hidden && this._gameSocket?.isOpen) {
        this._gameSocket.sendAction(NONE_ACTION);
      }
    }, 1000);

    this.input.keyboard?.on("keydown-ESC", () => {
      if (!this._isGameVisible) {
        return; // Ignore ESC when game is not visible.
      }
      EventBus.emit(GameEvent.gameMenu);
    });

    EventBus.addListener(GameEvent.gameVis, this.onGameVisChange, this);
    EventBus.addListener(GameEvent.chatFocus, this.onChatFocusChange, this);
    EventBus.addListener(GameEvent.gameMenuVis, this.onGameMenuVisChange, this);

    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      window.clearInterval(keepAlive);
      EventBus.removeListener(GameEvent.gameVis, this.onGameVisChange, this);
      EventBus.removeListener(GameEvent.chatFocus, this.onChatFocusChange, this);
      EventBus.removeListener(GameEvent.gameMenuVis, this.onGameMenuVisChange, this);
    });
  }

  private onGameVisChange(visible: boolean) {
    this._isGameVisible = visible;
  }

  private onChatFocusChange(focused: boolean) {
    this._isChatFocused = focused;
  }

  private onGameMenuVisChange(open: boolean) {
    this._isGameMenuOpen = open;
  }

  /* Stops the game scenes from reading keys and turns off the (global) key capture while
   * the chat is focused (or the game is not visible), so keys like WASD and Backspace
   * reach the chat input.
   * Also disabled while the game menu is open: an online game can't be paused, so this
   * stops the player from moving or playing cards behind the menu.
   * Applied every frame instead of on change: MultiGameScene is re-created on reconnect and
   * its KeyboardComponent calls enableGlobalCapture() when the local player spawns. */
  private updateGlobalCapture() {
    const shouldCapture = this._isGameVisible && !this._isChatFocused && !this._isGameMenuOpen;

    // Per scene: stop the game/combat scenes from reading keys
    for (const scene of [this._gameScene, this._combatScene]) {
      const keyboard = scene?.input?.keyboard;
      if (!keyboard) {
        continue;
      }

      if (keyboard.enabled && !shouldCapture) {
        keyboard.resetKeys(); // so a held key doesn't keep the player moving
      }
      keyboard.enabled = shouldCapture;
    }
    // Global (shared KeyboardManager): whether the browser's default key handling is prevented
    if (shouldCapture) {
      this.input.keyboard?.enableGlobalCapture();
    } else {
      this.input.keyboard?.disableGlobalCapture();
    }
  }

  update(time: number, delta: number) {
    this.updateGlobalCapture();
    const socket = this._gameSocket;
    if (!socket?.isOpen || !this._fixedTimeStep) {
      return;
    }
    void time;
    this._elapsedTime += delta / 1000;
    let ticks = 0;
    while (this._elapsedTime >= this._fixedTimeStep && ticks < MAX_TICKS_PER_FRAME) {
      this._elapsedTime -= this._fixedTimeStep;
      this.fixedTick();
      ticks++;
    }
    if (ticks === MAX_TICKS_PER_FRAME) {
      this._elapsedTime = 0;
    }
  }

  private fixedTick() {
    const socket = this._gameSocket;
    if (!socket?.isOpen) {
      return;
    }
    const scene = this.activeScene();
    const action = scene?.nextAction() ?? NONE_ACTION;
    const sequence = socket.sendAction(action)!;
    scene?.onActionSent(action, sequence);
  }

  private activeScene() {
    if (this._combatScene && this.scene.isActive(this._combatScene)) {
      return this._combatScene;
    }
    if (this._gameScene && this.scene.isActive(this._gameScene)) {
      return this._gameScene;
    }
    return null;
  }

  private onSnapshot(snapshot: GameSnapshot) {
    if (!this._fixedTimeStep) {
      this._fixedTimeStep = 1 / snapshot.ticks_per_second;
    }
    const me = snapshot.players.find((p) => p.player_id === snapshot.user_player_id);
    const ackSequence = me?.sequence ?? 0;
    const state = snapshot.combat.find((combat) => combat.player_id === snapshot.user_player_id);

    if (snapshot.state === ServerGameState.GAME_WON) {
      this.gameWon();
      return;
    }

    if (snapshot.state === ServerGameState.GAME_OVER) {
      this.gameOver();
      return;
    }

    // MultiGameScene starts with the first snapshot
    if (!this._gameScene) {
      this._gameScene = new MultiGameScene();
      this.scene.add("MultiGameScene", this._gameScene, true, snapshot);
    } else if (this.scene.isActive(this._gameScene)) {
      this._gameScene.applyState(snapshot);
    }

    // Open the combat scene the first the our combat shows up.
    if (!state) {
      // The server removed the combat, then go back to the dungeon
      if (this._combatId !== null) {
        this.endCombatScene();
      }
      return;
    }

    if (state.combat_id !== this._combatId) {
      this.startCombatScene(state, snapshot.tick_id);
    } else if (this._combatScene && this.scene.isActive(this._combatScene)) {
      this._combatScene.applyState(state, ackSequence, snapshot.tick_id);
    } else if (this._combatId !== null) {
      this.endCombatScene();
    }
  }

  private startCombatScene(state: CombatState, tick: number) {
    this._combatId = state.combat_id;
    const data = { state, tick };
    if (!this._combatScene) {
      this._combatScene = new MultiCombatScene();
      this.scene.add("MultiCombatScene", this._combatScene, true, data);
    } else {
      this.scene.stop(this._combatScene); // shutdown: objects destroyed, socket listener removed
      this.scene.launch(this._combatScene, data); // create() runs again with the new combat
    }
    this.scene.bringToTop(this._combatScene);
    this.scene.sleep(this._gameScene!);
    EventBus.emit(GameEvent.inCombat, true); // show the React CombatUI
  }

  private endCombatScene() {
    this._combatId = null;
    this.scene.stop(this._combatScene!);
    this.scene.wake(this._gameScene!);
    EventBus.emit(GameEvent.inCombat, false);
  }

  private onOpen() {
    EventBus.emit(GameEvent.connection, GameConnectionStatus.connected);
  }

  private onConnecting() {
    this.resetGame();
    EventBus.emit(GameEvent.connection, GameConnectionStatus.connecting);
  }

  private onSocketDisconnected() {
    this.resetGame();
    EventBus.emit(GameEvent.connection, GameConnectionStatus.disconnected);
  }

  private gameWon() {
    if (this._isGameOver) {
      return;
    }
    this._isGameOver = true;
    EventBus.emit(GameEvent.gameState, GameState.won);
  }

  private gameOver() {
    if (this._isGameOver) {
      return;
    }
    this._isGameOver = true;
    EventBus.emit(GameEvent.gameState, GameState.lost);
  }

  private resetGame() {
    if (this._combatScene) {
      // stop() first: remove() only emits DESTROY, and MultiCombatScene removes its EventBus listeners on SHUTDOWN
      this.scene.stop(this._combatScene);
      this.scene.remove(this._combatScene);
      this._combatScene = null;
    }
    if (this._gameScene) {
      this.scene.stop(this._gameScene);
      this.scene.remove(this._gameScene);
      this._gameScene = null;
    }
    this._combatId = null;
    this._fixedTimeStep = null;
    this._elapsedTime = 0;
    this._isGameOver = false;
    EventBus.emit(GameEvent.inCombat, false);
  }
}
