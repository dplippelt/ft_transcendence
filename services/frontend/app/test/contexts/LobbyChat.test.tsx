// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import LobbiesProvider, { useLobbies } from "../../src/contexts/LobbiesContext";
import { LobbyChatHistory } from "../../src/components/Chat/ChatHistory";
import type { ILobbyMessageResponse, ILobbyResponse } from "../../src/api/lobbyApi";

const authMock = vi.hoisted(() => ({
    current: {
        auth: {
            status: "authenticated" as "authenticated" | "unauthenticated",
            accessToken: "token" as string | null,
            user: { id: 1, username: "alice" as string | null },
        },
    },
}));

const apiMock = vi.hoisted(() => ({
    getLobbies: vi.fn(),
    getLobbyGame: vi.fn(),
    getLobbyMessages: vi.fn(),
    sendLobbyMessage: vi.fn(),
}));

const websocketMock = vi.hoisted(() => ({
    messages: new Map<string, Set<(message: Record<string, unknown>) => void>>(),
    open: new Set<() => void>(),
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => authMock.current,
}));

vi.mock("../../src/api/lobbyApi", async (importOriginal) => ({
    ...await importOriginal<typeof import("../../src/api/lobbyApi")>(),
    getLobbies: apiMock.getLobbies,
    getLobbyGame: apiMock.getLobbyGame,
    getLobbyMessages: apiMock.getLobbyMessages,
    sendLobbyMessage: apiMock.sendLobbyMessage,
}));

// Keep the same function identities across renders, just like the real
// WebSocketProvider. New callbacks on each render make consumers' effects
// resubscribe and refetch indefinitely.
function subscribe(type: string, handler: (message: Record<string, unknown>) => void)
{
    const handlers = websocketMock.messages.get(type) ?? new Set();
    handlers.add(handler);
    websocketMock.messages.set(type, handlers);
    return () => { handlers.delete(handler); };
}

function subscribeOpen(handler: () => void)
{
    websocketMock.open.add(handler);
    return () => { websocketMock.open.delete(handler); };
}

vi.mock("../../src/contexts/WebSocketContext", () => ({
    useWebSocket: () => ({ subscribe, subscribeOpen }),
}));

const lobby: ILobbyResponse = {
    id: 7,
    name: "Test lobby",
    in_game: false,
    created_at: "2026-11-23T10:00:00Z",
    members: [
        {
            user: { id: 1, username: "alice", display_name: "Alice", avatar_url: null },
            role: "host",
            joined_at: "2026-11-23T10:00:00Z",
        },
        {
            user: { id: 2, username: "bob", display_name: "Bob", avatar_url: null },
            role: "guest",
            joined_at: "2026-11-23T10:00:00Z",
        },
    ],
};

function message(id: number, senderID = 1): ILobbyMessageResponse
{
    return {
        id,
        lobby_id: 7,
        sender: {
            id: senderID,
            username: senderID === 1 ? "alice" : "bob",
            display_name: senderID === 1 ? "Alice" : "Bob",
            avatar_url: null,
        },
        content: `message ${id}`,
        created_at: "2026-11-23T10:01:00Z",
    };
}

function deferred<T>()
{
    let resolve!: (value: T) => void;
    const promise = new Promise<T>(callback => { resolve = callback; });
    return { promise, resolve };
}

let context: ReturnType<typeof useLobbies>;
let root: Root;
let container: HTMLDivElement;

function Inspector()
{
    context = useLobbies();
    return null;
}

async function render(chatHistory = false)
{
    await act(async () =>
    {
        root.render(
            <LobbiesProvider>
                <Inspector/>
                {chatHistory &&
                    <MemoryRouter initialEntries={["/lobbies/7"]}>
                        <Routes>
                            <Route path="/lobbies/:lobbyID" element={<LobbyChatHistory/>}/>
                        </Routes>
                    </MemoryRouter>
                }
            </LobbiesProvider>
        );
    });
}

