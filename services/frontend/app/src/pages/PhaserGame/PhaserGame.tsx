import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import StartGame from "../../game/main";
import { EventBus } from "../../game/EventBus";
import { matchPath, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { CombatEvent, DEFAULT_OPS_MASK, GameConnectionStatus, GameEvent, GameState, GameType, getPathToGame, isValidGameType, isValidOpsMaskStr, parseGameURL as parseGameURLParams, RouteParam, RegistryKey, requiresGameLogin, RouteParamKey, RouteParamValue, RoutePath, type GameURL } from "../../utils/utils";
import styles from "./PhaserGame.module.scss";
import { useAuth } from "../../contexts/AuthContext";
import GameUI from "../../components/Game/GameUI";
import CombatUI from "../../components/Game/CombatUI";
import GameBackground from "../../components/Game/GameBackground";
import GameOver from "../../components/Game/GameOver";
import LevelIndicator from "../../components/Game/LevelIndicator";
import useLatestRef from "../../hooks/useLatestRef";
import { getWebSocketTicket } from "../../api/authApi";
import { useError } from "../../contexts/ErrorContext";
import { ErrorType } from "../../utils/errors";
import { useHistoryTraversal } from "../../contexts/HistoryTraversalContext";
import useGameStartRestriction from "../../hooks/useGameStartRestriction";
import ConnectionOverlay from "../../components/Game/ConnectionOverlay";

export interface IRefPhaserGame {
  game: Phaser.Game | null;
  scene: Phaser.Scene | null;
}

interface IPhaserGame
{
  currentActiveScene?: (scene_instance: Phaser.Scene) => void;
  gameRef: React.RefObject<Phaser.Game | null>;
}

interface IGame {
  currentActiveScene?: (scene_instance: Phaser.Scene) => void;
  gameRef: React.RefObject<Phaser.Game | null>;
  canStartGame: boolean;
  gameURL: GameURL | null;
  fetchTicket: () => Promise<string>;
  cleanupGame: () => void;
}

function Game( { currentActiveScene, gameRef, canStartGame, gameURL, fetchTicket, cleanupGame } : IGame )
{
    const startedSessionRef = useRef<string | null>(null);

    useLayoutEffect(() => {
      if (!canStartGame || !gameURL) {
        return ;
      }

      if (gameRef.current && startedSessionRef.current != gameURL.sessionId) {
        cleanupGame();
      }

      if (gameRef.current === null) {
        EventBus.emit(GameEvent.gameState, GameState.default);
        gameRef.current = StartGame("game-container", {gameURL, fetchTicket});
        startedSessionRef.current = gameURL.sessionId;
      }
    }, [gameRef, canStartGame, gameURL, fetchTicket, cleanupGame]);

    useEffect(() => {
      EventBus.on("current-scene-ready", (scene_instance: Phaser.Scene) => {
        if (currentActiveScene && typeof currentActiveScene === "function") {
          currentActiveScene(scene_instance);
        }
      });

      return () => {
        EventBus.removeListener("current-scene-ready");
      };
    }, [currentActiveScene]);

    return <div id="game-container" />;
}

/* PhaserGame renders outside of <Routes> so the game instance can survive route
 * changes instead of being unmounted/recreated per-route. isGameURL controls
 * visibility and whether a new game gets created. preserveGame() below decides on
 * whether to destroy the running instance on navigation using an explicit allowlist
 * of routes (Friends, Profile, etc.) where the game should keep running
 * in the background. */
export default function PhaserGame( { currentActiveScene, gameRef } : IPhaserGame )
{
  const { auth, sessionExpired } = useAuth();
  const { setError } = useError();
  const { getOfflineGameRestriction } = useGameStartRestriction();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const isGameURL = location.pathname === RoutePath.game;
  const isHistoryTraversal = useHistoryTraversal();
  const [replayEntryKey, setReplayEntryKey] = useState<string | null>(null);
  const isHistoryRestore = isHistoryTraversal && replayEntryKey !== location.key;

  // Replay permission is only valid for the current visit to this entry.
  useEffect(() => {
    if (replayEntryKey !== null && replayEntryKey !== location.key)
      setReplayEntryKey(null);
  }, [location.key, replayEntryKey]);
  const opsMask = searchParams.get(RouteParamKey.ops);
  const gameType = searchParams.get(RouteParamKey.type);
  const sessionId = searchParams.get(RouteParamKey.session);
  const isOnline = gameType === RouteParamValue.onlineCoop;
  const requiresLogin = requiresGameLogin(gameType);
  const gameURLParams = useMemo(() => parseGameURLParams(opsMask, gameType, sessionId), [opsMask, gameType, sessionId]);
  const runningGameURL = gameRef.current?.registry.get(RegistryKey.gameURL) as GameURL | undefined;
  const matchesRunningGame = runningGameURL !== undefined && gameURLParams !== null &&
    runningGameURL.gameType === gameURLParams.gameType &&
    runningGameURL.opsMask === gameURLParams.opsMask &&
    runningGameURL.sessionId === gameURLParams.sessionId;
  const staleGameEntry = isGameURL && isHistoryRestore && !matchesRunningGame;
  // This is a start restriction, not a reason to interrupt the game that
  // is already running. A lobby update may arrive before an invitation's
  // successful navigation; that navigation will run the usual cleanup.
  const activeGameURL = isGameURL && !isOnline && gameURLParams
    ? gameRef.current?.registry.get(RegistryKey.gameURL) as GameURL | undefined
    : undefined;
  const continuingOfflineGame = !!activeGameURL && !!gameURLParams &&
    activeGameURL.gameType === gameURLParams.gameType &&
    activeGameURL.opsMask === gameURLParams.opsMask;

  // Unknown game types are normalized to single-player below, so apply the
  // same restriction before either starting or normalizing their URLs.
  const offlineGameRestriction = isGameURL && !isOnline && !continuingOfflineGame
    ? getOfflineGameRestriction() : ErrorType.none;
  const [gameMenuVis, setGameMenuVis] = useState<boolean>(false);
  const [inCombat, setInCombat] = useState<boolean>(false);
  const [gameState, setGameState] = useState<GameState>(GameState.default);
  const loggedIn = auth.status === "authenticated";
  const isLoggingOutRef = useRef<boolean>(false);
  const [connectionStatus, setConnectionStatus] = useState<GameConnectionStatus>(GameConnectionStatus.connected);

  const cleanupGame = useCallback(() => {
    gameRef.current!.destroy(true);
    gameRef.current = null;
    EventBus.removeListener(GameEvent.gameVis);
    EventBus.removeListener(GameEvent.chatFocus);
    EventBus.removeListener(GameEvent.gameMenu);
    EventBus.removeListener(GameEvent.blur);
    EventBus.removeListener(CombatEvent.initPlayerHP);
    EventBus.removeListener(CombatEvent.updatePlayerHP);
    EventBus.removeListener(CombatEvent.initEnemyHP);
    EventBus.removeListener(CombatEvent.updateEnemyHP);
    EventBus.removeListener(CombatEvent.initPlayerMP);
    EventBus.removeListener(CombatEvent.updatePlayerMP);
    EventBus.removeListener(CombatEvent.initTurn);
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
    EventBus.removeListener(CombatEvent.turnEnded);
    EventBus.removeListener(CombatEvent.pauseTimer);
    setGameMenuVis(false);
    setInCombat(false);
    setGameState(GameState.default);
    setConnectionStatus(GameConnectionStatus.connected);
    isLoggingOutRef.current = false;
  }, [gameRef]);

  function replayGame() {
    // Grant permission and clean up together. Navigating to the same URL
    // first can race with cleanup because router updates may be deferred.
    if (isHistoryTraversal)
      setReplayEntryKey(location.key);
    cleanupGame();
  }

  const redirectToGameUrl = useCallback(( opsMask: string, gameType: GameType, sessionId?: string | null ) => {
    const ops = parseInt(opsMask, 2);
    navigate(getPathToGame(ops, gameType, sessionId), { replace: true });
    if ( gameRef.current )
      cleanupGame();
  }, [navigate, cleanupGame, gameRef]);

  function checkStartGame() : boolean {
    if ( !isGameURL )
      return false;
    // The existing instance can become visible on POP without running StartGame.
    if ( isHistoryRestore )
      return false;
    if ( gameURLParams === null )
      return false;
    if ( sessionExpired || auth.status === "loading" )
      return false;
    if ( offlineGameRestriction !== ErrorType.none )
      return false;
    if ( requiresLogin && !loggedIn )
      return false;
    if ( !loggedIn && gameURLParams.opsMask !== DEFAULT_OPS_MASK )
      return false;
    return true;
  }

  /* Only create the game once the URL is valid and the requested game type is
   * allowed, so redirects (bad params, coop while logged out) flip this from
   * false to true and the game gets (re)created with the corrected URL. */
  const canStartGame = checkStartGame();

  const accessTokenRef = useLatestRef(auth.accessToken);
  const fetchTicket = useCallback(async () => {
    const token = accessTokenRef.current;
    if (!token) {
      throw new Error("No authenticated session");
    }
    const { ticket } = await getWebSocketTicket(token);
    return ticket;
  }, [accessTokenRef]);

  useEffect(() =>
  {
    function isLoggingOut() { isLoggingOutRef.current = true }
    EventBus.addListener(GameEvent.logout, isLoggingOut);
    return () => { EventBus.removeListener(GameEvent.logout, isLoggingOut) };
  }, []);

  useEffect(() =>
  {
    EventBus.emit(GameEvent.gameVis, isGameURL);

      function preserveGame(): boolean
      {
        switch ( location.pathname )
        {
            case RoutePath.game:
            case RoutePath.friends:
            case RoutePath.profile:
            case RoutePath.howToPlay:
            case RoutePath.terms:
            case RoutePath.privacy:
                return true;
            default:
                if ( Boolean(matchPath(RoutePath.playerProfile, location.pathname)) )
                  return true;
                if ( Boolean(matchPath(RoutePath.howToPlay + RouteParam.howToPlaySection, location.pathname)) )
                  return true;
                return false;
        }
    }

    function navToValidGameUrl() {
      if (isOnline && !sessionId) {
        navigate(RoutePath.multiplayer, {replace: true});
        return ;
      }
      const validGameType = gameType && isValidGameType(gameType)
        ? gameType as GameType
        : GameType.SinglePlayer;

      const validOpsMask = opsMask && isValidOpsMaskStr(opsMask)
        ? opsMask
        : DEFAULT_OPS_MASK;

      redirectToGameUrl(validOpsMask, validGameType, sessionId);
    }

    // Expiration must also destroy games preserved on public pages.
    if ( gameRef.current && (sessionExpired || !preserveGame()) )
      cleanupGame();

    if ( !isGameURL || sessionExpired)
      return;

    if ( auth.status === "loading" )
      return;

    if ( isLoggingOutRef.current )
      return;

    // A POP may reveal a running game, but must never create a new one.
    // If another game is still running, restore it instead of destroying it.
    if (staleGameEntry)
    {
        const activeURL = gameRef.current?.registry.get(RegistryKey.gameURL) as GameURL | undefined;

        if (activeURL)
        {
            navigate(getPathToGame(parseInt(activeURL.opsMask, 2), activeURL.gameType, activeURL.sessionId), { replace: true });
            return;
        }

        // Let the offline restriction handler report a blocked game start.
        if (offlineGameRestriction === ErrorType.none)
        {
            navigate(loggedIn ? (isOnline ? RoutePath.multiplayer : RoutePath.mainMenu) : RoutePath.landingPage, { replace: true });
            return;
        }
    }

    if (offlineGameRestriction !== ErrorType.none)
    {
        // Do not start a game until the initial lobby snapshot confirms that
        // the authenticated user is not in a lobby.
        if ( offlineGameRestriction === ErrorType.gameStartCheckingLobby )
            return;

        // Back/forward or a manually edited URL must not destroy an active
        // online game. Restore its URL without calling cleanupGame().
        const activeGameURL = gameRef.current?.registry.get(RegistryKey.gameURL) as GameURL | undefined;
        if (loggedIn && activeGameURL?.gameType === GameType.OnlineCoop && activeGameURL.sessionId)
        {
            navigate(getPathToGame(parseInt(activeGameURL.opsMask, 2), activeGameURL.gameType, activeGameURL.sessionId), { replace: true });
            return;
        }

        if (loggedIn || auth.status === "error")
        {
            setError(offlineGameRestriction);
            navigate(RoutePath.mainMenu, { replace: true });
        }
        else
        {
            navigate(RoutePath.landingPage, { replace: true });
        }
        return;
    }

    if (!gameURLParams)
    {
        navToValidGameUrl();
        return;
    }

    if ( requiresLogin && !loggedIn ) {
      redirectToGameUrl(DEFAULT_OPS_MASK, GameType.SinglePlayer);
      return;
    }

    if ( !loggedIn && gameURLParams.opsMask !== DEFAULT_OPS_MASK ) {
      redirectToGameUrl(DEFAULT_OPS_MASK, GameType.SinglePlayer);
      return;
    }

    function toggleGameMenu() { setGameMenuVis(prev => !prev); }
    EventBus.addListener(GameEvent.gameMenu, toggleGameMenu);

    function blur() { setGameMenuVis(true); }
    EventBus.addListener(GameEvent.blur, blur);

    function cleanup() {
      EventBus.removeListener(GameEvent.gameMenu, toggleGameMenu);
      EventBus.removeListener(GameEvent.blur, blur);
    }

    return () => cleanup();
  },
  // gameState is in the dependency list because cleanupGame() removes all
  // listeners for these events and resets gameState, so this forces
  // re-registration when a new game starts from the Game Over screen
  [location.pathname, isGameURL, gameState, gameType, requiresLogin, loggedIn, auth.status, sessionExpired, opsMask, gameURLParams, redirectToGameUrl, cleanupGame, gameRef, offlineGameRestriction, setError, navigate, isOnline, sessionId, staleGameEntry]);

  useEffect(() => {
    function updateInCombat( inCombat: boolean ) { setInCombat(inCombat); }
    EventBus.addListener(GameEvent.inCombat, updateInCombat);

    function updateConnectionStatus( status: GameConnectionStatus ) { setConnectionStatus(status); }
    EventBus.addListener(GameEvent.connection, updateConnectionStatus);

    function updateGameState( state: GameState ) { setGameState(state); }
    EventBus.addListener(GameEvent.gameState, updateGameState);

    function cleanup() {
      EventBus.removeListener(GameEvent.inCombat, updateInCombat);
      EventBus.removeListener(GameEvent.connection, updateConnectionStatus);
      EventBus.removeListener(GameEvent.gameState, updateGameState);
    }
    return () => cleanup();
  }, []);

  if ( isGameURL && !staleGameEntry && gameState !== GameState.default )
    return <GameOver loggedIn={loggedIn} isOnline={isOnline} gameResult={gameState} onReplay={replayGame} />;

  return (
    <>
      <div className={`${styles.gameWrapper} ${ isGameURL ? "" : styles.hidden }`}>
        <GameBackground inCombat={inCombat} />
        <Game
          currentActiveScene={currentActiveScene}
          gameRef={gameRef}
          canStartGame={canStartGame}
          gameURL={gameURLParams}
          fetchTicket={fetchTicket}
          cleanupGame={cleanupGame}
        />
        <CombatUI inCombat={inCombat} />
        {/* TODO: level indicator for online co-op */}
        { isGameURL && !inCombat && !isOnline && <LevelIndicator /> }
        <GameUI gameMenuVis={gameMenuVis} loggedIn={loggedIn} />
        { isOnline && isGameURL && <ConnectionOverlay status={connectionStatus} /> }
      </div>
    </>
  );
}
