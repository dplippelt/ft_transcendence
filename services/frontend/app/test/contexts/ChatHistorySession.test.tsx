// @vitest-environment happy-dom
import { act, useLayoutEffect } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import ChatHistoryProvider, { useChatHistory } from "../../src/contexts/ChatHistoryContext";
import type { ChatMessageResponse } from "../../src/api/chatApi";

const authMock = vi.hoisted(() => ({
    auth: {
        status: "authenticated" as "authenticated" | "unauthenticated",
        accessToken: "alice-token" as string | null,
        user: { id: 1 } as { id: number } | null,
    },
}));

const apiMock = vi.hoisted(() => ({
    getConversation: vi.fn(),
    sendChatMessage: vi.fn(),
    markConversationAsRead: vi.fn(),
}));

const websocketMock = vi.hoisted(() => ({
    messages: new Map<string, (message: Record<string, unknown>) => void>(),
    open: new Set<() => void>(),
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => authMock,
}));

vi.mock("../../src/api/chatApi", () => apiMock);

vi.mock("../../src/contexts/OperatorContext", () => ({
    useOperators: () => ({ operators: 3 }),
}));

function subscribe(type: string, handler: (message: Record<string, unknown>) => void)
{
    websocketMock.messages.set(type, handler);
    return () => { websocketMock.messages.delete(type); };
}

function subscribeOpen(handler: () => void)
{
    websocketMock.open.add(handler);
    return () => { websocketMock.open.delete(handler); };
}

vi.mock("../../src/contexts/WebSocketContext", () => ({
    useWebSocket: () => ({ subscribe, subscribeOpen }),
}));

