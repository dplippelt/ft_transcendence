import { act, StrictMode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ErrorProvider, { useError } from "../../src/contexts/ErrorContext";
import useSessionCleanup from "../../src/hooks/useSessionCleanup";
import { ErrorType } from "../../src/utils/errors";
import { DRAFT_STORAGE_PREFIX } from "../../src/utils/utils";

const mocks = vi.hoisted(() => ({
    auth: {
        status: "authenticated",
        accessToken: "session-a" as string | null,
        user: { id: 1 } as { id: number } | null,
    },
    resetFriends: vi.fn(),
    resetChatHistory: vi.fn(),
    resetLobbies: vi.fn(),
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => ({ auth: mocks.auth }),
}));
vi.mock("../../src/contexts/FriendsContext", () => ({
    useFriends: () => ({ resetFriends: mocks.resetFriends }),
}));
vi.mock("../../src/contexts/ChatHistoryContext", () => ({
    useChatHistory: () => ({ resetChatHistory: mocks.resetChatHistory }),
}));
vi.mock("../../src/contexts/LobbiesContext", () => ({
    useLobbies: () => ({ resetLobbies: mocks.resetLobbies }),
}));

describe("Session cleanup", () =>
{
    let container: HTMLDivElement;
    let root: Root;
    let errors: ReturnType<typeof useError>;
    let cleanup: ReturnType<typeof useSessionCleanup>;

    function Capture()
    {
        const errorContext = useError();
        const sessionCleanup = useSessionCleanup();
        useEffect(() =>
        {
            errors = errorContext;
            cleanup = sessionCleanup;
        }, [errorContext, sessionCleanup]);
        return null;
    }

    async function render()
    {
        await act(async () => root.render(
            <StrictMode><ErrorProvider><Capture /></ErrorProvider></StrictMode>,
        ));
    }

    beforeEach(() =>
    {
        vi.clearAllMocks();
        mocks.auth = { status: "authenticated", accessToken: "session-a", user: { id: 1 } };
        vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () =>
    {
        await act(async () => root.unmount());
        container.remove();
        localStorage.clear();
        vi.unstubAllGlobals();
    });

    it("resets global errors, application caches and chat drafts without changing settings", async () =>
    {
        await render();
        const initialCleanup = cleanup;
        const initialReset = errors.resetError;
        localStorage.setItem(DRAFT_STORAGE_PREFIX + "friend:1:2", "draft");
        localStorage.setItem(DRAFT_STORAGE_PREFIX + "lobby:1:7", "draft");
        localStorage.setItem("game-setting", "keep");

        await act(async () => errors.setError(ErrorType.unknown));
        expect(errors.error).toBe(ErrorType.unknown);
        expect(errors.resetError).toBe(initialReset);
        expect(cleanup).toBe(initialCleanup);

        await act(async () => cleanup());
        expect(errors.error).toBe(ErrorType.none);
        expect(mocks.resetFriends).toHaveBeenCalledTimes(1);
        expect(mocks.resetChatHistory).toHaveBeenCalledTimes(1);
        expect(mocks.resetLobbies).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem(DRAFT_STORAGE_PREFIX + "friend:1:2")).toBeNull();
        expect(localStorage.getItem(DRAFT_STORAGE_PREFIX + "lobby:1:7")).toBeNull();
        expect(localStorage.getItem("game-setting")).toBe("keep");
    });

    it("ignores a delayed error from an expired session even after logging in again", async () =>
    {
        await render();
        const oldSetError = errors.setError;
        await act(async () => oldSetError(ErrorType.unknown));

        mocks.auth = { status: "unauthenticated", accessToken: null, user: null };
        await render();
        expect(errors.error).toBe(ErrorType.none);

        mocks.auth = { status: "authenticated", accessToken: "session-b", user: { id: 2 } };
        await render();
        await act(async () => oldSetError(ErrorType.unknown));
        expect(errors.error).toBe(ErrorType.none);

        await act(async () => errors.setError(ErrorType.unknown));
        expect(errors.error).toBe(ErrorType.unknown);
    });
});
