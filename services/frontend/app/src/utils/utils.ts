export enum MobilePosition
{
	top = "mobileTop",
	bottom = "mobileBottom",
}

export enum MobileView
{
	friends,
	chat,
}

export enum AvatarSize
{
	smaller,
	small,
	medium,
	large,
}

export enum PopupType
{
	none,
    addFriend,
    removeFriend,
    inviteFriend,
    editAvatar,
    editUsername,
    editDisplayName,
    editPassword,
    twoFactor,
    deleteAccount,
    createLobby,
    operatorSelection,
    friendRequests,
}

export enum SortBy
{
	name,
	nameRev,
	players,
	playersRev,
	noSort,
}

export enum JoinStatus
{
	ok,
	pending,
	failed,
}

export enum RoutePath
{
	landingPage = "/",
    auth = "/auth",
    googleCallback = "/auth/google/callback",
	completeProfile = "/complete-profile",
	mainMenu = "/main-menu",
	multiplayer = "/multiplayer",
	mpLobby = "/multiplayer/lobby",
	mpBrowser = "/multiplayer/browser",
	friends = "/friends",
	profile = "/profile",
	playerProfile = "/profile/:username",
	howToPlay = "/how-to-play",
	settings = "/settings",
	game = "/game",
	gameOver = "/game-over",
	privacy = "/privacy",
	terms = "/terms",
}

export enum RouteParamKey
{
	mode = "mode",
	ops = "ops",
	type = "type",
    session = "session",
}

export enum RouteParamValue
{
	login = "login",
	signup = "signup",
	singlePlayer = "sp",
	localCoop = "coop",
    onlineCoop = "online"
}

export enum RouteParam
{
	lobbyID = "/:lobbyID",
	howToPlaySection = "/:topic",
}

export enum GameEvent
{
	gameMenu = "game-menu",
	gameMenuVis = "game-menu-visibility",
	gameVis = "game-visibility",
	chatFocus = "chat-focused",
	gameState = "game-state",
	inCombat = "in-combat",
  logout = "logout",
	pause = "pause",
	blur = "blur",
	levelInfo = "level-info",
	getLevelInfo = "get-level-info",
	connection = "game-connection",
}

export enum CombatEvent
{
	initPlayerHP = "init-player-hp",
	updatePlayerHP = "update-player-hp",
	initEnemyHP = "init-enemy-hp",
	updateEnemyHP = "update-enemy-hp",
	initPlayerMP = "init-player-mp",
	updatePlayerMP = "update-player-mp",
	initTargetNumbers = "init-target-numbers",
	updateTargetNumbers = "update-target-numbers",
	initTurn = "init-turn",
	pauseTimer = "pause-timer",
	attack = "attack",
	draw = "draw",
	completeFillHand = "complete-fill-hand",
	turnEnded = "turn-ended",
	getTurnTimerState = "turn-timer-state",
	getInitPlayerHp = "get-init-player-hp",
	getInitPlayerMp = "get-init-player-mp",
	getInitEnemyHp = "get-init-enemy-hp",
	getInitTargetNumbers = "get-init-target-numbers",
	getCurrPlayerHp = "get-curr-player-hp",
	getCurrPlayerMp = "get-curr-player-mp",
	getCurrEnemyHp = "get-curr-enemy-hp",
	getCurrTargetNumbers = "get-curr-target-numbers",
}

export enum GameState
{
	default = "default",
	won = "won",
	lost = "lost",
}

export enum GameType {
  SinglePlayer = "sp",
  LocalCoop = "coop",
  OnlineCoop = "online",
}

export enum GameConnectionStatus {
    connected = "connected",
    connecting = "connecting",
    disconnected = "disconnected",
}

export enum RegistryKey {
  gameURL = "gameURL",
  fetchTicket = "fetchTicket",
}

