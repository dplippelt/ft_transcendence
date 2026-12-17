import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import Friends from "../../src/pages/Friends/Friends";
import noAvatar from "../../src/assets/no_avatar.png";
import SideBar from "../../src/components/SideBar";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import FriendsProvider, { useFriends } from "../../src/contexts/FriendsContext";
import WebSocketProvider from "../../src/contexts/WebSocketContext";
import type { FriendListResponse, FriendRequestResponse } from "../../src/api/friendsApi";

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
    getFriends: vi.fn(),
    getIncomingFriendRequests: vi.fn(),
    getOutgoingFriendRequests: vi.fn(),
    removeFriend: vi.fn(),
    sendFriendRequest: vi.fn(),
    acceptFriendRequest: vi.fn(),
    rejectFriendRequest: vi.fn(),
    cancelFriendRequest: vi.fn(),
}));

const authApiMock = vi.hoisted(() => ({
    getWebSocketTicket: vi.fn(),
}));

const chatMock = vi.hoisted(() => ({
    addChatHistoryEntry: vi.fn(),
    removeChatHistoryEntry: vi.fn(),
    countUnreadMsg: vi.fn().mockReturnValue(0),
    hasNewMsg: vi.fn().mockReturnValue(false),
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => authMock.current,
}));

vi.mock("../../src/contexts/ChatHistoryContext", () => ({
    useChatHistory: () => chatMock,
}));

// The Friends page is under test, not its unrelated chat pane.
vi.mock("../../src/pages/Friends/ChatWindow", () => ({
    default: () => null,
}));

vi.mock("../../src/api/friendsApi", async (importOriginal) => ({
    ...await importOriginal<typeof import("../../src/api/friendsApi")>(),
    ...apiMock,
}));

vi.mock("../../src/api/authApi", async (importOriginal) => ({
    ...await importOriginal<typeof import("../../src/api/authApi")>(),
    ...authApiMock,
}));

// Friend integration tests do not require the Phaser game engine.
vi.mock("../../src/game/EventBus", () => ({
    EventBus: {
        emit: vi.fn(),
        on: vi.fn(),
        off: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
    },
}));

class MockWebSocket extends EventTarget
{
    static instances: MockWebSocket[] = [];

    constructor()
    {
        super();
        MockWebSocket.instances.push(this);
    }

    open()
    {
        this.dispatchEvent(new Event("open"));
    }

    receive(type: string, payload: Record<string, unknown> = {})
    {
        this.dispatchEvent(new MessageEvent("message", {
            data: JSON.stringify({ type, ...payload }),
        }));
    }

    receivePresenceChange()
    {
        this.receive("friend_presence_changed");
    }

    disconnect()
    {
        this.dispatchEvent(new CloseEvent("close", { code: 1006 }));
    }

    close() {}
}

function friendList(isOnline: boolean): FriendListResponse
{
    return {
        friends: [{
            id: 1,
            friend: {
                id: 2,
                username: "bob",
                display_name: "Bob",
                avatar_url: null,
            },
            created_at: "2026-11-26T00:00:00Z",
            is_online: isOnline,
        }],
    };
}

function pendingRequest(id: number, requesterID: number): FriendRequestResponse
{
    return {
        id,
        requester: {
            id: requesterID,
            username: `user${requesterID}`,
            display_name: `User ${requesterID}`,
            avatar_url: null,
        },
        recipient: { id: 1, username: "alice", display_name: "Alice", avatar_url: null },
        status: "pending",
        created_at: "2026-11-26T00:00:00Z",
        responded_at: null,
    };
}

