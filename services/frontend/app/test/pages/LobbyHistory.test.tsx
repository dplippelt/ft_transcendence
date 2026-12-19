import { act, StrictMode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryTraversalProvider } from "../../src/contexts/HistoryTraversalContext";
import Lobby from "../../src/pages/Multiplayer/Lobby";
import { ApiError } from "../../src/api/http";
import { ErrorType } from "../../src/utils/errors";
import { RoutePath } from "../../src/utils/utils";

const mocks = vi.hoisted(() => ({
    lobbies: {} as Record<string, { id: number; in_game: boolean; members: { role: string; user: { id: number; username: string } }[] }>,
    lobbyListStatus: "ready" as "loading" | "ready" | "error",
    lobbySwitchPending: false,
    loadLobby: vi.fn(),
    joinLobby: vi.fn(),
    leaveLobby: vi.fn(),
    closeLobby: vi.fn(),
    setError: vi.fn(),
}));

vi.mock("../../src/contexts/AuthContext", () => ({ useCurrentUser: () => ({ id: 1, username: "alice" }) }));
vi.mock("../../src/contexts/ErrorContext", () => ({ useError: () => ({ error: ErrorType.none, setError: mocks.setError }) }));
vi.mock("../../src/contexts/LobbiesContext", () => ({ useLobbies: () => mocks }));
vi.mock("../../src/contexts/OperatorContext", () => ({ useOperators: () => ({ operators: 3 }) }));
vi.mock("../../src/components/Background", () => ({ default: () => null }));
vi.mock("../../src/components/Page", () => ({ default: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("../../src/components/PageTitle", () => ({ MenuTitle: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("../../src/components/SideBar", () => ({ default: () => null }));
vi.mock("../../src/components/ButtonContainers", () => ({ BottomButtons: ({ children }: { children: React.ReactNode }) => <div>{children}</div> }));
vi.mock("../../src/components/Buttons", () => ({ BottomButton: ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) => <button onClick={onClick} disabled={disabled}>{label}</button> }));
vi.mock("../../src/components/Avatar", () => ({ default: () => null }));
vi.mock("../../src/components/Chat/ChatHistory", () => ({ LobbyChatHistory: () => null }));
vi.mock("../../src/components/Chat/ChatBox", () => ({ LobbyChatBox: () => null }));
vi.mock("../../src/pages/Multiplayer/LobbyInviteFriendPopup", () => ({ default: () => null }));
vi.mock("../../src/components/Popup", () => ({ default: () => null }));
vi.mock("../../src/components/ErrorPopup", () => ({ default: () => null }));
// The production useBack reads BrowserRouter's window.history.state.idx.
// MemoryRouter has its own stack; exercise the same navigate(-1) behavior.
vi.mock("../../src/hooks/useBack", async () => {
    const { useNavigate } = await import("react-router-dom");
    return { default: () => { const navigate = useNavigate(); return () => navigate(-1); } };
});

describe("Lobby history navigation", () => {
    const browser = RoutePath.mpBrowser;
    const lobbyPath = `${RoutePath.mpLobby}/7`;
    let root: Root;
    let container: HTMLDivElement;
    let location: string;
    let navigate: ReturnType<typeof useNavigate>;

    function Capture() {
        const path = useLocation();
        const go = useNavigate();
        useEffect(() => { location = path.pathname; navigate = go; }, [path, go]);
        return null;
    }

    async function render(initialPath = browser) {
        await act(async () => root.render(
            <StrictMode>
                <MemoryRouter initialEntries={[initialPath]}>
                    <HistoryTraversalProvider>
                        <Capture />
                        <Routes>
                            <Route path={`${RoutePath.mpLobby}/:lobbyID`} element={<Lobby />} />
                            <Route path="*" element={null} />
                        </Routes>
                    </HistoryTraversalProvider>
                </MemoryRouter>
            </StrictMode>,
        ));
    }

    beforeEach(() => {
        vi.resetAllMocks();
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        mocks.lobbyListStatus = "ready";
        mocks.lobbySwitchPending = false;
        mocks.lobbies = {
            "7": { id: 7, in_game: false, members: [{ role: "host", user: { id: 2, username: "bob" } }] },
            "8": { id: 8, in_game: false, members: [{ role: "host", user: { id: 3, username: "charlie" } }] },
        };
        mocks.loadLobby.mockImplementation(async (id: string) => {
            const lobby = mocks.lobbies[id];
            if (!lobby)
                throw new ApiError(404, "Lobby not found", "LOBBY_NOT_FOUND");
            return lobby;
        });
        mocks.closeLobby.mockImplementation(async (id: string) => {
            delete mocks.lobbies[id];
        });
        mocks.joinLobby.mockImplementation(async (id: string) => {
            mocks.lobbies[id].members.push({ role: "guest", user: { id: 1, username: "alice" } });
            return mocks.lobbies[id];
        });
        mocks.leaveLobby.mockImplementation(async (id: string) => {
            mocks.lobbies[id].members = mocks.lobbies[id].members.filter(m => m.user.id !== 1);
        });
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
    });

    it("allows a direct lobby URL on initial load", async () => {
        await render(lobbyPath);
        expect(mocks.joinLobby).toHaveBeenCalledExactlyOnceWith("7");
        expect(location).toBe(lobbyPath);
    });

    it("does not rejoin after Leave then Forward, but allows an intentional join again", async () => {
        await render();
        await act(async () => navigate(lobbyPath));
        expect(mocks.joinLobby).toHaveBeenCalledExactlyOnceWith("7");
        const leave = Array.from(container.querySelectorAll("button")).find(b => b.textContent === "Leave lobby");
        expect(leave).toBeDefined();
        await act(async () => leave!.click());
        expect(location).toBe(browser);
        expect(mocks.leaveLobby).toHaveBeenCalledExactlyOnceWith("7");
        await act(async () => navigate(1));
        expect(location).toBe(browser);
        expect(mocks.joinLobby).toHaveBeenCalledTimes(1);
        await act(async () => navigate(lobbyPath));
        expect(location).toBe(lobbyPath);
        expect(mocks.joinLobby).toHaveBeenCalledTimes(2);
    });

    it("does not fetch or show an error for a closed lobby on Forward", async () => {
        await render(RoutePath.multiplayer);
        mocks.lobbies["7"].members = [{ role: "host", user: { id: 1, username: "alice" } }];
        await act(async () => navigate(lobbyPath));
        const close = Array.from(container.querySelectorAll("button")).find(b => b.textContent === "Close lobby");
        expect(close).toBeDefined();
        await act(async () => close!.click());
        expect(location).toBe(RoutePath.multiplayer);
        expect(mocks.closeLobby).toHaveBeenCalledExactlyOnceWith("7");
        expect(mocks.lobbies["7"]).toBeUndefined();
        mocks.loadLobby.mockClear();
        await act(async () => navigate(1));
        expect(location).toBe(browser);
        expect(mocks.loadLobby).not.toHaveBeenCalled();
        expect(mocks.joinLobby).not.toHaveBeenCalled();
        expect(mocks.setError).not.toHaveBeenCalled();
    });

    it("silently handles a not-found response on history traversal when the snapshot is unavailable", async () => {
        await render();
        await act(async () => navigate(lobbyPath));
        await act(async () => navigate(-1));
        delete mocks.lobbies["7"];
        mocks.lobbyListStatus = "loading";
        mocks.loadLobby.mockClear();
        await act(async () => navigate(1));
        expect(location).toBe(browser);
        expect(mocks.loadLobby).toHaveBeenCalledWith("7");
        expect(mocks.joinLobby).toHaveBeenCalledTimes(1);
        expect(mocks.setError).not.toHaveBeenCalled();
    });

    it("still shows not-found errors on intentional navigation", async () => {
        await render();
        delete mocks.lobbies["7"];
        await act(async () => navigate(lobbyPath));
        expect(location).toBe(browser);
        expect(mocks.loadLobby).toHaveBeenCalledWith("7");
        expect(mocks.joinLobby).not.toHaveBeenCalled();
        expect(mocks.setError).toHaveBeenCalledWith(ErrorType.lobbyDoesNotExist);
    });

    it("still reports unexpected load errors on history traversal", async () => {
        await render();
        await act(async () => navigate(lobbyPath));
        await act(async () => navigate(-1));
        mocks.loadLobby.mockImplementation(async () => { throw new Error("Network failure"); });
        await act(async () => navigate(1));
        expect(location).toBe(browser);
        expect(mocks.joinLobby).toHaveBeenCalledTimes(1);
        expect(mocks.setError).toHaveBeenCalledWith(ErrorType.unknown);
    });

    it("returns to an existing membership without joining again", async () => {
        await render();
        await act(async () => navigate(lobbyPath));
        await act(async () => navigate(-1));
        await act(async () => navigate(1));
        expect(location).toBe(lobbyPath);
        expect(mocks.joinLobby).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain("Leave lobby");
    });

    it("does not rejoin an old lobby when going Back from another lobby", async () => {
        await render();
        await act(async () => navigate(lobbyPath));
        // Model the completed server-side switch, with a stale old URL
        // in history from browsing away before accepting an invitation.
        await act(async () => navigate(RoutePath.friends));
        await mocks.leaveLobby("7");
        await mocks.joinLobby("8");
        await act(async () => navigate(`${RoutePath.mpLobby}/8`));
        await act(async () => navigate(-2));
        expect(location).toBe(browser);
        expect(mocks.joinLobby).toHaveBeenCalledTimes(2);
        expect(mocks.lobbies["8"].members.some(m => m.user.id === 1)).toBe(true);
    });

    it("does not go back while an invitation switch is pending, so the new lobby replaces the old entry", async () => {
        await render();
        await act(async () => navigate(lobbyPath));
        expect(location).toBe(lobbyPath);

        // Accepting an invitation to lobby 8: the old lobby's membership
        // update arrives before the switch response.
        mocks.lobbySwitchPending = true;
        mocks.lobbies["7"].members = mocks.lobbies["7"].members.filter(m => m.user.id !== 1);
        await render();
        expect(location).toBe(lobbyPath);

        // The switch response arrives: the invite card replaces the old entry.
        mocks.lobbies["8"].members.push({ role: "guest", user: { id: 1, username: "alice" } });
        mocks.lobbySwitchPending = false;
        await act(async () => navigate(`${RoutePath.mpLobby}/8`, { replace: true }));
        expect(location).toBe(`${RoutePath.mpLobby}/8`);

        await act(async () => navigate(-1));
        expect(location).toBe(browser);
    });

    it("goes back when removed from the lobby without a pending switch", async () => {
        await render();
        await act(async () => navigate(lobbyPath));
        mocks.lobbies["7"].members = mocks.lobbies["7"].members.filter(m => m.user.id !== 1);
        await render();
        expect(location).toBe(browser);
    });

    it("does not join a stale lobby even when its entry was the initial URL", async () => {
        await render(lobbyPath);
        await act(async () => navigate(RoutePath.friends));
        await mocks.leaveLobby("7");
        await act(async () => navigate(-1));
        expect(location).toBe(browser);
        expect(mocks.joinLobby).toHaveBeenCalledTimes(1);
    });
});
