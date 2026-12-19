import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import type { NavigateFunction } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import PublicProfile from "../../src/pages/Profile/PublicProfile";
import { ApiError } from "../../src/api/http";
import type { PublicUser } from "../../src/api/friendsApi";
import type { IFriendData, IFriendRequestData } from "../../src/contexts/FriendsContext";
import { RoutePath } from "../../src/utils/utils";
import type { WebSocketMessage } from "../../src/contexts/WebSocketContext";

const mocks = vi.hoisted(() => ({
    getUserProfile: vi.fn(),
    getUserProfileByUsername: vi.fn(),
    subscribe: vi.fn(),
    subscribeOpen: vi.fn(),
    accessToken: "token",
    viewerID: 1,
    friends: {} as Record<string, IFriendData>,
    incomingRequests: [] as IFriendRequestData[],
    outgoingRequests: [] as IFriendRequestData[],
    selectedFriendID: undefined as string | undefined,
    setSelectedFriendID: vi.fn(),
    addFriend: vi.fn(),
    removeFriend: vi.fn(),
}));

vi.mock("../../src/api/usersApi", () => ({
    getUserProfile: mocks.getUserProfile,
    getUserProfileByUsername: mocks.getUserProfileByUsername,
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => ({ auth: { accessToken: mocks.accessToken } }),
    useCurrentUser: () => ({ id: mocks.viewerID, username: "alice" }),
}));

vi.mock("../../src/contexts/FriendsContext", () => ({
    useFriends: () => ({
        friends: mocks.friends,
        incomingRequests: mocks.incomingRequests,
        outgoingRequests: mocks.outgoingRequests,
        selectedFriendID: mocks.selectedFriendID,
        setSelectedFriendID: mocks.setSelectedFriendID,
        addFriend: mocks.addFriend,
        removeFriend: mocks.removeFriend,
    }),
}));

vi.mock("../../src/contexts/WebSocketContext", () => ({
    useWebSocket: () => ({
        subscribe: mocks.subscribe,
        subscribeOpen: mocks.subscribeOpen,
    }),
}));

// The page itself is under test; shared navigation and chat dependencies are not.
vi.mock("../../src/components/Buttons", () => ({
    BackButton: () => <button type="button">Back</button>,
    AddFriendButton: ({ onClick }: { onClick: () => void }) => <button type="button" onClick={onClick}>Add friend</button>,
    RemoveFriendButton: ({ onClick }: { onClick: () => void }) => <button type="button" onClick={onClick}>Remove friend</button>,
    MossButton: ({ label, onClick }: { label: string; onClick: () => void }) => <button type="button" onClick={onClick}>{label}</button>,
}));

vi.mock("../../src/components/SideBar", () => ({
    default: () => <aside data-testid="sidebar" />,
}));

const player: PublicUser = {
    id: 2,
    username: "bob",
    display_name: "Bob",
    avatar_url: null,
};