function deferred<T>()
{
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

describe("Friends presence", () =>
{
    let container: HTMLDivElement;
    let root: Root;
    let context: ReturnType<typeof useFriends>;

    function Inspector()
    {
        context = useFriends();
        return null;
    }

    async function render(view: "friends" | "sidebar" | "none" = "none")
    {
        await act(async () =>
        {
            root.render(
                <WebSocketProvider>
                    <FriendsProvider>
                        <Inspector/>
                        {view === "friends" && <MemoryRouter><Friends/></MemoryRouter>}
                        {view === "sidebar" && <MemoryRouter><SideBar/></MemoryRouter>}
                    </FriendsProvider>
                </WebSocketProvider>
            );
        });
    }

    function button(label: string, scope: ParentNode = container)
    {
        const element = Array.from(scope.querySelectorAll("button")).find(element =>
            element.getAttribute("aria-label") === label || element.textContent === label
        );
        if (!element)
            throw new Error(`Button not found: ${label}`);
        return element;
    }

    function requestsButton()
    {
        return container.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
    }

    function requestsDialog()
    {
        return container.querySelector<HTMLElement>('[role="dialog"]');
    }

    beforeEach(() =>
    {
        vi.clearAllMocks();
        chatMock.hasNewMsg.mockReturnValue(false);
        authMock.current.auth.status = "authenticated";
        authMock.current.auth.accessToken = "token";
        authMock.current.auth.user.username = "alice";
        apiMock.getFriends.mockReset().mockResolvedValue(friendList(false));
        apiMock.getIncomingFriendRequests.mockReset().mockResolvedValue([]);
        apiMock.getOutgoingFriendRequests.mockReset().mockResolvedValue([]);
        apiMock.removeFriend.mockReset().mockResolvedValue(undefined);
        apiMock.sendFriendRequest.mockReset().mockResolvedValue(pendingRequest(7, 3));
        apiMock.acceptFriendRequest.mockReset().mockResolvedValue({ ...pendingRequest(7, 3), status: "accepted" });
        apiMock.rejectFriendRequest.mockReset().mockResolvedValue({ ...pendingRequest(7, 3), status: "rejected" });
        apiMock.cancelFriendRequest.mockReset().mockResolvedValue(undefined);
        // Each connection attempt must receive a fresh single-use ticket.
        authApiMock.getWebSocketTicket.mockReset().mockImplementation(async () => ({
            ticket: `test-ticket-${authApiMock.getWebSocketTicket.mock.calls.length}`,
            expires_in: 30,
        }));
        MockWebSocket.instances = [];
        vi.stubGlobal("WebSocket", MockWebSocket);
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        container = document.createElement("div");
        document.body.append(container);
        root = createRoot(container);
    });

    afterEach(async () =>
    {
        await act(async () => { root.unmount(); });
        container.remove();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it("waits for username setup before loading friends or subscribing", async () =>
    {
        authMock.current.auth.user.username = null;
        await render();
        await act(async () => { await context.refreshFriends(); });

        expect(apiMock.getFriends).not.toHaveBeenCalled();
        expect(apiMock.getIncomingFriendRequests).not.toHaveBeenCalled();
        expect(apiMock.getOutgoingFriendRequests).not.toHaveBeenCalled();
        expect(authApiMock.getWebSocketTicket).not.toHaveBeenCalled();
        expect(MockWebSocket.instances).toHaveLength(0);

        authMock.current.auth.user.username = "alice";
        await render();

        expect(apiMock.getFriends).toHaveBeenCalledTimes(1);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(1);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(1);
        expect(authApiMock.getWebSocketTicket).toHaveBeenCalledTimes(1);
        expect(MockWebSocket.instances).toHaveLength(1);
        expect(context.friends["2"].isOnline).toBe(false);
    });

    it("closes a deleted friend's active conversation without waiting for a refresh", async () =>
    {
        await render();
        await act(async () =>
        {
            context.setActiveFriendID("2");
            context.setSelectedFriendID("2");
        });
        const pending = deferred<FriendListResponse>();
        apiMock.getFriends.mockReturnValueOnce(pending.promise);
        const socket = MockWebSocket.instances[0];
        await act(async () => { socket.receivePresenceChange(); });
        await act(async () => { socket.receive("account_deleted", { user_id: 2 }); });
        expect(context.activeFriendID).toBeUndefined();
        expect(context.selectedFriendID).toBeUndefined();
        expect(context.friends["2"]).toBeUndefined();

        await act(async () => pending.resolve(friendList(true)));
        expect(context.friends["2"]).toBeUndefined();
    });

    it("updates presence with only GET /friends and without polling", async () =>
    {
        vi.useFakeTimers();
        await render();
        const socket = MockWebSocket.instances[0];
        expect(context.friends["2"].isOnline).toBe(false);
        expect(MockWebSocket.instances).toHaveLength(1);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(1);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(1);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(1);

        apiMock.getFriends.mockResolvedValue(friendList(true));
        await act(async () => { socket.receivePresenceChange(); });
        expect(context.friends["2"].isOnline).toBe(true);

        apiMock.getFriends.mockResolvedValue(friendList(false));
        await act(async () => { socket.receivePresenceChange(); });
        expect(context.friends["2"].isOnline).toBe(false);

        expect(apiMock.getFriends).toHaveBeenCalledTimes(3);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(1);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(1);

        await act(async () => { await vi.advanceTimersByTimeAsync(30000); });
        expect(apiMock.getFriends).toHaveBeenCalledTimes(3);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(1);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(1);
    });

    it("refreshes a friend's avatar and username on profile changes without refreshing requests", async () =>
    {
        await render("friends");
        const avatar = container.querySelector<HTMLImageElement>('img[alt="bob\'s avatar"]');
        expect(avatar?.getAttribute("src")).toBe(noAvatar);
        expect(container.querySelector('button[aria-label="Invite user to co-op game"]')).toBeNull();

        const updated = friendList(true);
        updated.friends[0].friend.username = "new_bob";
        updated.friends[0].friend.avatar_url = "/uploads/avatars/new.png";
        apiMock.getFriends.mockResolvedValue(updated);

        await act(async () => { MockWebSocket.instances[0].receive("friend_profile_changed"); });

        expect(context.friends["2"].username).toBe("new_bob");
        expect(context.friends["2"].avatar).toBe("/uploads/avatars/new.png");
        expect(container.querySelector<HTMLImageElement>('img[alt="new_bob\'s avatar"]')?.getAttribute("src"))
            .toBe("/uploads/avatars/new.png");
        expect(apiMock.getFriends).toHaveBeenCalledTimes(2);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(1);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(1);
    });

    it("refreshes the snapshot when the socket reconnects", async () =>
    {
        vi.useFakeTimers();
        await render();

        await act(async () =>
        {
            MockWebSocket.instances[0].disconnect();
            await vi.advanceTimersByTimeAsync(3000);
        });

        expect(authApiMock.getWebSocketTicket).toHaveBeenCalledTimes(2);
        expect(MockWebSocket.instances).toHaveLength(2);
        apiMock.getFriends.mockResolvedValue(friendList(true));
        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(7, 3)]);
        await act(async () => { MockWebSocket.instances[1].open(); });
        expect(context.friends["2"].isOnline).toBe(true);
        expect(context.incomingRequests.map(request => request.requestId)).toEqual([7]);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(2);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(2);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(2);
    });

    it("ignores an older response that arrives after a newer presence refresh", async () =>
    {
        await render();
        const stale = deferred<FriendListResponse>();
        apiMock.getFriends.mockReturnValueOnce(stale.promise);
        const socket = MockWebSocket.instances[0];

        await act(async () => { socket.receivePresenceChange(); });
        apiMock.getFriends.mockResolvedValue(friendList(true));
        await act(async () => { socket.receivePresenceChange(); });
        expect(context.friends["2"].isOnline).toBe(true);

        await act(async () => { stale.resolve(friendList(false)); });
        expect(context.friends["2"].isOnline).toBe(true);
    });

    it("keeps pending-request results from a full refresh when a presence event overlaps", async () =>
    {
        await render();
        const staleFriends = deferred<FriendListResponse>();
        const incoming = deferred<FriendRequestResponse[]>();
        apiMock.getFriends.mockReturnValueOnce(staleFriends.promise);
        apiMock.getIncomingFriendRequests.mockReturnValueOnce(incoming.promise);

        let fullRefresh!: Promise<void>;
        await act(async () => { fullRefresh = context.refreshFriends(); });

        apiMock.getFriends.mockResolvedValue(friendList(true));
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });
        expect(context.friends["2"].isOnline).toBe(true);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(2);

        await act(async () =>
        {
            incoming.resolve([pendingRequest(7, 3)]);
            staleFriends.resolve(friendList(false));
            await fullRefresh;
        });

        // The presence refresh supersedes only the friends-list snapshot,
        // not valid pending requests fetched by the earlier full refresh.
        expect(context.friends["2"].isOnline).toBe(true);
        expect(context.incomingRequests.map(request => request.requestId)).toEqual([7]);
    });

    it("ignores pending requests from an older full refresh", async () =>
    {
        await render();
        const staleIncoming = deferred<FriendRequestResponse[]>();
        apiMock.getIncomingFriendRequests.mockReturnValueOnce(staleIncoming.promise);

        let olderRefresh!: Promise<void>;
        await act(async () => { olderRefresh = context.refreshFriends(); });

        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(8, 4)]);
        await act(async () => { await context.refreshFriends(); });

        await act(async () =>
        {
            staleIncoming.resolve([pendingRequest(7, 3)]);
            await olderRefresh;
        });

        expect(context.incomingRequests.map(request => request.requestId)).toEqual([8]);
    });

    it("does not restore a removed friend from an earlier presence refresh", async () =>
    {
        await render();
        const stale = deferred<FriendListResponse>();
        apiMock.getFriends.mockReturnValueOnce(stale.promise);
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });

        apiMock.getFriends.mockResolvedValue({ friends: [] });
        await act(async () => { await context.removeFriend("2"); });
        await act(async () => { stale.resolve(friendList(true)); });
        expect(context.friends["2"]).toBeUndefined();
    });

    it("drops in-flight presence results and subscriptions on logout", async () =>
    {
        await render();
        const stale = deferred<FriendListResponse>();
        apiMock.getFriends.mockReturnValueOnce(stale.promise);
        const incoming = deferred<FriendRequestResponse[]>();
        apiMock.getIncomingFriendRequests.mockReturnValueOnce(incoming.promise);
        const socket = MockWebSocket.instances[0];
        let fullRefresh!: Promise<void>;
        await act(async () => { fullRefresh = context.refreshFriends(); });

        authMock.current.auth.status = "unauthenticated";
        authMock.current.auth.accessToken = null;
        await render();

        const requestCount = apiMock.getFriends.mock.calls.length;
        await act(async () =>
        {
            stale.resolve(friendList(true));
            incoming.resolve([pendingRequest(7, 3)]);
            await fullRefresh;
            socket.receivePresenceChange();
        });
        expect(context.friends).toEqual({});
        expect(context.incomingRequests).toEqual([]);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(requestCount);
    });

    it("reconciles removed friends' chat entries and selections during passive refreshes", async () =>
    {
        const initial = friendList(false);
        const anotherFriend = {
            ...initial.friends[0],
            id: 2,
            friend: {
                id: 3,
                username: "carol",
                display_name: "Carol",
                avatar_url: null,
            },
        };
        apiMock.getFriends.mockResolvedValue({ friends: [...initial.friends, anotherFriend] });
        await render();
        await act(async () =>
        {
            context.setActiveFriendID("2");
            context.setSelectedFriendID("2");
        });

        apiMock.getFriends.mockResolvedValue({ friends: [anotherFriend] });
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });

        expect(context.friends["2"]).toBeUndefined();
        expect(context.friends["3"]).toBeDefined();
        expect(context.activeFriendID).toBeUndefined();
        expect(context.selectedFriendID).toBeUndefined();
        expect(chatMock.removeChatHistoryEntry).toHaveBeenCalledExactlyOnceWith("2");

        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });
        expect(chatMock.removeChatHistoryEntry).toHaveBeenCalledTimes(1);

        // Re-adding the friend should initialize its chat again.
        chatMock.addChatHistoryEntry.mockClear();
        apiMock.getFriends.mockResolvedValue({ friends: [...initial.friends, anotherFriend] });
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });
        expect(context.friends["2"]).toBeDefined();
        expect(chatMock.addChatHistoryEntry).toHaveBeenCalledWith("2");
    });

    it("retries a failed presence refresh without fetching pending requests", async () =>
    {
        vi.useFakeTimers();
        apiMock.getFriends.mockResolvedValue(friendList(true));
        await render();

        apiMock.getFriends.mockRejectedValueOnce(new Error("Temporary network failure"));
        apiMock.getFriends.mockResolvedValue(friendList(false));
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });

        // Keep existing status while the first refresh fails.
        expect(context.friends["2"].isOnline).toBe(true);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(2);

        await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
        expect(context.friends["2"].isOnline).toBe(false);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(3);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(1);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(1);

        await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
        expect(apiMock.getFriends).toHaveBeenCalledTimes(3);
    });

    it("stops after two retries if presence refreshes continue failing", async () =>
    {
        vi.useFakeTimers();
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        apiMock.getFriends.mockResolvedValue(friendList(true));
        await render();

        apiMock.getFriends.mockRejectedValue(new Error("Backend unavailable"));
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });
        await act(async () => { await vi.advanceTimersByTimeAsync(60000); });

        // Initial login fetch + event fetch + two retries. No polling.
        expect(apiMock.getFriends).toHaveBeenCalledTimes(4);
        expect(context.friends["2"].isOnline).toBe(true);
        expect(warning).toHaveBeenCalledTimes(1);
    });

    it("does not retry an outdated failure after a newer presence refresh succeeds", async () =>
    {
        vi.useFakeTimers();
        await render();
        const stale = deferred<FriendListResponse>();
        apiMock.getFriends.mockReturnValueOnce(stale.promise);
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });

        apiMock.getFriends.mockResolvedValue(friendList(true));
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });
        await act(async () => { stale.reject(new Error("Outdated request")); });
        await act(async () => { await vi.advanceTimersByTimeAsync(60000); });

        expect(context.friends["2"].isOnline).toBe(true);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(3);
    });

    it("supersedes a scheduled presence retry with a newer full refresh", async () =>
    {
        vi.useFakeTimers();
        await render();

        apiMock.getFriends.mockRejectedValueOnce(new Error("Temporary network failure"));
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });

        apiMock.getFriends.mockResolvedValue(friendList(true));
        await act(async () => { await context.refreshFriends(); });
        await act(async () => { await vi.advanceTimersByTimeAsync(60000); });

        expect(context.friends["2"].isOnline).toBe(true);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(3);
    });

    it("cancels a scheduled presence retry on logout", async () =>
    {
        vi.useFakeTimers();
        await render();

        apiMock.getFriends.mockRejectedValueOnce(new Error("Temporary network failure"));
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });
        authMock.current.auth.status = "unauthenticated";
        authMock.current.auth.accessToken = null;
        await render();
        await act(async () => { await vi.advanceTimersByTimeAsync(60000); });

        expect(context.friends).toEqual({});
        expect(apiMock.getFriends).toHaveBeenCalledTimes(2);
    });

    it("does not schedule a retry when an in-flight presence refresh fails after logout", async () =>
    {
        vi.useFakeTimers();
        await render();
        const stale = deferred<FriendListResponse>();
        apiMock.getFriends.mockReturnValueOnce(stale.promise);
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });

        authMock.current.auth.status = "unauthenticated";
        authMock.current.auth.accessToken = null;
        await render();

        await act(async () => { stale.reject(new Error("Previous session")); });
        await act(async () => { await vi.advanceTimersByTimeAsync(60000); });
        expect(context.friends).toEqual({});
        expect(apiMock.getFriends).toHaveBeenCalledTimes(2);
    });

    it("reports successful deletion even when its follow-up refresh fails", async () =>
    {
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        await render();
        const stale = deferred<FriendListResponse>();
        apiMock.getFriends.mockReturnValueOnce(stale.promise);
        await act(async () => { MockWebSocket.instances[0].receivePresenceChange(); });

        apiMock.getFriends.mockRejectedValueOnce(new Error("Temporary network failure"));
        await act(async () =>
        {
            await expect(context.removeFriend("2")).resolves.toBeUndefined();
        });

        expect(apiMock.removeFriend).toHaveBeenCalledWith(2, "token");
        expect(context.friends["2"]).toBeUndefined();
        expect(chatMock.removeChatHistoryEntry).toHaveBeenCalledWith("2");
        expect(warning).toHaveBeenCalledTimes(1);

        await act(async () => { stale.resolve(friendList(true)); });
        expect(context.friends["2"]).toBeUndefined();
    });

    it("does not hide a failed DELETE or remove the friend locally", async () =>
    {
        await render();
        apiMock.removeFriend.mockRejectedValueOnce(new Error("DELETE failed"));
        await act(async () =>
        {
            await expect(context.removeFriend("2")).rejects.toThrow("DELETE failed");
        });

        expect(context.friends["2"]).toBeDefined();
        expect(chatMock.removeChatHistoryEntry).not.toHaveBeenCalled();
        expect(apiMock.getFriends).toHaveBeenCalledTimes(1);
    });

    it("keeps a different friend selected while a removal is in flight", async () =>
    {
        const initial = friendList(false);
        const anotherFriend = {
            ...initial.friends[0],
            id: 2,
            friend: {
                id: 3,
                username: "carol",
                display_name: "Carol",
                avatar_url: null,
            },
        };
        apiMock.getFriends.mockResolvedValue({ friends: [...initial.friends, anotherFriend] });
        await render();
        await act(async () =>
        {
            context.setActiveFriendID("2");
            context.setSelectedFriendID("2");
        });

        const deletion = deferred<void>();
        apiMock.removeFriend.mockReturnValueOnce(deletion.promise);
        let removal!: Promise<void>;
        await act(async () => { removal = context.removeFriend("2"); });
        await act(async () =>
        {
            context.setActiveFriendID("3");
            context.setSelectedFriendID("3");
        });

        apiMock.getFriends.mockResolvedValue({ friends: [anotherFriend] });
        await act(async () =>
        {
            deletion.resolve(undefined);
            await removal;
        });

        expect(context.friends["2"]).toBeUndefined();
        expect(context.activeFriendID).toBe("3");
        expect(context.selectedFriendID).toBe("3");
    });

    it("loads incoming and outgoing requests on request events without fetching friends", async () =>
    {
        await render("friends");
        const socket = MockWebSocket.instances[0];
        const outgoing = { ...pendingRequest(8, 4), recipient: pendingRequest(8, 4).requester };

        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(7, 3)]);
        apiMock.getOutgoingFriendRequests.mockResolvedValue([outgoing]);
        await act(async () => { socket.receive("friend_requests_changed"); });

        expect(context.incomingRequests.map(request => request.requestId)).toEqual([7]);
        expect(context.outgoingRequests.map(request => request.requestId)).toEqual([8]);
        expect(requestsButton().querySelector('[aria-label="1 incoming requests"]')).not.toBeNull();
        expect(requestsDialog()).toBeNull();
        expect(container.textContent).toContain("My Friends");

        await act(async () => { requestsButton().click(); });
        expect(requestsDialog()?.textContent).toContain("Friend Requests");
        expect(requestsDialog()?.textContent).toContain("Sent requests (1)");
        expect(container.textContent).toContain("My Friends");

        apiMock.getIncomingFriendRequests.mockResolvedValue([]);
        apiMock.getOutgoingFriendRequests.mockResolvedValue([]);
        await act(async () => { socket.receive("friend_requests_changed"); });

        expect(context.incomingRequests).toEqual([]);
        expect(context.outgoingRequests).toEqual([]);
        expect(requestsButton().querySelector('[aria-label="1 incoming requests"]')).toBeNull();
        expect(requestsDialog()?.textContent).toContain("No new friend requests.");
        expect(requestsDialog()?.textContent).toContain("Sent requests (0)");
        expect(apiMock.getFriends).toHaveBeenCalledTimes(1);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(3);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(3);
    });

    it("updates usernames and avatars in the open request lists without fetching friends", async () =>
    {
        const incoming = pendingRequest(7, 3);
        const target = pendingRequest(8, 4);
        const outgoing = { ...target, requester: target.recipient, recipient: target.requester };
        apiMock.getIncomingFriendRequests.mockResolvedValue([incoming]);
        apiMock.getOutgoingFriendRequests.mockResolvedValue([outgoing]);

        await render("friends");
        const socket = MockWebSocket.instances[0];
        await act(async () => { requestsButton().click(); });
        await act(async () => { button("Sent requests (1)").click(); });

        expect(button("Accept request from user3")).not.toBeNull();
        expect(button("Cancel request to user4")).not.toBeNull();

        apiMock.getIncomingFriendRequests.mockResolvedValue([{
            ...incoming,
            requester: { ...incoming.requester, username: "renamed_sender", avatar_url: "/uploads/avatars/sender.png" },
        }]);
        await act(async () => { socket.receive("friend_requests_changed"); });

        expect(button("Accept request from renamed_sender")).not.toBeNull();
        expect(requestsDialog()?.querySelector('img[alt="renamed_sender\'s avatar"]')?.getAttribute("src"))
            .toBe("/uploads/avatars/sender.png");

        apiMock.getOutgoingFriendRequests.mockResolvedValue([{
            ...outgoing,
            recipient: { ...outgoing.recipient, username: "renamed_recipient", avatar_url: "/uploads/avatars/recipient.png" },
        }]);
        await act(async () => { socket.receive("friend_requests_changed"); });

        expect(button("Cancel request to renamed_recipient")).not.toBeNull();
        expect(requestsDialog()?.querySelector('img[alt="renamed_recipient\'s avatar"]')?.getAttribute("src"))
            .toBe("/uploads/avatars/recipient.png");
        expect(requestsDialog()?.querySelector('img[alt="user3\'s avatar"]')).toBeNull();
        expect(requestsDialog()?.querySelector('img[alt="user4\'s avatar"]')).toBeNull();
        expect(context.incomingRequests.map(request => request.requestId)).toEqual([7]);
        expect(context.outgoingRequests.map(request => request.requestId)).toEqual([8]);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(1);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(3);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(3);
    });

    it("shows incoming request counts in the chat sidebar without opening a popup", async () =>
    {
        chatMock.hasNewMsg.mockReturnValue(true);
        await render("sidebar");
        const socket = MockWebSocket.instances[0];
        const toggle = () => container.querySelector<HTMLButtonElement>('button[aria-label^="Toggle chat side bar"]')!;

        expect(toggle().getAttribute("aria-label")).toContain("unread chat messages");
        expect(toggle().querySelector("span")).toBeNull();

        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(7, 3), pendingRequest(8, 4)]);
        apiMock.getOutgoingFriendRequests.mockResolvedValue([pendingRequest(9, 5)]);
        await act(async () => { socket.receive("friend_requests_changed"); });

        expect(toggle().textContent).toBe("2");
        expect(toggle().getAttribute("aria-label")).toContain("2 pending friend requests");
        expect(toggle().getAttribute("aria-label")).toContain("unread chat messages");
        expect(requestsDialog()).toBeNull();

        await act(async () => { toggle().click(); });
        expect(button("Open friend requests").textContent).toBe("2");
        await act(async () => { button("Open friend requests").click(); });
        expect(requestsDialog()?.textContent).toContain("Friend Requests");
        expect(requestsDialog()?.textContent).toContain("user3");
        expect(toggle().textContent).toBe("2");

        // Handling a request in another tab updates the open popup and badge.
        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(8, 4)]);
        await act(async () => { socket.receive("friendship_changed"); });
        expect(toggle().textContent).toBe("1");
        expect(requestsDialog()?.textContent).not.toContain("user3");

        // Cancelling the last incoming request removes only the badge.
        apiMock.getIncomingFriendRequests.mockResolvedValue([]);
        await act(async () => { socket.receive("friend_requests_changed"); });
        expect(toggle().querySelector("span")).toBeNull();
        expect(toggle().getAttribute("aria-label")).toContain("unread chat messages");
        expect(requestsDialog()?.textContent).toContain("No new friend requests.");
        expect(requestsDialog()?.textContent).toContain("Sent requests (1)");

        await act(async () => { button("Close friend requests").click(); });
        expect(requestsDialog()).toBeNull();
        expect(button("Open friend requests")).not.toBeNull();
    });

    it("updates both snapshots on acceptance and remote friendship removal", async () =>
    {
        apiMock.getFriends.mockResolvedValue({ friends: [] });
        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(7, 2)]);
        await render();
        const socket = MockWebSocket.instances[0];

        apiMock.getFriends.mockResolvedValue(friendList(true));
        apiMock.getIncomingFriendRequests.mockResolvedValue([]);
        await act(async () => { socket.receive("friendship_changed"); });
        expect(context.friends["2"].isOnline).toBe(true);
        expect(context.incomingRequests).toEqual([]);
        expect(chatMock.addChatHistoryEntry).toHaveBeenCalledWith("2");

        await act(async () => { context.setActiveFriendID("2"); });
        apiMock.getFriends.mockResolvedValue({ friends: [] });
        await act(async () => { socket.receive("friendship_changed"); });

        expect(context.friends).toEqual({});
        expect(context.activeFriendID).toBeUndefined();
        expect(chatMock.removeChatHistoryEntry).toHaveBeenCalledExactlyOnceWith("2");
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(3);
    });

    it("ignores a stale request snapshot after a newer friendship event", async () =>
    {
        await render();
        const stale = deferred<FriendRequestResponse[]>();
        apiMock.getIncomingFriendRequests.mockReturnValueOnce(stale.promise);
        const socket = MockWebSocket.instances[0];
        await act(async () => { socket.receive("friend_requests_changed"); });
        await act(async () => { socket.receive("friendship_changed"); });
        await act(async () => { stale.resolve([pendingRequest(7, 2)]); });
        expect(context.incomingRequests).toEqual([]);
    });

    it("keeps request retries independent of presence refreshes", async () =>
    {
        vi.useFakeTimers();
        await render();
        const socket = MockWebSocket.instances[0];
        apiMock.getIncomingFriendRequests.mockRejectedValueOnce(new Error("Temporary failure"));
        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(7, 3)]);
        await act(async () => { socket.receive("friend_requests_changed"); });
        await act(async () => { socket.receivePresenceChange(); });
        await act(async () => { await vi.advanceTimersByTimeAsync(3000); });
        expect(context.incomingRequests.map(request => request.requestId)).toEqual([7]);
        expect(apiMock.getFriends).toHaveBeenCalledTimes(2);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(3);
    });

    it("uses targeted REST fallbacks without waiting for WebSocket delivery", async () =>
    {
        await render();
        await act(async () => { await context.addFriend({ username: "user3" }); });
        await act(async () => { await context.rejectRequest(7); });
        await act(async () => { await context.cancelRequest(8); });
        expect(apiMock.getFriends).toHaveBeenCalledTimes(1);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(4);
        expect(apiMock.getOutgoingFriendRequests).toHaveBeenCalledTimes(4);

        await act(async () => { await context.acceptRequest(7); });
        apiMock.sendFriendRequest.mockResolvedValue({ ...pendingRequest(8, 4), status: "accepted" });
        await act(async () => { await context.addFriend({ username: "user4" }); });
        expect(apiMock.getFriends).toHaveBeenCalledTimes(3);
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(6);
    });

    it("does not report a committed request action as failed when the snapshot fails", async () =>
    {
        const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
        await render();
        apiMock.getIncomingFriendRequests.mockRejectedValueOnce(new Error("Network failure"));
        await act(async () => { await expect(context.rejectRequest(7)).resolves.toBeUndefined(); });
        expect(apiMock.rejectFriendRequest).toHaveBeenCalledWith(7, "token");
        expect(warning).toHaveBeenCalledTimes(1);
    });

    it("does not refresh a new session when an older mutation completes, even with the same token", async () =>
    {
        await render();
        const action = deferred<void>();
        apiMock.cancelFriendRequest.mockReturnValueOnce(action.promise);
        let pending!: Promise<void>;
        await act(async () => { pending = context.cancelRequest(7); });

        authMock.current.auth.status = "unauthenticated";
        authMock.current.auth.accessToken = null;
        await render();
        authMock.current.auth.status = "authenticated";
        authMock.current.auth.accessToken = "token";
        await render();
        const count = apiMock.getIncomingFriendRequests.mock.calls.length;

        await act(async () => { action.resolve(undefined); await pending; });
        expect(apiMock.getIncomingFriendRequests).toHaveBeenCalledTimes(count);
    });

    it("allows players to accept, reject and cancel requests from the popup", async () =>
    {
        const outgoing = { ...pendingRequest(8, 4), recipient: pendingRequest(8, 4).requester };
        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(7, 3)]);
        apiMock.getOutgoingFriendRequests.mockResolvedValue([outgoing]);
        await render("friends");

        expect(requestsDialog()).toBeNull();
        await act(async () => { requestsButton().click(); });

        apiMock.getIncomingFriendRequests.mockResolvedValue([]);
        await act(async () => { button("Accept request from user3", requestsDialog()!).click(); });
        expect(apiMock.acceptFriendRequest).toHaveBeenCalledWith(7, "token");

        apiMock.getIncomingFriendRequests.mockResolvedValue([pendingRequest(9, 5)]);
        await act(async () => { MockWebSocket.instances[0].receive("friend_requests_changed"); });
        apiMock.getIncomingFriendRequests.mockResolvedValue([]);
        await act(async () => { button("Reject request from user5", requestsDialog()!).click(); });
        expect(apiMock.rejectFriendRequest).toHaveBeenCalledWith(9, "token");

        expect(button("Sent requests (1)", requestsDialog()!).getAttribute("aria-expanded")).toBe("false");
        expect(requestsDialog()?.querySelector<HTMLElement>("#sent-friend-requests")?.hidden).toBe(true);
        await act(async () => { button("Sent requests (1)", requestsDialog()!).click(); });
        expect(button("Sent requests (1)", requestsDialog()!).getAttribute("aria-expanded")).toBe("true");
        expect(requestsDialog()?.textContent).toContain("Pending");

        apiMock.getOutgoingFriendRequests.mockResolvedValue([]);
        await act(async () => { button("Cancel request to user4", requestsDialog()!).click(); });
        expect(apiMock.cancelFriendRequest).toHaveBeenCalledWith(8, "token");
        expect(requestsDialog()?.textContent).toContain("Sent requests (0)");

        await act(async () => { button("Close friend requests", requestsDialog()!).click(); });
        expect(requestsDialog()).toBeNull();
        expect(container.textContent).toContain("My Friends");
        await act(async () => { requestsButton().click(); });
        expect(button("Sent requests (0)", requestsDialog()!).getAttribute("aria-expanded")).toBe("false");
    });

    it("keeps existing friends visible and shows sent requests only when expanded", async () =>
    {
        const outgoing = { ...pendingRequest(8, 4), recipient: pendingRequest(8, 4).requester };
        apiMock.getOutgoingFriendRequests.mockResolvedValue([outgoing]);
        await render("friends");

        expect(container.textContent).toContain("bob");
        expect(requestsButton().textContent).toBe("Requests");
        await act(async () => { requestsButton().click(); });
        expect(container.textContent).toContain("bob");
        expect(requestsDialog()?.textContent).toContain("No new friend requests.");
        expect(requestsDialog()?.querySelector<HTMLElement>("#sent-friend-requests")?.hidden).toBe(true);
        await act(async () => { button("Sent requests (1)", requestsDialog()!).click(); });
        expect(requestsDialog()?.querySelector<HTMLElement>("#sent-friend-requests")?.hidden).toBe(false);
        expect(requestsDialog()?.textContent).toContain("user4");
        await act(async () => { button("Sent requests (1)", requestsDialog()!).click(); });
        expect(requestsDialog()?.querySelector<HTMLElement>("#sent-friend-requests")?.hidden).toBe(true);
    });

    it("keeps a pending cancellation disabled when sent requests are collapsed and reopened", async () =>
    {
        const outgoing = { ...pendingRequest(8, 4), recipient: pendingRequest(8, 4).requester };
        apiMock.getOutgoingFriendRequests.mockResolvedValue([outgoing]);
        const cancellation = deferred<void>();
        apiMock.cancelFriendRequest.mockReturnValueOnce(cancellation.promise);
        await render("friends");

        await act(async () => { requestsButton().click(); });
        await act(async () => { button("Sent requests (1)", requestsDialog()!).click(); });
        await act(async () => { button("Cancel request to user4", requestsDialog()!).click(); });
        expect(button("Cancel request to user4", requestsDialog()!).disabled).toBe(true);

        await act(async () => { button("Sent requests (1)", requestsDialog()!).click(); });
        await act(async () => { button("Sent requests (1)", requestsDialog()!).click(); });
        expect(button("Cancel request to user4", requestsDialog()!).disabled).toBe(true);
        expect(apiMock.cancelFriendRequest).toHaveBeenCalledTimes(1);

        apiMock.getOutgoingFriendRequests.mockResolvedValue([]);
        await act(async () => { cancellation.resolve(undefined); });
        expect(requestsDialog()?.textContent).toContain("Sent requests (0)");
    });

    it("does not remove a re-created friendship when an older DELETE response arrives", async () =>
    {
        await render();
        const deletion = deferred<void>();
        apiMock.removeFriend.mockReturnValueOnce(deletion.promise);
        let removal!: Promise<void>;
        await act(async () => { removal = context.removeFriend("2"); });

        const readded = friendList(true);
        readded.friends[0].id = 9;
        apiMock.getFriends.mockResolvedValue(readded);
        await act(async () => { MockWebSocket.instances[0].receive("friendship_changed"); });
        expect(chatMock.removeChatHistoryEntry).toHaveBeenCalledExactlyOnceWith("2");
        await act(async () => { context.setActiveFriendID("2"); });

        await act(async () => { deletion.resolve(undefined); await removal; });

        expect(context.friends["2"].isOnline).toBe(true);
        expect(context.activeFriendID).toBe("2");
        expect(chatMock.removeChatHistoryEntry).toHaveBeenCalledTimes(1);
    });
});