function deferred<T>()
{
    let resolve!: (value: T) => void;
    let reject!: (reason: Error) => void;
    const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

function message(id: number, senderID = 2, receiverID = 1): ChatMessageResponse
{
    return {
        id,
        sender_id: senderID,
        receiver_id: receiverID,
        content: `message ${id}`,
        created_at: "2026-11-23T10:00:00Z",
        read_at: null,
    };
}

let context: ReturnType<typeof useChatHistory>;
let root: Root;
let container: HTMLDivElement;

function Inspector()
{
    const value = useChatHistory();
    useLayoutEffect(() => { context = value; }, [value]);
    return null;
}

async function render()
{
    await act(async () => root.render(<ChatHistoryProvider><Inspector/></ChatHistoryProvider>));
}

async function switchSession(userID: number, token: string)
{
    authMock.auth = { status: "unauthenticated", accessToken: null, user: null };
    await render();
    authMock.auth = { status: "authenticated", accessToken: token, user: { id: userID } };
    await render();
}

async function addFriend()
{
    await act(async () => context.addChatHistoryEntry("2"));
}

async function receive(data: ChatMessageResponse)
{
    await act(async () => websocketMock.messages.get("chat_message")?.({ type: "chat_message", ...data }));
}

describe("Friend chat session isolation", () =>
{
    beforeEach(() =>
    {
        vi.resetAllMocks();
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        authMock.auth = { status: "authenticated", accessToken: "alice-token", user: { id: 1 } };
        apiMock.getConversation.mockResolvedValue([]);
        apiMock.markConversationAsRead.mockResolvedValue(undefined);
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () =>
    {
        await act(async () => root.unmount());
        container.remove();
        websocketMock.messages.clear();
        websocketMock.open.clear();
        vi.unstubAllGlobals();
    });

    it("discards deleted conversations and ignores delayed history, sends and pushes", async () =>
    {
        const history = deferred<ChatMessageResponse[]>();
        const send = deferred<ChatMessageResponse>();
        apiMock.getConversation.mockReturnValueOnce(history.promise);
        apiMock.sendChatMessage.mockReturnValueOnce(send.promise);
        await render();
        await addFriend();
        await receive(message(1));
        await act(async () => context.addChatHistoryEntry("3"));
        await receive(message(2, 3, 1));
        let sending!: Promise<void>;
        await act(async () => { sending = context.addChatHistory("2", "reply"); });

        await act(async () => websocketMock.messages.get("account_deleted")?.({ type: "account_deleted", user_id: 2 }));
        expect(context.chatHistory["2"]).toBeUndefined();
        expect(context.countUnreadMsg("2")).toBe(0);
        expect(context.chatHistory["3"].map(msg => msg.id)).toEqual([2]);

        await act(async () =>
        {
            history.resolve([message(3)]);
            send.resolve(message(4, 1, 2));
            await sending;
        });
        await receive(message(5));
        await addFriend(); // delayed friends snapshot must not recreate it
        expect(context.chatHistory["2"]).toBeUndefined();
        expect(apiMock.getConversation).toHaveBeenCalledTimes(2);
    });

    it("does not apply an old user's sent message to a new account with the same friend", async () =>
    {
        const pending = deferred<ChatMessageResponse>();
        apiMock.sendChatMessage.mockReturnValueOnce(pending.promise);
        await render();
        await addFriend();

        let sending!: Promise<void>;
        await act(async () => { sending = context.addChatHistory("2", "old message"); });
        await act(async () => context.resetChatHistory());
        await switchSession(3, "carol-token");
        await addFriend();

        await act(async () =>
        {
            pending.resolve(message(1, 1, 2));
            await sending;
        });

        expect(context.chatHistory["2"]).toEqual([]);

        apiMock.sendChatMessage.mockResolvedValueOnce(message(2, 3, 2));
        await act(async () => { await context.addChatHistory("2", "new message"); });
        expect(context.chatHistory["2"].map(msg => msg.id)).toEqual([2]);
    });

    it("clears history and reloads it on auth changes without explicit logout cleanup", async () =>
    {
        apiMock.getConversation.mockResolvedValueOnce([message(1)]);
        await render();
        await addFriend();
        expect(context.chatHistory["2"]).toHaveLength(1);

        await switchSession(3, "carol-token");
        expect(context.chatHistory).toEqual({});
        await addFriend();
        expect(context.chatHistory["2"]).toEqual([]);
        expect(apiMock.getConversation).toHaveBeenCalledTimes(2);
        expect(apiMock.getConversation).toHaveBeenLastCalledWith(2, "carol-token");
    });

    it("ignores a delayed conversation fetch even after logging in with the same token", async () =>
    {
        const pending = deferred<ChatMessageResponse[]>();
        apiMock.getConversation.mockReturnValueOnce(pending.promise);
        await render();
        await addFriend();
        await switchSession(1, "alice-token");
        apiMock.getConversation.mockResolvedValueOnce([message(2)]);
        await addFriend();

        await act(async () => pending.resolve([message(1)]));
        expect(context.chatHistory["2"].map(msg => msg.id)).toEqual([2]);
    });

    it("does not let an old failed fetch invalidate the new conversation cache", async () =>
    {
        const pending = deferred<ChatMessageResponse[]>();
        apiMock.getConversation.mockReturnValueOnce(pending.promise);
        await render();
        await addFriend();
        await switchSession(3, "carol-token");
        await addFriend();

        await act(async () => pending.reject(new Error("old request failed")));
        await addFriend();
        expect(apiMock.getConversation).toHaveBeenCalledTimes(2);
    });

    it("does not merge previous conversation responses after removing and re-adding a friend", async () =>
    {
        const loading = deferred<ChatMessageResponse[]>();
        const reconnecting = deferred<ChatMessageResponse[]>();
        const sending = deferred<ChatMessageResponse>();
        apiMock.getConversation.mockReturnValueOnce(loading.promise).mockReturnValueOnce(reconnecting.promise);
        apiMock.sendChatMessage.mockReturnValueOnce(sending.promise);
        await render();
        await addFriend();

        let send!: Promise<void>;
        await act(async () =>
        {
            websocketMock.open.forEach(handler => handler());
            send = context.addChatHistory("2", "previous friendship");
        });
        await act(async () => context.removeChatHistoryEntry("2"));
        apiMock.getConversation.mockResolvedValueOnce([message(4)]);
        await addFriend();

        await act(async () =>
        {
            loading.resolve([message(1)]);
            reconnecting.resolve([message(2)]);
            sending.resolve(message(3, 1, 2));
            await send;
        });
        expect(context.chatHistory["2"].map(msg => msg.id)).toEqual([4]);
    });

    it("keeps a new session's pending and queued read requests separate from the previous session", async () =>
    {
        const oldRead = deferred<void>();
        const newRead = deferred<void>();
        apiMock.markConversationAsRead.mockReturnValueOnce(oldRead.promise).mockReturnValueOnce(newRead.promise);
        apiMock.getConversation.mockResolvedValueOnce([message(1)]);
        await render();
        await addFriend();
        await act(async () => context.setChatToRead("2"));
        await receive(message(2));
        await act(async () => context.setChatToRead("2"));
        expect(apiMock.markConversationAsRead).toHaveBeenCalledTimes(1);

        await switchSession(3, "carol-token");
        apiMock.getConversation.mockResolvedValueOnce([message(3, 2, 3)]);
        await addFriend();
        await act(async () => context.setChatToRead("2"));
        expect(apiMock.markConversationAsRead).toHaveBeenCalledTimes(2);
        await receive(message(4, 2, 3));
        await act(async () => context.setChatToRead("2"));

        await act(async () => oldRead.reject(new Error("old read failed")));
        expect(apiMock.markConversationAsRead).toHaveBeenCalledTimes(2);
        expect(context.countUnreadMsg("2")).toBe(0);

        await act(async () => newRead.resolve(undefined));
        expect(apiMock.markConversationAsRead).toHaveBeenCalledTimes(3);
        expect(apiMock.markConversationAsRead).toHaveBeenLastCalledWith(2, "carol-token");
    });

    it("still rolls back a failed read in the current conversation", async () =>
    {
        const pending = deferred<void>();
        apiMock.getConversation.mockResolvedValueOnce([message(1)]);
        apiMock.markConversationAsRead.mockReturnValueOnce(pending.promise);
        await render();
        await addFriend();
        await act(async () => context.setChatToRead("2"));
        expect(context.countUnreadMsg("2")).toBe(0);

        await act(async () => pending.reject(new Error("read failed")));
        expect(context.countUnreadMsg("2")).toBe(1);
    });
});