describe("PublicProfile", () =>
{
    let container: HTMLDivElement;
    let root: Root;
    let navigate: NavigateFunction;
    const messageHandlers = new Map<string, (message: WebSocketMessage) => void>();
    const openHandlers = new Set<() => void>();

    async function receiveProfileChange(userID: number)
    {
        await act(async () =>
        {
            messageHandlers.get("public_profile_changed")?.({ type: "public_profile_changed", user_id: userID });
        });
    }

    function button(label: string)
    {
        return Array.from(container.querySelectorAll("button")).find(element => element.textContent === label)!;
    }

    async function reconnect()
    {
        await act(async () => { openHandlers.forEach(handler => handler()); });
    }

    // The first fetch goes by username, refreshes go by ID: both return the same user
    function mockProfile(user: PublicUser)
    {
        mocks.getUserProfile.mockResolvedValue(user);
        mocks.getUserProfileByUsername.mockResolvedValue(user);
    }

    function TestRoutes()
    {
        navigate = useNavigate();
        return (
            <Routes>
                <Route path={RoutePath.playerProfile} element={<PublicProfile/>}/>
                <Route path={RoutePath.profile} element={<div>My account</div>}/>
            </Routes>
        );
    }

    async function render(path: string)
    {
        await act(async () =>
        {
            root.render(
                <MemoryRouter initialEntries={[path]}>
                    <TestRoutes/>
                </MemoryRouter>
            );
        });
    }

    beforeEach(() =>
    {
        mocks.getUserProfile.mockReset();
        mocks.getUserProfileByUsername.mockReset();
        mockProfile(player);
        mocks.accessToken = "token";
        mocks.viewerID = 1;
        messageHandlers.clear();
        openHandlers.clear();
        mocks.subscribe.mockReset().mockImplementation((type, handler) =>
        {
            messageHandlers.set(type, handler);
            return () => { messageHandlers.delete(type); };
        });
        mocks.subscribeOpen.mockReset().mockImplementation(handler =>
        {
            openHandlers.add(handler);
            return () => { openHandlers.delete(handler); };
        });
        mocks.friends = {};
        mocks.selectedFriendID = undefined;
        mocks.setSelectedFriendID.mockReset().mockImplementation(id => { mocks.selectedFriendID = id; });
        mocks.addFriend.mockReset().mockResolvedValue(undefined);
        mocks.removeFriend.mockReset().mockResolvedValue(undefined);
        mocks.incomingRequests = [];
        mocks.outgoingRequests = [];
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        container = document.createElement("div");
        document.body.append(container);
        root = createRoot(container);
    });

    afterEach(async () =>
    {
        await act(async () => { root.unmount(); });
        expect(messageHandlers.size).toBe(0);
        expect(openHandlers.size).toBe(0);
        container.remove();
        vi.unstubAllGlobals();
    });

    it("shows a public profile without exposing a non-friend's presence", async () =>
    {
        await render("/profile/bob");

        expect(container.textContent).toContain("bob");
        expect(container.textContent).toContain("Bob");
        expect(container.textContent).toContain("Not friends");
        expect(container.textContent).not.toContain("Status:");
        expect(container.querySelector('[data-testid="sidebar"]')).not.toBeNull();
        expect(mocks.getUserProfileByUsername).toHaveBeenCalledExactlyOnceWith("bob", "token");
        expect(mocks.getUserProfile).not.toHaveBeenCalled();
    });

    it("displays current friend presence and updates it without refetching the profile", async () =>
    {
        const friend = { username: "Bob", avatar: "avatar.png", isOnline: false };
        mocks.friends = { "2": friend };
        await render("/profile/bob");

        expect(container.textContent).toContain("Status:");
        expect(container.textContent).toContain("Offline");

        mocks.friends = { "2": { ...friend, isOnline: true } };
        await render("/profile/bob");
        expect(container.textContent).toContain("Online");
        expect(container.textContent).not.toContain("Offline");
        expect(mocks.getUserProfileByUsername).toHaveBeenCalledTimes(1);

        mocks.friends = {};
        await render("/profile/bob");
        expect(container.textContent).toContain("Not friends");
        expect(container.textContent).not.toContain("Status:");
    });

    it("updates a non-friend's profile only when that user's data changes", async () =>
    {
        await render("/profile/bob");
        const updated = { ...player, avatar_url: "/uploads/avatars/new.png" };
        mockProfile(updated);

        await receiveProfileChange(3);
        expect(mocks.getUserProfile).not.toHaveBeenCalled();

        await receiveProfileChange(2);
        expect(mocks.getUserProfile).toHaveBeenCalledExactlyOnceWith(2, "token");
        expect(container.querySelector('img[alt="bob\'s avatar"]')?.getAttribute("src")).toBe(updated.avatar_url);

        mockProfile({ ...updated, username: "new_bob", display_name: "New Bob" });
        await receiveProfileChange(2);
        expect(mocks.getUserProfile).toHaveBeenCalledTimes(2);
        expect(container.textContent).toContain("new_bob");
        expect(container.textContent).toContain("New Bob");
        expect(container.querySelector('img[alt="new_bob\'s avatar"]')?.getAttribute("src")).toBe(updated.avatar_url);
        expect(container.textContent).not.toContain("Status:");
    });

    it("follows a rename to the new username URL", async () =>
    {
        await render("/profile/bob");
        mockProfile({ ...player, username: "new_bob" });

        await receiveProfileChange(2);

        // Following the rename reuses the known ID: no lookup by the new name, no refetch
        expect(mocks.getUserProfileByUsername).toHaveBeenCalledExactlyOnceWith("bob", "token");
        expect(mocks.getUserProfile).toHaveBeenCalledExactlyOnceWith(2, "token");
        expect(container.textContent).toContain("new_bob");
    });

    it("refreshes a profile after WebSocket reconnection", async () =>
    {
        await render("/profile/bob");
        mockProfile({ ...player, display_name: "Reconnected Bob" });

        await reconnect();

        expect(container.textContent).toContain("Reconnected Bob");
        expect(mocks.getUserProfile).toHaveBeenCalledExactlyOnceWith(2, "token");
    });

    it("ignores an older response after a newer profile refresh", async () =>
    {
        let resolve!: (value: PublicUser) => void;
        mocks.getUserProfileByUsername.mockReturnValueOnce(new Promise<PublicUser>(callback => { resolve = callback; }));
        await render("/profile/bob");

        mockProfile({ ...player, display_name: "New Bob", avatar_url: "new.png" });
        await reconnect();
        await act(async () => { resolve(player); });

        expect(container.querySelector('img[alt="bob\'s avatar"]')?.getAttribute("src")).toBe("new.png");
        expect(container.textContent).toContain("New Bob");
    });

    it("ignores an older failure after a newer profile refresh succeeds", async () =>
    {
        let reject!: (reason: unknown) => void;
        mocks.getUserProfileByUsername.mockReturnValueOnce(new Promise<PublicUser>((_, callback) => { reject = callback; }));
        await render("/profile/bob");

        mockProfile({ ...player, display_name: "New Bob" });
        await reconnect();
        await act(async () => { reject(new Error("Network unavailable")); });

        expect(container.textContent).toContain("New Bob");
        expect(container.querySelector('[role="alert"]')).toBeNull();
    });

    it("ignores a previous session's pending refresh", async () =>
    {
        await render("/profile/bob");
        let resolve!: (value: PublicUser) => void;
        mocks.getUserProfile.mockReturnValueOnce(new Promise<PublicUser>(callback => { resolve = callback; }));
        await receiveProfileChange(2);

        mocks.accessToken = "new-token";
        mocks.viewerID = 3;
        mockProfile({ ...player, display_name: "New Bob" });
        await render("/profile/bob");
        await act(async () => { resolve(player); });

        expect(mocks.getUserProfileByUsername).toHaveBeenLastCalledWith("bob", "new-token");
        expect(container.textContent).toContain("New Bob");
    });

    it.each(["alice", "ALICE"])("redirects to the account page for the current user's own username (%s)", async (username) =>
    {
        await render(`/profile/${username}`);

        expect(container.textContent).toContain("My account");
        expect(mocks.getUserProfileByUsername).not.toHaveBeenCalled();
        expect(messageHandlers.size).toBe(0);
        expect(openHandlers.size).toBe(0);
    });

    it.each(["ab", "a b", "bad!", "x".repeat(51)])("rejects an invalid username (%s) without requesting the API", async (username) =>
    {
        await render(`/profile/${username}`);

        expect(container.textContent).toContain("Invalid username");
        expect(mocks.getUserProfileByUsername).not.toHaveBeenCalled();
    });

    it("shows a deleted profile as unavailable without requesting a missing user", async () =>
    {
        await render("/profile/bob");
        expect(container.textContent).toContain("Bob");
        await act(async () =>
        {
            messageHandlers.get("account_deleted")?.({ type: "account_deleted", user_id: player.id });
        });
        expect(container.querySelector('[role="alert"]')?.textContent).toBe("Player not found");
        expect(mocks.getUserProfile).not.toHaveBeenCalled();
        await reconnect();
        expect(mocks.getUserProfile).not.toHaveBeenCalled();
    });

    it("does not display a pending profile response for an account deleted while loading", async () =>
    {
        let resolve!: (value: PublicUser) => void;
        const pending = new Promise<PublicUser>(callback => { resolve = callback; });
        mocks.getUserProfileByUsername.mockReturnValueOnce(pending);
        await render("/profile/bob");
        await act(async () =>
        {
            messageHandlers.get("account_deleted")?.({ type: "account_deleted", user_id: player.id });
            resolve(player);
            await pending;
        });
        expect(container.querySelector('[role="alert"]')?.textContent).toBe("Player not found");
        expect(mocks.getUserProfile).not.toHaveBeenCalled();
    });

    it("shows a not-found message for a nonexistent player", async () =>
    {
        mocks.getUserProfileByUsername.mockRejectedValueOnce(new ApiError(404, "User not found"));
        await render("/profile/bob");

        expect(container.querySelector('[role="alert"]')?.textContent).toBe("Player not found");
        expect(container.textContent).not.toContain("Loading profile...");
    });

    it("distinguishes network failure from a nonexistent user", async () =>
    {
        mocks.getUserProfileByUsername.mockRejectedValueOnce(new Error("Network unavailable"));
        await render("/profile/bob");

        expect(container.querySelector('[role="alert"]')?.textContent).toBe("Unable to load player profile");
    });

    it("ignores a late profile response after navigating to another player", async () =>
    {
        let resolve!: (value: PublicUser) => void;
        const oldProfile = new Promise<PublicUser>(callback => { resolve = callback; });
        mocks.getUserProfileByUsername.mockReturnValueOnce(oldProfile);

        await render("/profile/bob");
        expect(container.textContent).toContain("Loading profile...");
        mockProfile({ id: 3, username: "carol", display_name: "Carol", avatar_url: null });

        await act(async () => { navigate("/profile/carol"); });
        expect(container.textContent).toContain("Carol");
        await receiveProfileChange(2);
        expect(mocks.getUserProfileByUsername).toHaveBeenCalledTimes(2);
        expect(mocks.getUserProfile).not.toHaveBeenCalled();

        await act(async () => { resolve(player); });
        expect(container.textContent).toContain("Carol");
        expect(container.textContent).not.toContain("Bob");
    });

    it("asks for confirmation before sending a friend request", async () =>
    {
        await render("/profile/bob");
        await act(async () => { button("Add friend").click(); });
        expect(container.textContent).toContain("Send bob a friend request?");

        await act(async () => { button("Send").click(); });
        expect(mocks.addFriend).toHaveBeenCalledExactlyOnceWith({ user_id: 2 });
        expect(container.textContent).not.toContain("Send bob a friend request?");
    });

    it("removes a friend after confirmation", async () =>
    {
        mocks.friends = { "2": { username: "bob", avatar: "avatar.png", isOnline: true } };
        await render("/profile/bob");
        await act(async () => { button("Remove friend").click(); });
        expect(mocks.setSelectedFriendID).toHaveBeenCalledWith("2");
        expect(container.textContent).toContain("Are you sure you want to remove bob from your friends list?");

        await act(async () => { button("Remove").click(); });
        expect(mocks.removeFriend).toHaveBeenCalledExactlyOnceWith("2");
        expect(container.textContent).not.toContain("Are you sure");
    });

    it("closes an open popup when navigating to another player", async () =>
    {
        await render("/profile/bob");
        await act(async () => { button("Add friend").click(); });
        expect(container.textContent).toContain("Send bob a friend request?");

        mockProfile({ id: 3, username: "carol", display_name: "Carol", avatar_url: null });
        await act(async () => { navigate("/profile/carol"); });

        expect(container.textContent).toContain("Carol");
        expect(container.textContent).not.toContain("friend request?");
    });

    it("keeps an open popup when the viewed player renames themselves", async () =>
    {
        await render("/profile/bob");
        await act(async () => { button("Add friend").click(); });

        mockProfile({ ...player, username: "new_bob" });
        await receiveProfileChange(2);

        expect(container.textContent).toContain("Send new_bob a friend request?");
    });

    it("does not show the renamed player's profile when visiting their old username", async () =>
    {
        await render("/profile/bob");
        await act(async () => { button("Add friend").click(); });
        mockProfile({ ...player, username: "new_bob" });
        await receiveProfileChange(2);
        expect(container.textContent).toContain("Send new_bob a friend request?");

        // Someone else may have claimed "bob": wait for that lookup instead of showing new_bob
        mocks.getUserProfileByUsername.mockReturnValueOnce(new Promise<PublicUser>(() => {}));
        await act(async () => { navigate("/profile/bob"); });

        expect(container.textContent).toContain("Loading profile...");
        expect(container.textContent).not.toContain("friend request?");
    });
});
