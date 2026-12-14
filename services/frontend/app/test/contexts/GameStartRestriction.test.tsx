import { act, StrictMode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryTraversalProvider } from "../../src/contexts/HistoryTraversalContext";
import { EventBus } from "../../src/game/EventBus";
import { ActiveGameContext } from "../../src/contexts/ActiveGameContext";
import PhaserGame from "../../src/pages/PhaserGame/PhaserGame";
import MainMenu from "../../src/pages/MainMenu/MainMenu";
import MultiGameLauncher from "../../src/components/MultiGameLauncher";
import LobbyInviteNotifications from "../../src/components/LobbyInviteNotifications";
import { ApiError } from "../../src/api/http";
import type { LobbyInvite } from "../../src/contexts/LobbiesContext";
import { ErrorType } from "../../src/utils/errors";
import { DEFAULT_OPS_MASK, GameEvent, GameState, GameType, getPathToGame, RegistryKey, type GameURL } from "../../src/utils/utils";

const mocks = vi.hoisted(() => ({
    auth: {
        status: "authenticated",
        accessToken: "token" as string | null,
        user: { id: 1, username: "alice" as string | null } as { id: number; username: string | null } | null,
    },
    sessionExpired: false,
    currentLobby: undefined as { id: number; in_game: boolean; name?: string } | undefined,
    lobbyInvites: [] as LobbyInvite[],
    switchToInvitedLobby: vi.fn(),
    dismissLobbyInvite: vi.fn(),
    lobbyListStatus: "ready",
    startedMultiGame: null as { lobbyId: string; gameSessionId: string } | null,
    start: vi.fn(),
    destroy: vi.fn(),
    setError: vi.fn(),
    refreshLobbies: vi.fn(),
    saveOperators: vi.fn(),
    clearStartedMultiGame: vi.fn(),
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => ({ auth: mocks.auth, sessionExpired: mocks.sessionExpired, logout: vi.fn() }),
}));
vi.mock("../../src/contexts/LobbiesContext", () => ({
    useLobbies: () => ({
        currentLobby: mocks.currentLobby,
        lobbyInvites: mocks.lobbyInvites,
        switchToInvitedLobby: mocks.switchToInvitedLobby,
        dismissLobbyInvite: mocks.dismissLobbyInvite,
        lobbyListStatus: mocks.lobbyListStatus,
        startedMultiGame: mocks.startedMultiGame,
        refreshLobbies: mocks.refreshLobbies,
        clearStartedMultiGame: mocks.clearStartedMultiGame,
    }),
}));
vi.mock("../../src/contexts/ErrorContext", () => ({
    useError: () => ({ error: ErrorType.none, setError: mocks.setError }),
}));
vi.mock("../../src/contexts/FriendsContext", () => ({
    useFriends: () => ({ incomingRequests: [] }),
}));
vi.mock("../../src/contexts/OperatorContext", () => ({
    useOperators: () => ({ operators: 3, saveOperators: mocks.saveOperators }),
}));
vi.mock("../../src/hooks/useSessionCleanup", () => ({ default: () => vi.fn() }));
vi.mock("../../src/game/main", () => ({ default: mocks.start }));
vi.mock("../../src/game/EventBus", () => ({
    emitWhenReady: vi.fn(() => vi.fn()),
    emitEveryFrame: vi.fn(() => vi.fn()),
    EventBus: {
        emit: vi.fn(),
        on: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
    },
}));
vi.mock("../../src/components/Game/GameUI", () => ({ default: () => null }));
vi.mock("../../src/components/Game/CombatUI", () => ({ default: () => null }));
vi.mock("../../src/components/Game/GameBackground", () => ({ default: () => null }));
vi.mock("../../src/components/Background", () => ({ default: () => null }));
vi.mock("../../src/components/Page", () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../src/components/PageTitle", () => ({
    AppTitle: () => <h1>Menu</h1>,
    MenuTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("../../src/components/SideBar", () => ({ default: () => null }));
vi.mock("../../src/components/Popup", () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../src/components/OperatorSettings", () => ({ default: () => null }));
vi.mock("../../src/components/ErrorText", () => ({
    default: ({ error }: { error: ErrorType }) => <div data-error={error} />,
}));
vi.mock("../../src/components/ErrorPopup", () => ({ default: () => null }));
vi.mock("../../src/components/ButtonContainers", () => ({
    MenuButtons: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
    PopupButtons: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../src/components/Buttons", () => {
    const Button = ({ label, onClick }: { label: string; onClick: () => void }) =>
        <button onClick={onClick}>{label}</button>;
    return { MenuButton: Button, MossButton: Button };
});

describe("Single-player start restriction", () =>
{
    const ops = parseInt(DEFAULT_OPS_MASK, 2);
    const singlePlayer = getPathToGame(ops, GameType.SinglePlayer);
    const online = getPathToGame(ops, GameType.OnlineCoop, "123");
    const localCoop = getPathToGame(ops, GameType.LocalCoop);
    let root: Root;
    let container: HTMLDivElement;
    let gameRef: React.RefObject<Phaser.Game | null>;
    let location: string;
    let navigate: ReturnType<typeof useNavigate>;

    function Capture()
    {
        const path = useLocation();
        const go = useNavigate();
        useEffect(() => {
            location = path.pathname + path.search;
            navigate = go;
        }, [path, go]);
        return null;
    }

    function hasActiveGame(type?: GameType)
    {
        return gameRef.current !== null &&
            (type === undefined || gameRef.current.registry.get(RegistryKey.gameURL)?.gameType === type);
    }

    async function render(initialPath = "/main-menu", launcher = false)
    {
        await act(async () => root.render(
            <StrictMode>
                <ActiveGameContext.Provider value={hasActiveGame}>
                    <MemoryRouter initialEntries={[initialPath]}>
                      <HistoryTraversalProvider>
                        <Capture />
                        <PhaserGame gameRef={gameRef} />
                        {launcher && <MultiGameLauncher />}
                        <LobbyInviteNotifications />
                        <Routes>
                            <Route path="/main-menu" element={<MainMenu />} />
                            <Route path="*" element={null} />
                        </Routes>
                      </HistoryTraversalProvider>
                    </MemoryRouter>
                </ActiveGameContext.Provider>
            </StrictMode>,
        ));
    }

    async function click(label: string)
    {
        const button = Array.from(container.querySelectorAll("button")).find(b => b.textContent === label);
        expect(button).toBeDefined();
        await act(async () => button!.click());
    }

    beforeEach(() =>
    {
        vi.resetAllMocks();
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        mocks.auth = { status: "authenticated", accessToken: "token", user: { id: 1, username: "alice" } };
        mocks.sessionExpired = false;
        mocks.lobbyListStatus = "ready";
        mocks.currentLobby = undefined;
        mocks.lobbyInvites = [];
        mocks.switchToInvitedLobby.mockResolvedValue(undefined);
        mocks.startedMultiGame = null;
        mocks.refreshLobbies.mockResolvedValue(undefined);
        mocks.start.mockImplementation((_parent: string, options: { gameURL: GameURL }) => ({
            registry: { get: () => options.gameURL },
            destroy: mocks.destroy,
        }));
        mocks.clearStartedMultiGame.mockImplementation(() => { mocks.startedMultiGame = null; });
        gameRef = { current: null };
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () =>
    {
        await act(async () => root.unmount());
        container.remove();
        vi.unstubAllGlobals();
    });

    it("allows a guest to start without a lobby snapshot", async () =>
    {
        mocks.auth = { status: "unauthenticated", accessToken: null, user: null };
        mocks.lobbyListStatus = "loading";
        await render(singlePlayer);
        expect(mocks.start).toHaveBeenCalledTimes(1);
        expect(location).toBe(singlePlayer);
    });

    it("allows an authenticated player with a confirmed empty membership", async () =>
    {
        await render(singlePlayer);
        expect(mocks.start).toHaveBeenCalledTimes(1);
    });

    it.each([false, true])("blocks direct single-player access for a lobby member (in_game=%s)", async inGame =>
    {
        mocks.currentLobby = { id: 7, in_game: inGame };
        await render(singlePlayer);
        expect(mocks.start).not.toHaveBeenCalled();
        expect(mocks.setError).toHaveBeenCalledWith(ErrorType.singlePlayerBlockedByMultiplayer);
        expect(location).toBe("/main-menu");
    });

    it("does not bypass lobby membership by entering an invalid game URL", async () =>
    {
        mocks.currentLobby = { id: 7, in_game: false };
        await render("/game?type=invalid");
        expect(mocks.start).not.toHaveBeenCalled();
        expect(location).toBe("/main-menu");
    });

    it("waits for authentication and a fresh lobby snapshot before starting", async () =>
    {
        mocks.auth.status = "loading";
        mocks.lobbyListStatus = "loading";
        await render(singlePlayer);
        expect(mocks.start).not.toHaveBeenCalled();
        mocks.auth.status = "authenticated";
        await render();
        expect(mocks.start).not.toHaveBeenCalled();
        mocks.lobbyListStatus = "ready";
        await render();
        expect(mocks.start).toHaveBeenCalledTimes(1);
        expect(location).toBe(singlePlayer);
    });

    it("waits for the initial snapshot and blocks if membership is discovered", async () =>
    {
        mocks.lobbyListStatus = "loading";
        await render(singlePlayer);
        expect(mocks.start).not.toHaveBeenCalled();
        mocks.lobbyListStatus = "ready";
        mocks.currentLobby = { id: 7, in_game: false };
        await render();
        expect(mocks.start).not.toHaveBeenCalled();
        expect(location).toBe("/main-menu");
    });

    it("blocks on a lobby snapshot error and retries from the main menu", async () =>
    {
        mocks.lobbyListStatus = "error";
        await render(singlePlayer);
        expect(mocks.start).not.toHaveBeenCalled();
        expect(location).toBe("/main-menu");
        expect(mocks.setError).toHaveBeenCalledWith(ErrorType.gameStartLobbyUnavailable);
        await click("New game");
        expect(mocks.refreshLobbies).toHaveBeenCalledTimes(1);
        expect(container.textContent).not.toContain("Start");
        mocks.lobbyListStatus = "ready";
        await render();
        await click("New game");
        await click("Start");
        expect(mocks.start).toHaveBeenCalledTimes(1);
    });

    it("does not treat a failed auth restoration as a guest session", async () =>
    {
        mocks.auth.status = "error";
        await render(singlePlayer);
        expect(mocks.start).not.toHaveBeenCalled();
        expect(location).toBe("/main-menu");
    });

    it("blocks the menu button when the user belongs to a waiting lobby", async () =>
    {
        mocks.currentLobby = { id: 7, in_game: false };
        await render();
        await click("New game");
        expect(container.textContent).not.toContain("Start");
        expect(mocks.setError).toHaveBeenCalledWith(ErrorType.singlePlayerBlockedByMultiplayer);
    });

    it("rechecks membership before confirming an already-open operator popup", async () =>
    {
        await render();
        await click("New game");
        mocks.currentLobby = { id: 7, in_game: false };
        await render();
        await click("Start");
        expect(mocks.saveOperators).not.toHaveBeenCalled();
        expect(mocks.start).not.toHaveBeenCalled();
        expect(container.querySelector("[data-error]")?.getAttribute("data-error"))
            .toBe(String(ErrorType.singlePlayerBlockedByMultiplayer));
    });

    it("returns to the active online game without destroying it", async () =>
    {
        // An active browser game is sufficient even before the lobby list loads.
        mocks.lobbyListStatus = "loading";
        await render(online);
        const runningGame = gameRef.current;
        expect(mocks.start).toHaveBeenCalledTimes(1);
        await act(async () => navigate(singlePlayer));
        expect(location).toBe(online);
        expect(gameRef.current).toBe(runningGame);
        expect(mocks.destroy).not.toHaveBeenCalled();
        expect(mocks.start).toHaveBeenCalledTimes(1);
    });

    it("does not start single-player while an online launch is queued", async () =>
    {
        mocks.startedMultiGame = { lobbyId: "7", gameSessionId: "123" };
        await render(singlePlayer);
        expect(mocks.start).not.toHaveBeenCalled();
        expect(location).toBe("/main-menu");
    });

    it("leaves local co-op and online resume unchanged", async () =>
    {
        mocks.currentLobby = { id: 7, in_game: true };
        await render(localCoop);
        expect(mocks.start).toHaveBeenCalledTimes(1);
        await act(async () => navigate(online));
        expect(location).toBe(online);
        expect(mocks.start).toHaveBeenCalledTimes(2);
    });

    it.each(["single", "local", "online"])("does not restart a destroyed %s game on Forward", async kind =>
    {
        const path = kind === "single" ? singlePlayer : kind === "local" ? localCoop : online;
        await render();
        await act(async () => navigate(path));
        expect(mocks.start).toHaveBeenCalledTimes(1);
        await act(async () => navigate(-1));
        expect(gameRef.current).toBeNull();
        await act(async () => navigate(1));
        expect(mocks.start).toHaveBeenCalledTimes(1);
        expect(location).toBe(kind === "online" ? "/multiplayer" : "/main-menu");
    });

    it("does not restart the initial game entry on Back after exiting", async () =>
    {
        await render(singlePlayer);
        await act(async () => navigate("/main-menu"));
        expect(gameRef.current).toBeNull();
        await act(async () => navigate(-1));
        expect(mocks.start).toHaveBeenCalledTimes(1);
        expect(location).toBe("/main-menu");
    });

    it("resumes the same running game from browser history", async () =>
    {
        await render(singlePlayer);
        const runningGame = gameRef.current;
        await act(async () => navigate("/profile"));
        await act(async () => navigate(-1));
        expect(location).toBe(singlePlayer);
        expect(gameRef.current).toBe(runningGame);
        expect(mocks.start).toHaveBeenCalledTimes(1);
        expect(mocks.destroy).not.toHaveBeenCalled();
        await act(async () => navigate(1));
        expect(location).toBe("/profile");
        expect(gameRef.current).toBe(runningGame);
    });

    it.each([
        [GameState.won, "Play again"],
        [GameState.lost, "Try again"],
    ] as const)("allows explicit replay after returning to a %s game via history", async (result, label) =>
    {
        await render(singlePlayer);
        await act(async () => navigate("/profile"));
        await act(async () => navigate(-1));
        const stateListener = vi.mocked(EventBus.addListener).mock.calls.find(([event]) => event === GameEvent.gameState)?.[1];
        expect(stateListener).toBeDefined();
        await act(async () => { stateListener!(result); });
        await click(label);
        expect(location).toBe(singlePlayer);
        expect(mocks.start).toHaveBeenCalledTimes(2);
        expect(mocks.destroy).toHaveBeenCalledTimes(1);

        // The replay permission must not survive leaving and revisiting this entry.
        await act(async () => navigate("/main-menu"));
        expect(gameRef.current).toBeNull();
        await act(async () => navigate(-1));
        expect(location).toBe("/main-menu");
        expect(mocks.start).toHaveBeenCalledTimes(2);
    });

    it("does not destroy a newer running game when revisiting a different game URL", async () =>
    {
        await render(singlePlayer);
        await act(async () => navigate("/main-menu"));
        await act(async () => navigate(online));
        const runningGame = gameRef.current;
        // Profile preserves the new game. An older game URL is then reached
        // through a POP from a separate history entry (see below).
        await act(async () => navigate("/profile"));
        await act(async () => navigate(-3));
        expect(location).toBe(online);
        expect(gameRef.current).toBe(runningGame);
        expect(mocks.start).toHaveBeenCalledTimes(2);
        expect(mocks.destroy).toHaveBeenCalledTimes(1);
    });

    const invitation: LobbyInvite = {
        lobby_id: 8,
        invitation_id: "invite-8",
        lobby_name: "Bob's lobby",
        inviter: { id: 2, username: "bob", display_name: "Bob", avatar_url: null },
    };

    it("asks before leaving single-player and allows cancelling without touching the game", async () =>
    {
        mocks.lobbyInvites = [invitation];
        await render(singlePlayer);
        const runningGame = gameRef.current;

        await click("Join");
        expect(container.querySelector('[role="alertdialog"]')?.textContent)
            .toContain("will close your current single-player game");
        expect(mocks.switchToInvitedLobby).not.toHaveBeenCalled();
        await click("Cancel");

        expect(container.querySelector('[role="alertdialog"]')).toBeNull();
        expect(container.textContent).toContain("Lobby invitation");
        expect(mocks.switchToInvitedLobby).not.toHaveBeenCalled();
        expect(location).toBe(singlePlayer);
        expect(gameRef.current).toBe(runningGame);
        expect(mocks.destroy).not.toHaveBeenCalled();
    });

    it("waits for the invitation switch to succeed, even if membership arrives first", async () =>
    {
        mocks.lobbyInvites = [invitation];
        let resolve!: () => void;
        mocks.switchToInvitedLobby.mockReturnValue(new Promise<void>(r => { resolve = r; }));
        await render(singlePlayer);
        const runningGame = gameRef.current;

        await click("Join");
        await click("Leave & join");
        expect(mocks.switchToInvitedLobby).toHaveBeenCalledExactlyOnceWith("8", "invite-8", false);

        // A live lobby update may precede the HTTP response and navigation.
        mocks.currentLobby = { id: 8, name: invitation.lobby_name, in_game: false };
        await render();
        expect(location).toBe(singlePlayer);
        expect(gameRef.current).toBe(runningGame);
        expect(mocks.destroy).not.toHaveBeenCalled();
        expect(mocks.setError).not.toHaveBeenCalled();

        await act(async () => { resolve(); });
        expect(location).toBe("/multiplayer/lobby/8");
        expect(gameRef.current).toBeNull();
        expect(mocks.destroy).toHaveBeenCalledExactlyOnceWith(true);
        expect(mocks.start).toHaveBeenCalledTimes(1);
        expect(mocks.setError).not.toHaveBeenCalled();
    });

    it("keeps single-player running when the confirmed invitation is rejected", async () =>
    {
        mocks.lobbyInvites = [invitation];
        mocks.switchToInvitedLobby.mockRejectedValueOnce(new ApiError(409, "Full", "LOBBY_FULL"));
        await render(singlePlayer);
        const runningGame = gameRef.current;
        await click("Join");
        await click("Leave & join");

        expect(location).toBe(singlePlayer);
        expect(gameRef.current).toBe(runningGame);
        expect(mocks.destroy).not.toHaveBeenCalled();
        expect(container.querySelector("[data-error]")?.getAttribute("data-error"))
            .toBe(String(ErrorType.lobbyFull));
    });

    it("joins without an additional confirmation when there is no lobby or game", async () =>
    {
        mocks.lobbyInvites = [invitation];
        await render();
        await click("Join");
        expect(container.querySelector('[role="alertdialog"]')).toBeNull();
        expect(mocks.switchToInvitedLobby).toHaveBeenCalledExactlyOnceWith("8", "invite-8", false);
        expect(location).toBe("/multiplayer/lobby/8");
    });

    it("keeps the existing multiplayer lobby and game confirmation", async () =>
    {
        mocks.currentLobby = { id: 7, name: "Old lobby", in_game: true };
        mocks.lobbyInvites = [invitation];
        await render(online);
        await click("Join");

        const message = container.querySelector('[role="alertdialog"]')?.textContent;
        expect(message).toContain("will leave your current lobby (Old lobby)");
        expect(message).toContain("won't be able to resume it");
        expect(mocks.switchToInvitedLobby).not.toHaveBeenCalled();

        await click("Leave & join");
        expect(mocks.switchToInvitedLobby).toHaveBeenCalledExactlyOnceWith("8", "invite-8", true);
        expect(location).toBe("/multiplayer/lobby/8");
        expect(mocks.destroy).toHaveBeenCalledExactlyOnceWith(true);
    });

    it("requires separate consent for a server-discovered lobby when leaving single-player", async () =>
    {
        mocks.lobbyInvites = [invitation];
        mocks.switchToInvitedLobby.mockRejectedValueOnce(
            new ApiError(409, "Confirm", "LOBBY_SWITCH_CONFIRMATION_REQUIRED")
        );
        await render(singlePlayer);
        await click("Join");
        await click("Leave & join");

        expect(mocks.switchToInvitedLobby).toHaveBeenNthCalledWith(1, "8", "invite-8", false);
        expect(container.querySelector('[role="alertdialog"]')?.textContent)
            .toContain("will leave your current lobby");
        expect(gameRef.current).not.toBeNull();
        expect(mocks.destroy).not.toHaveBeenCalled();

        await click("Leave & join");
        expect(mocks.switchToInvitedLobby).toHaveBeenNthCalledWith(2, "8", "invite-8", true);
        expect(location).toBe("/multiplayer/lobby/8");
        expect(mocks.destroy).toHaveBeenCalledExactlyOnceWith(true);
    });

    it("warns about a game running behind the profile page", async () =>
    {
        mocks.lobbyInvites = [invitation];
        await render(singlePlayer);
        await act(async () => navigate("/profile"));
        const runningGame = gameRef.current;
        await click("Join");
        expect(container.querySelector('[role="alertdialog"]')?.textContent)
            .toContain("will close your current single-player game");
        await click("Cancel");
        expect(location).toBe("/profile");
        expect(gameRef.current).toBe(runningGame);
        expect(mocks.destroy).not.toHaveBeenCalled();
    });

    it("asks before closing local co-op for an invitation as well", async () =>
    {
        mocks.lobbyInvites = [invitation];
        await render(localCoop);
        await click("Join");
        expect(container.querySelector('[role="alertdialog"]')?.textContent)
            .toContain("will close your current local co-op game");
        expect(mocks.switchToInvitedLobby).not.toHaveBeenCalled();
        await click("Leave & join");
        expect(location).toBe("/multiplayer/lobby/8");
        expect(mocks.destroy).toHaveBeenCalledExactlyOnceWith(true);
    });

    it("does not consume a stale multiplayer launch after logout", async () =>
    {
        mocks.auth = { status: "unauthenticated", accessToken: null, user: null };
        mocks.startedMultiGame = { lobbyId: "7", gameSessionId: "123" };
        await render("/", true);
        expect(mocks.clearStartedMultiGame).toHaveBeenCalled();
        expect(mocks.start).not.toHaveBeenCalled();
        expect(location).toBe("/");
    });
});