export const DRAFT_STORAGE_PREFIX = "draft:";
const FRIEND_DRAFT = "friend:"
const LOBBY_DRAFT = "lobby:";

export function getFriendDraftKey( userID: string, activeFriendID: string ) : string
{
	return DRAFT_STORAGE_PREFIX + FRIEND_DRAFT + userID + ":" + activeFriendID;
}

export function getLobbyDraftKey( userID: string, lobbyID: string ) : string
{
	return DRAFT_STORAGE_PREFIX + LOBBY_DRAFT + userID + ":" + lobbyID;
}

// Shared username/display_name fallback chain -- used anywhere a user needs
// to be shown as a single display string, so the precedence (and fallback
// text) can't silently drift between call sites.
export function getDisplayName( user: { username: string | null; display_name: string | null }, fallback = "Unknown" ) : string
{
	return user.username ?? user.display_name ?? fallback;
}

export function buildRoute( path: RoutePath, params: Partial<Record<RouteParamKey, string>> ) : string
{
	const query = new URLSearchParams(params as Record<string, string>).toString();
	const fullPath = query ? `${path}?${query}` : path;
	return fullPath;
}

export enum OperatorBit
{
	none = 0,
	plus = 1 << 0,
	minus = 1 << 1,
	multiply = 1 << 2,
	modulo = 1 << 3,
	divide = 1 << 4,
}

type Bit = "0" | "1";
type OpsMaskStr = `${Bit}${Bit}${Bit}${Bit}${Bit}`;

export const DEFAULT_OPS_MASK = (OperatorBit.plus | OperatorBit.minus).toString(2).padStart(5, "0");

export function isValidOpsMaskStr( value: string ) : value is OpsMaskStr
{
	return /^[01]{5}$/.test(value) && parseInt(value, 2) > 0;
}

export function getOperatorsMask( ops: number ) : string
{
	return ops.toString(2).padStart(5, "0");
}

export function requiresGameLogin( gameType: string | null ) : boolean
{
    return gameType === RouteParamValue.localCoop
        || gameType === RouteParamValue.onlineCoop;
}

export function isValidGameType( gameType: string ) : boolean
{
	switch (gameType)
	{
		case RouteParamValue.singlePlayer:
			return true;
		case RouteParamValue.localCoop:
			return true;
        case RouteParamValue.onlineCoop:
            return true;
		default:
			return false;
	}
}

// Offline games only: online games take their operators from the host, on the server.
export function getPathToGame( ops: number, type: GameType.SinglePlayer | GameType.LocalCoop ) : string
{
	return buildRoute(RoutePath.game, {
		[RouteParamKey.ops]: getOperatorsMask(ops),
		[RouteParamKey.type]: type,
	});
}

export function getPathToOnlineGame( sessionId: string ) : string
{
	return buildRoute(RoutePath.game, {
		[RouteParamKey.type]: GameType.OnlineCoop,
		[RouteParamKey.session]: sessionId,
	});
}

export function getPathFromGameURL( gameURL: GameURL ) : string
{
	if (gameURL.gameType === GameType.OnlineCoop)
		return getPathToOnlineGame(gameURL.sessionId!);
	return getPathToGame(parseInt(gameURL.opsMask!, 2), gameURL.gameType);
}

export type GameURL =
{
  // null for online games: the server holds the host's operators.
  opsMask: string | null,
  gameType: GameType,
  sessionId: string | null;
}

export function parseGameURL(opsMask: string | null, gameType: string | null, sessionId: string | null) : GameURL | null
{
	if ( !gameType || !isValidGameType(gameType) )
		return null;

	if ( gameType === GameType.OnlineCoop )
	{
		if ( !sessionId )
			return null;
		return { opsMask: null, gameType: GameType.OnlineCoop, sessionId };
	}

	if ( !opsMask || !isValidOpsMaskStr(opsMask) )
		return null;

	return { opsMask, gameType: gameType as GameType, sessionId: null };
}
