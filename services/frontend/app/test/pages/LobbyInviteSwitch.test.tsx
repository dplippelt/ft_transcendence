import { act, StrictMode, useEffect, useRef, useState, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HistoryTraversalProvider } from "../../src/contexts/HistoryTraversalContext";
import Lobby from "../../src/pages/Multiplayer/Lobby";
import LobbyInviteNotifications from "../../src/components/LobbyInviteNotifications";
import { ErrorType } from "../../src/utils/errors";
import { RoutePath } from "../../src/utils/utils";

type Member = { role: string; user: { id: number; username: string } };
type FakeLobby = { id: number; name: string; in_game: boolean; members: Member[] };
type FakeLobbies = Record<string, FakeLobby>;

const ALICE: Member = { role: "guest", user: { id: 1, username: "alice" } };

// The real LobbiesContext needs the API and WebSocket. This fake keeps the
// parts the invitation switch touches in React state, so the flag, the
// membership update and the navigation are rendered in their real order.
const fake = vi.hoisted(() => ({
    Context: null as unknown as React.Context<unknown>,
    releaseSwitch: null as (() => void) | null,
}));

// A real context, so consumers re-render when the fake's state changes.
vi.mock("../../src/contexts/LobbiesContext", async () => {
    const { createContext, useContext } = await import("react");
    fake.Context = createContext<unknown>(null);
    return { useLobbies: () => useContext(fake.Context) };
});
vi.mock("../../src/contexts/AuthContext", () => ({
    useCurrentUser: () => ({ id: 1, username: "alice" }),
    useAuth: () => ({ auth: { status: "authenticated" } }),
}));
vi.mock("../../src/contexts/ErrorContext", () => ({ useError: () => ({ error: ErrorType.none, setError: vi.fn() }) }));
vi.mock("../../src/contexts/OperatorContext", () => ({ useOperators: () => ({ operators: 3 }) }));
vi.mock("../../src/components/Background", () => ({ default: () => null }));
vi.mock("../../src/components/Page", () => ({ default: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("../../src/components/PageTitle", () => ({ MenuTitle: ({ title }: { title: string }) => <h1>{title}</h1> }));
vi.mock("../../src/components/SideBar", () => ({ default: () => null }));
vi.mock("../../src/components/ButtonContainers", () => ({ BottomButtons: ({ children }: { children: ReactNode }) => <div>{children}</div> }));
vi.mock("../../src/components/Buttons", () => ({
    BottomButton: ({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) => <button onClick={onClick} disabled={disabled}>{label}</button>,
    MossButton: ({ label, onClick, disabled }: { label: string; onClick?: () => void; disabled?: boolean }) => <button onClick={onClick} disabled={disabled}>{label}</button>,
}));
vi.mock("../../src/components/Avatar", () => ({ default: () => null }));
vi.mock("../../src/components/Chat/ChatHistory", () => ({ LobbyChatHistory: () => null }));
vi.mock("../../src/components/Chat/ChatBox", () => ({ LobbyChatBox: () => null }));
vi.mock("../../src/pages/Multiplayer/LobbyInviteFriendPopup", () => ({ default: () => null }));
vi.mock("../../src/components/Popup", () => ({ default: () => null }));
vi.mock("../../src/components/ErrorPopup", () => ({ default: () => null }));
vi.mock("../../src/components/ErrorText", () => ({ default: () => null }));
// The production useBack reads BrowserRouter's window.history.state.idx.
// MemoryRouter has its own stack; exercise the same navigate(-1) behavior.
vi.mock("../../src/hooks/useBack", async () => {
    const { useNavigate } = await import("react-router-dom");
    return { default: function useBackMock() { const navigate = useNavigate(); return () => navigate(-1); } };
});

function withoutAlice(lobby: FakeLobby): FakeLobby
{
    return { ...lobby, members: lobby.members.filter(m => m.user.id !== ALICE.user.id) };
}

function FakeLobbiesProvider({ children }: { children: ReactNode })
{
    const [lobbies, setLobbies] = useState<FakeLobbies>({
        "7": { id: 7, name: "Old", in_game: false, members: [{ role: "host", user: { id: 2, username: "bob" } }, ALICE] },
        "8": { id: 8, name: "New", in_game: false, members: [{ role: "host", user: { id: 3, username: "charlie" } }] },
    });
    const [invites, setInvites] = useState([{
        lobby_id: 8, invitation_id: "inv-8", lobby_name: "New", inviter: { id: 3, username: "charlie" },
    }]);
    const [lobbySwitchPending, setLobbySwitchPending] = useState(false);
    const lobbiesRef = useRef(lobbies);
    useEffect(() => { lobbiesRef.current = lobbies; }, [lobbies]);

    const value = {
        lobbies,
        lobbyListStatus: "ready",
        currentLobby: Object.values(lobbies).find(l => l.members.some(m => m.user.id === ALICE.user.id)),
        lobbyInvites: invites,
        lobbySwitchPending,
        setLobbySwitchPending,
        loadLobby: async (id: string) => lobbiesRef.current[id],
        joinLobby: vi.fn(),
        leaveLobby: vi.fn(),
        closeLobby: vi.fn(),
        dismissLobbyInvite: () => setInvites([]),
        switchToInvitedLobby: async (id: string) =>
        {
            // The backend broadcasts the old lobby's membership update
            // before it returns the switch response.
            setLobbies(previous => ({ ...previous, "7": withoutAlice(previous["7"]) }));
            await new Promise<void>(resolve => { fake.releaseSwitch = resolve; });
            setLobbies(previous => ({ ...previous, [id]: { ...previous[id], members: [...previous[id].members, ALICE] } }));
            setInvites([]);
            return lobbiesRef.current[id];
        },
    };
    return <fake.Context.Provider value={value}>{children}</fake.Context.Provider>;
}

describe("Accepting a lobby invitation from a lobby page", () => {
    const browser = RoutePath.mpBrowser;
    const oldLobby = `${RoutePath.mpLobby}/7`;
    const newLobby = `${RoutePath.mpLobby}/8`;
    let root: Root;
    let container: HTMLDivElement;
    let location: string;
    let navigate: ReturnType<typeof useNavigate>;

    function Capture()
    {
        const path = useLocation();
        const go = useNavigate();
        useEffect(() => { location = path.pathname; navigate = go; }, [path, go]);
        return null;
    }

    function button(label: string)
    {
        const found = Array.from(container.querySelectorAll("button")).find(b => b.textContent === label);
        expect(found, `button "${label}"`).toBeDefined();
        return found!;
    }

    beforeEach(async () => {
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        fake.releaseSwitch = null;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await act(async () => root.render(
            <StrictMode>
                <MemoryRouter initialEntries={[browser]}>
                    <HistoryTraversalProvider>
                        <FakeLobbiesProvider>
                            <Capture />
                            <Routes>
                                <Route path={`${RoutePath.mpLobby}/:lobbyID`} element={<Lobby />} />
                                <Route path="*" element={null} />
                            </Routes>
                            <LobbyInviteNotifications />
                        </FakeLobbiesProvider>
                    </HistoryTraversalProvider>
                </MemoryRouter>
            </StrictMode>,
        ));
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
    });

    it("replaces the old lobby entry even when its membership update arrives first", async () => {
        await act(async () => navigate(oldLobby));
        expect(location).toBe(oldLobby);
        expect(container.textContent).toContain("Leave lobby");

        // Already in a lobby: Join asks for confirmation first.
        await act(async () => button("Join").click());
        await act(async () => button("Leave & join").click());

        // The membership update has rendered, the switch response hasn't arrived.
        expect(fake.releaseSwitch).not.toBeNull();
        expect(location).toBe(oldLobby);

        await act(async () => fake.releaseSwitch!());
        // Let a redirect from the old Lobby page, if any, finish.
        await act(async () => {});
        expect(location).toBe(newLobby);

        // The old lobby entry was replaced, not left behind.
        await act(async () => navigate(-1));
        expect(location).toBe(browser);
    });
});