function receive(messageData: ILobbyMessageResponse)
{
    act(() =>
    {
        websocketMock.messages.get("lobby_message")?.forEach(handler =>
            handler({ type: "lobby_message", ...messageData })
        );
    });
}

describe("Lobby chat integration", () =>
{
    beforeEach(() =>
    {
        vi.clearAllMocks();
        websocketMock.messages.clear();
        websocketMock.open.clear();
        authMock.current.auth.status = "authenticated";
        authMock.current.auth.accessToken = "token";
        authMock.current.auth.user.username = "alice";
        apiMock.getLobbies.mockResolvedValue([lobby]);
        apiMock.getLobbyMessages.mockResolvedValue([]);
        apiMock.sendLobbyMessage.mockResolvedValue(message(1));
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () =>
    {
        await act(async () => { root.unmount(); });
        container.remove();
        vi.unstubAllGlobals();
    });

    it("reports an initial lobby-list failure as error rather than loading", async () => {
        apiMock.getLobbies.mockRejectedValueOnce(new Error("network unavailable"));
        await render();
        expect(context.lobbyListStatus).toBe("error");
    });

    it("ignores a stale failed refresh after a newer successful one", async () => {
        await render();
        let rejectOld!: (reason: Error) => void;
        apiMock.getLobbies.mockImplementationOnce(() => new Promise((_resolve, reject) => {
            rejectOld = reject;
        }));
        const previous = context.refreshLobbies().catch(() => {});
        await act(async () => { await context.refreshLobbies(); });
        expect(context.lobbyListStatus).toBe("ready");
        await act(async () => {
            rejectOld(new Error("old error"));
            await previous;
        });
        expect(context.lobbyListStatus).toBe("ready");
        expect(context.currentLobby?.id).toBe(lobby.id);
    });

    it("drops a stale failed refresh after logout and re-login", async () => {
        await render();
        let rejectOld!: (reason: Error) => void;
        apiMock.getLobbies.mockImplementationOnce(() => new Promise((_resolve, reject) => {
            rejectOld = reject;
        }));
        const previous = context.refreshLobbies().catch(() => {});
        authMock.current.auth.status = "unauthenticated";
        authMock.current.auth.accessToken = null;
        await render();
        authMock.current.auth.status = "authenticated";
        authMock.current.auth.accessToken = "new-token";
        await render();
        expect(context.lobbyListStatus).toBe("ready");
        await act(async () => {
            rejectOld(new Error("old error"));
            await previous;
        });
        expect(context.lobbyListStatus).toBe("ready");
    });

    it("waits for username setup before loading lobbies or subscribing", async () =>
    {
        authMock.current.auth.user.username = null;
        await render();
        await act(async () => { await context.refreshLobbies(); });

        expect(apiMock.getLobbies).not.toHaveBeenCalled();
        expect(websocketMock.messages.size).toBe(0);
        expect(websocketMock.open.size).toBe(0);

        authMock.current.auth.user.username = "alice";
        await render();

        expect(apiMock.getLobbies).toHaveBeenCalledTimes(1);
        expect(websocketMock.open.size).toBe(1);
        expect(context.lobbies["7"]).toBeDefined();
    });

    it("adds the sender's saved HTTP response and receives the other player's WebSocket message", async () =>
    {
        await render();
        await act(async () => { await context.sendLobbyChatMessage("7", "message 1"); });

        expect(apiMock.sendLobbyMessage).toHaveBeenCalledWith(7, "message 1", "token");
        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1]);

        receive(message(2, 2));
        receive(message(2, 2)); // Duplicate live notification.
        receive({ ...message(99), lobby_id: 10 }); // Another lobby.

        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1, 2]);
    });

    it("updates a lobby member's profile without losing existing chat history", async () =>
    {
        await render();
        await act(async () => { await context.sendLobbyChatMessage("7", "message 1"); });

        const updatedLobby: ILobbyResponse = {
            ...lobby,
            members: lobby.members.map(member =>
                member.role === "guest"
                    ? { ...member, user: { ...member.user, username: "new_bob", avatar_url: "/uploads/avatars/new.png" } }
                    : member
            ),
        };

        await act(async () =>
        {
            websocketMock.messages.get("lobby_updated")?.forEach(handler =>
                handler({ type: "lobby_updated", lobby: updatedLobby })
            );
        });

        expect(context.lobbies["7"].members.find(member => member.role === "guest")?.user.username).toBe("new_bob");
        expect(context.lobbies["7"].members.find(member => member.role === "guest")?.user.avatar_url)
            .toBe("/uploads/avatars/new.png");
        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1]);
    });

    it("merges a delayed history response with messages received while loading", async () =>
    {
        const pending = deferred<ILobbyMessageResponse[]>();
        apiMock.getLobbyMessages.mockReturnValueOnce(pending.promise);
        await render();

        let loading!: Promise<void>;
        await act(async () => { loading = context.loadLobbyMessages("7"); });
        receive(message(3, 2));

        await act(async () =>
        {
            pending.resolve([message(1), message(2, 2), message(3, 2)]);
            await loading;
        });

        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1, 2, 3]);
    });

    it("removes a deleted user's cached messages and ignores late history and live events", async () =>
    {
        await render();
        receive(message(1));
        receive(message(2, 2));

        const pending = deferred<ILobbyMessageResponse[]>();
        apiMock.getLobbyMessages.mockReturnValueOnce(pending.promise);
        let loading!: Promise<void>;
        await act(async () => { loading = context.loadLobbyMessages("7"); });
        await act(async () =>
        {
            websocketMock.messages.get("account_deleted")?.forEach(handler =>
                handler({ type: "account_deleted", user_id: 2 })
            );
        });
        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1]);

        receive(message(3, 2));
        receive(message(4));
        await act(async () =>
        {
            pending.resolve([message(1), message(2, 2)]);
            await loading;
        });
        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1, 4]);
    });

    it("removes deleted messages missed during a disconnect when history is refreshed", async () =>
    {
        await render();
        receive(message(1));
        receive(message(2, 2));
        apiMock.getLobbyMessages.mockResolvedValueOnce([message(1)]);

        await act(async () => { await context.loadLobbyMessages("7"); });
        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1]);
    });

    it("removes invitations from a deleted user and ignores late invitations from them", async () =>
    {
        await render();
        const invite = {
            type: "lobby_invite", lobby_id: 9, invitation_id: "invite-1",
            lobby_name: "Bob's lobby", inviter: lobby.members[1].user,
        };
        await act(async () =>
        {
            websocketMock.messages.get("lobby_invite")?.forEach(handler => handler(invite));
        });
        expect(context.lobbyInvites).toHaveLength(1);
        await act(async () =>
        {
            websocketMock.messages.get("account_deleted")?.forEach(handler =>
                handler({ type: "account_deleted", user_id: 2 })
            );
        });
        expect(context.lobbyInvites).toEqual([]);
        await act(async () =>
        {
            websocketMock.messages.get("lobby_invite")?.forEach(handler => handler(invite));
        });
        expect(context.lobbyInvites).toEqual([]);
    });

    it("drops an invitation when a refreshed lobby no longer contains its inviter", async () =>
    {
        await render();
        const invite = {
            type: "lobby_invite", lobby_id: 9, invitation_id: "invite-1",
            lobby_name: "Other lobby", inviter: lobby.members[1].user,
        };
        await act(async () =>
        {
            websocketMock.messages.get("lobby_invite")?.forEach(handler => handler(invite));
        });
        expect(context.lobbyInvites).toHaveLength(1);
        const remainingHost = {
            ...lobby.members[0],
            user: { ...lobby.members[0].user, id: 3, username: "charlie" },
        };
        apiMock.getLobbies.mockResolvedValueOnce([lobby, { ...lobby, id: 9, members: [remainingHost] }]);
        await act(async () => { await context.refreshLobbies(); });
        expect(context.lobbyInvites).toEqual([]);
    });

    it("loads history when the lobby chat mounts and after the shared WebSocket reconnects", async () =>
    {
        apiMock.getLobbyMessages
            .mockResolvedValueOnce([message(1)])
            .mockResolvedValueOnce([message(1), message(2, 2)]);

        await render(true);
        expect(apiMock.getLobbyMessages).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain("message 1");

        await act(async () =>
        {
            for (const handler of websocketMock.open)
                handler();
            await Promise.resolve();
        });

        expect(apiMock.getLobbyMessages).toHaveBeenCalledTimes(2);
        expect(context.getChatHistory("7")?.map(item => item.id)).toEqual([1, 2]);
        expect(container.textContent).toContain("message 2");
    });

    it("waits for the lobby to load before fetching chat history", async () =>
    {
        const pendingLobbies = deferred<ILobbyResponse[]>();
        apiMock.getLobbies.mockReturnValueOnce(pendingLobbies.promise);
        apiMock.getLobbyMessages.mockResolvedValueOnce([message(1)]);

        await render(true);
        expect(apiMock.getLobbyMessages).not.toHaveBeenCalled();

        await act(async () =>
        {
            pendingLobbies.resolve([lobby]);
            await pendingLobbies.promise;
        });

        expect(apiMock.getLobbyMessages).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain("message 1");
    });

    it("does not add a failed outgoing message", async () =>
    {
        await render();
        apiMock.sendLobbyMessage.mockRejectedValueOnce(new Error("offline"));

        let sendError: unknown;
        await act(async () =>
        {
            try
            {
                await context.sendLobbyChatMessage("7", "failed message");
            }
            catch (error)
            {
                sendError = error;
            }
        });

        expect(sendError).toBeInstanceOf(Error);
        expect(context.getChatHistory("7")).toEqual([]);
    });

    it("does not launch a game from a resume response belonging to an expired session", async () =>
    {
        const pending = deferred<{ game_session_id: string }>();
        apiMock.getLobbies.mockResolvedValueOnce([{ ...lobby, in_game: true }]);
        apiMock.getLobbyGame.mockReturnValueOnce(pending.promise);
        await render();

        let resuming!: Promise<void>;
        await act(async () => { resuming = context.lobbyResumeGame("7"); });

        authMock.current.auth.status = "unauthenticated";
        authMock.current.auth.accessToken = null;
        await render();
        await act(async () =>
        {
            pending.resolve({ game_session_id: "old-game" });
            await resuming;
        });
        expect(context.startedMultiGame).toBeNull();
        expect(context.lobbies).toEqual({});

        // A subsequent login fetches server membership again and can resume.
        authMock.current.auth.status = "authenticated";
        authMock.current.auth.accessToken = "new-token";
        apiMock.getLobbies.mockResolvedValueOnce([{ ...lobby, in_game: true }]);
        apiMock.getLobbyGame.mockResolvedValueOnce({ game_session_id: "old-game" });
        await render();
        await act(async () => { await context.lobbyResumeGame("7"); });
        expect(context.startedMultiGame).toEqual({ lobbyId: "7", gameSessionId: "old-game" });
    });

    it("drops an in-flight history response after logout", async () =>
    {
        const pending = deferred<ILobbyMessageResponse[]>();
        apiMock.getLobbyMessages.mockReturnValueOnce(pending.promise);
        await render();

        let loading!: Promise<void>;
        await act(async () => { loading = context.loadLobbyMessages("7"); });
        await act(async () => { context.resetLobbies(); });
        await act(async () =>
        {
            pending.resolve([message(1)]);
            await loading;
        });

        expect(context.lobbies).toEqual({});
    });
});
