// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ChatBox, { LobbyChatBox } from "../../src/components/Chat/ChatBox";
import { getFriendDraftKey, getLobbyDraftKey } from "../../src/utils/utils";

const mocks = vi.hoisted(() => ({
    auth: { status: "authenticated", accessToken: "alice-token", user: { id: 1 } },
    friendID: "2",
    lobbyID: "7",
    addChatHistory: vi.fn(),
    sendLobbyChatMessage: vi.fn(),
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => ({ auth: mocks.auth }),
    useCurrentUser: () => mocks.auth.user,
}));

vi.mock("../../src/contexts/FriendsContext", () => ({
    useFriends: () => ({ activeFriendID: mocks.friendID }),
}));

vi.mock("../../src/contexts/ChatHistoryContext", () => ({
    useChatHistory: () => ({ addChatHistory: mocks.addChatHistory }),
}));

vi.mock("../../src/contexts/LobbiesContext", () => ({
    useLobbies: () => ({ sendLobbyChatMessage: mocks.sendLobbyChatMessage }),
}));

vi.mock("react-router-dom", async (importOriginal) => ({
    ...await importOriginal<typeof import("react-router-dom")>(),
    useParams: () => ({ lobbyID: mocks.lobbyID }),
}));

// ChatInput uses Phaser's EventBus, but this test does not run the game.
vi.mock("../../src/game/EventBus", () => ({
    EventBus: { emit: vi.fn() },
}));

function deferredSend()
{
    let reject!: (reason: Error) => void;
    const promise = new Promise<void>((_, rej) => { reject = rej; });
    return { promise, reject };
}

let root: Root;
let container: HTMLDivElement;

function input()
{
    return container.querySelector("textarea")!;
}

async function send()
{
    await act(async () => container.querySelector<HTMLButtonElement>('button[aria-label="Send message"]')!.click());
}

describe.each([
    { name: "Friend", Component: ChatBox, getKey: getFriendDraftKey, target: "2", nextTarget: "3", sendMock: mocks.addChatHistory },
    { name: "Lobby", Component: LobbyChatBox, getKey: getLobbyDraftKey, target: "7", nextTarget: "8", sendMock: mocks.sendLobbyChatMessage },
])("$name chat draft session isolation", ({ Component, getKey, target, nextTarget, sendMock }) =>
{
    beforeEach(() =>
    {
        vi.resetAllMocks();
        vi.useFakeTimers();
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        mocks.auth = { status: "authenticated", accessToken: "alice-token", user: { id: 1 } };
        mocks.friendID = "2";
        mocks.lobbyID = "7";
        localStorage.clear();
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () =>
    {
        await act(async () => root.unmount());
        localStorage.clear();
        container.remove();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    async function render()
    {
        await act(async () => root.render(<Component/>));
    }

    async function startSend()
    {
        const pending = deferredSend();
        sendMock.mockReturnValueOnce(pending.promise);
        localStorage.setItem(getKey("1", target), "Alice's draft");
        await render();
        expect(input().value).toBe("Alice's draft");
        await send();
        expect(input().value).toBe("");
        expect(sendMock).toHaveBeenCalledWith(target, "Alice's draft");
        return pending;
    }

    it.each([
        { draft: "x".repeat(2001), message: "Message is too long" },
        { draft: "invalid\0message", message: "Message must contain text and no invalid characters" },
    ])("rejects an invalid restored draft without sending or clearing it", async ({ draft, message }) =>
    {
        localStorage.setItem(getKey("1", target), draft);
        await render();
        await send();

        expect(sendMock).not.toHaveBeenCalled();
        expect(container.textContent).toContain(message);
        expect(input().value).toBe(draft);
        expect(localStorage.getItem(getKey("1", target))).toBe(draft);
    });

    it("sends on Enter but not while selecting an IME character or holding Shift", async () =>
    {
        sendMock.mockResolvedValue(undefined);
        localStorage.setItem(getKey("1", target), "hello");
        await render();

        await act(async () => input().dispatchEvent(new KeyboardEvent("keydown", {
            key: "Enter", bubbles: true, cancelable: true, isComposing: true,
        })));
        await act(async () => input().dispatchEvent(new KeyboardEvent("keydown", {
            key: "Enter", bubbles: true, cancelable: true, shiftKey: true,
        })));
        expect(sendMock).not.toHaveBeenCalled();
        expect(input().value).toBe("hello");

        await act(async () => input().dispatchEvent(new KeyboardEvent("keydown", {
            key: "Enter", bubbles: true, cancelable: true,
        })));
        expect(sendMock).toHaveBeenCalledExactlyOnceWith(target, "hello");
        expect(input().value).toBe("");
    });

    it("does not restore a failed send into another user's chat with the same target", async () =>
    {
        const pending = await startSend();
        localStorage.clear();
        mocks.auth = { status: "authenticated", accessToken: "carol-token", user: { id: 3 } };
        await render();

        await act(async () => pending.reject(new Error("old send failed")));
        await act(async () => vi.advanceTimersByTime(400));

        expect(input().value).toBe("");
        expect(container.textContent).toBe("");
        expect(localStorage.getItem(getKey("1", target))).toBeNull();
        expect(localStorage.getItem(getKey("3", target))).toBeNull();
    });

    it("does not recreate a cleared draft after switching chats and logging out", async () =>
    {
        const pending = await startSend();
        if (Component === ChatBox)
            mocks.friendID = nextTarget;
        else
            mocks.lobbyID = nextTarget;
        await render();

        // Explicit logout clears saved drafts and unmounts the chat.
        localStorage.clear();
        await act(async () => root.render(null));

        await act(async () => pending.reject(new Error("old send failed")));
        await act(async () => vi.advanceTimersByTime(400));
        expect(localStorage.getItem(getKey("1", target))).toBeNull();
    });

    it("still restores and saves a failed send in the same session", async () =>
    {
        const pending = await startSend();

        await act(async () => pending.reject(new Error("send failed")));
        expect(input().value).toBe("Alice's draft");
        await act(async () => vi.advanceTimersByTime(400));
        expect(localStorage.getItem(getKey("1", target))).toBe("Alice's draft");
    });
});
