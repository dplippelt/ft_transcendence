import { act, StrictMode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { apiRequest, invalidateSession } from "../../src/api/http";
import { getWebSocketTicket } from "../../src/api/authApi";
import { getLobbyGame } from "../../src/api/lobbyApi";
import AuthProvider, { useAuth } from "../../src/contexts/AuthContext";
import ErrorProvider from "../../src/contexts/ErrorContext";
import ProtectedRoute from "../../src/components/ProtectedRoute";
import SessionExpirationHandler from "../../src/components/SessionExpirationHandler";
import Auth from "../../src/pages/Auth/Auth";
import PhaserGame from "../../src/pages/PhaserGame/PhaserGame";
import { DEFAULT_OPS_MASK, GameType, getPathToGame, RegistryKey, type GameURL } from "../../src/utils/utils";
import { ErrorType } from "../../src/utils/errors";

const gameMocks = vi.hoisted(() => ({
    start: vi.fn(),
    destroy: vi.fn(),
}));
vi.mock("../../src/game/main", () => ({ default: gameMocks.start }));
vi.mock("../../src/game/EventBus", () => ({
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
vi.mock("../../src/components/Game/GameOver", () => ({ default: () => null }));
vi.mock("../../src/components/Game/ConnectionOverlay", () => ({default: () => null,}));
vi.mock("../../src/components/Game/LevelIndicator", () => ({ default: () => null}));
const cleanup = vi.hoisted(() => vi.fn());
vi.mock("../../src/hooks/useSessionCleanup", () => ({ default: () => cleanup }));
vi.mock("../../src/components/Background", () => ({ default: () => null }));
vi.mock("../../src/components/TextInput", () => ({
    TextInput: () => null,
    PasswordInput: () => null,
}));
vi.mock("../../src/components/Page", () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../src/components/PageTitle", () => ({
    MenuTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("../../src/hooks/useGameStartRestriction", () => {
    const getGameStartError = () => ErrorType.none;

    return {
        default: () => ({ getOfflineGameRestriction: getGameStartError, refreshLobbies: vi.fn() }),
    };
});

describe("Central session expiration", () =>
{
    const user = { id: 1, username: "A" };
    const nextUser = { id: 2, username: "B" };
    const fetchMock = vi.fn<typeof fetch>();
    const message = "Your session has expired. Please log in again.";
    let current: ReturnType<typeof useAuth>;
    let container: HTMLDivElement;
    let root: Root;
    let path: string;
    let navigate: ReturnType<typeof useNavigate>;
    let gameRef: React.RefObject<Phaser.Game | null>;

    function Capture()
    {
        const value = useAuth();
        const location = useLocation();
        const navigateTo = useNavigate();
        useEffect(() => {
            current = value;
            path = location.pathname + location.search;
            navigate = navigateTo;
        }, [value, location, navigateTo]);
        return null;
    }

    const json = (body: unknown, status = 200) =>
        new Response(JSON.stringify(body), { status });
    const errorResponse = (status: number, code: string) =>
        json({ detail: { code, message: code } }, status);

    async function render(initialPath = "/profile", withGame = false)
    {
        await act(async () => root.render(
            <StrictMode>
                <AuthProvider>
                    <MemoryRouter initialEntries={[initialPath]}>
                        <Capture />
                        {withGame &&
                            <ErrorProvider>
                                <PhaserGame gameRef={gameRef} />
                            </ErrorProvider>
                        }
                        <Routes>
                            <Route element={<ProtectedRoute />}>
                                <Route path="/profile" element={<p>Profile</p>} />
                                <Route path="/profile/:userID" element={<p>Player profile</p>} />
                                <Route path="/multiplayer/lobby/:lobbyID" element={<p>Lobby</p>} />
                            </Route>
                            <Route path="/" element={<p>Landing page</p>} />
                            <Route path="/privacy" element={<p>Privacy Policy</p>} />
                            <Route path="/terms" element={<p>Terms of Service</p>} />
                            <Route path="/game" element={<p>Game</p>} />
                            <Route path="*" element={<p>Page not found</p>} />
                            <Route path="/auth" element={<Auth />} />
                            <Route path="/auth/google/callback" element={<p>Google callback</p>} />
                        </Routes>
                        <SessionExpirationHandler />
                    </MemoryRouter>
                </AuthProvider>
            </StrictMode>,
        ));
    }

    async function request(token = "session-a")
    {
        await act(async () => {
            await expect(apiRequest("/users/me", {}, token)).rejects.toThrow();
        });
    }

    beforeEach(() =>
    {
        vi.resetAllMocks();
        gameRef = { current: null };
        gameMocks.start.mockImplementation((_parent: string, options: { gameURL: GameURL }) => ({
            registry: { get: (key: string) => key === RegistryKey.gameURL ? options.gameURL : undefined },
            destroy: gameMocks.destroy,
        }));
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        vi.stubGlobal("fetch", fetchMock);
        localStorage.setItem("accessToken", "session-a");
        fetchMock.mockImplementation(async (_url, options) =>
            json(new Headers(options?.headers).get("Authorization") === "Bearer session-b"
                ? nextUser : user));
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

    it.each([
        "/profile",
        "/profile/42",
        "/multiplayer/lobby/7",
        getPathToGame(parseInt(DEFAULT_OPS_MASK, 2), GameType.LocalCoop),
        getPathToGame(parseInt(DEFAULT_OPS_MASK, 2), GameType.OnlineCoop, "123"),
    ])(
        "clears an invalid session and redirects from %s with a notice", async route =>
        {
            await render(route);
            expect(current.auth.status).toBe("authenticated");

            fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
            await request();

            expect(current.auth.status).toBe("unauthenticated");
            expect(current.auth.user).toBeNull();
            expect(current.auth.accessToken).toBeNull();
            expect(localStorage.getItem("accessToken")).toBeNull();
            expect(path).toBe("/auth?mode=login");
            expect(container.textContent).toContain(message);
            expect(container.textContent).not.toContain("display the reason for arriving");
            expect(cleanup).toHaveBeenCalledTimes(1);
        },
    );

    it.each([
        "/",
        "/privacy",
        "/terms",
        "/auth?mode=login",
        "/auth?mode=signup",
        "/unknown-page",
        "/game",
        getPathToGame(parseInt(DEFAULT_OPS_MASK, 2), GameType.SinglePlayer),
    ])("clears the session without redirecting from %s", async route =>
    {
        await render(route);
        expect(current.auth.status).toBe("authenticated");

        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await request();

        expect(current.auth.status).toBe("unauthenticated");
        expect(current.auth.user).toBeNull();
        expect(current.auth.accessToken).toBeNull();
        expect(current.sessionExpired).toBe(false);
        expect(localStorage.getItem("accessToken")).toBeNull();
        expect(path).toBe(route);
        expect(container.textContent).not.toContain(message);
        expect(cleanup).toHaveBeenCalledTimes(1);
    });

    it("stays on the landing page when a stored token has expired on reload", async () =>
    {
        fetchMock.mockImplementation(async () => errorResponse(401, "INVALID_TOKEN"));
        await render("/");

        expect(current.auth.status).toBe("unauthenticated");
        expect(current.sessionExpired).toBe(false);
        expect(localStorage.getItem("accessToken")).toBeNull();
        expect(path).toBe("/");
        expect(container.textContent).not.toContain(message);
        expect(cleanup).toHaveBeenCalledTimes(1);

        // Visiting a protected page later is a normal guest redirect.
        await act(async () => { navigate("/profile"); });
        expect(path).toBe("/auth?mode=login");
        expect(container.textContent).not.toContain(message);
    });

    it("destroys a background multiplayer game without leaving a public page", async () =>
    {
        await render(getPathToGame(parseInt(DEFAULT_OPS_MASK, 2), GameType.OnlineCoop, "123"), true);
        expect(gameMocks.start).toHaveBeenCalledTimes(1);

        await act(async () => { navigate("/privacy"); });
        expect(gameRef.current).not.toBeNull();
        expect(gameMocks.destroy).not.toHaveBeenCalled();

        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await request();

        expect(current.auth.status).toBe("unauthenticated");
        expect(current.sessionExpired).toBe(false);
        expect(gameMocks.destroy).toHaveBeenCalledExactlyOnceWith(true);
        expect(gameRef.current).toBeNull();
        expect(gameMocks.start).toHaveBeenCalledTimes(1);
        expect(path).toBe("/privacy");
        expect(container.textContent).not.toContain(message);
        expect(cleanup).toHaveBeenCalledTimes(1);
    });

    it("destroys the running multiplayer game when its session expires", async () =>
    {
        await render(getPathToGame(parseInt(DEFAULT_OPS_MASK, 2), GameType.OnlineCoop, "123"), true);
        expect(gameMocks.start).toHaveBeenCalledTimes(1);
        expect(gameRef.current).not.toBeNull();

        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await request();

        expect(gameMocks.destroy).toHaveBeenCalledExactlyOnceWith(true);
        expect(gameRef.current).toBeNull();
        expect(gameMocks.start).toHaveBeenCalledTimes(1);
        expect(path).toBe("/auth?mode=login");
        expect(container.textContent).toContain(message);
    });

    it("also ends a session for an inactive account", async () =>
    {
        await render();
        fetchMock.mockResolvedValueOnce(errorResponse(403, "ACCOUNT_INACTIVE"));
        await request();
        expect(current.auth.status).toBe("unauthenticated");
        expect(container.textContent).toContain(message);
    });

    it.each([
        [401, "INVALID_CREDENTIALS"],
        [401, "INVALID_CURRENT_PASSWORD"],
        [401, "INVALID_TWO_FACTOR_CODE"],
        [401, "INVALID_GOOGLE_CREDENTIALS"],
        [403, "NOT_SELF_ACCOUNT"],
        [403, "USERNAME_REQUIRED"],
        [503, "UNAVAILABLE"],
    ] as const)("preserves the current session on %s %s", async (status, code) =>
    {
        await render();
        fetchMock.mockResolvedValueOnce(errorResponse(status, code));
        await request();
        expect(current.auth.status).toBe("authenticated");
        expect(path).toBe("/profile");
        expect(localStorage.getItem("accessToken")).toBe("session-a");
        expect(cleanup).not.toHaveBeenCalled();
    });

    it("preserves the session on a network failure", async () =>
    {
        await render();
        fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"));
        await request();
        expect(current.auth.status).toBe("authenticated");
        expect(cleanup).not.toHaveBeenCalled();
    });

    it("does not invalidate the current session for a request without a bearer token", async () =>
    {
        await render();
        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await act(async () => {
            await expect(apiRequest("/auth/login")).rejects.toThrow();
        });
        expect(current.auth.status).toBe("authenticated");
    });

    it("ignores late invalid-token responses from an older session", async () =>
    {
        await render();
        let respond!: (response: Response) => void;
        fetchMock.mockImplementationOnce(() => new Promise(resolve => { respond = resolve; }));
        const previousRequest = apiRequest("/users/me", {}, "session-a").catch(error => error);

        fetchMock.mockResolvedValueOnce(json({ access_token: "session-b", token_type: "bearer" }));
        await act(async () => {
            await current.login({ email: "b@example.com", password: "password" });
        });
        await act(async () => {
            respond(errorResponse(401, "INVALID_TOKEN"));
            await previousRequest;
        });

        expect(current.auth.user).toEqual(nextUser);
        expect(current.auth.accessToken).toBe("session-b");
        expect(localStorage.getItem("accessToken")).toBe("session-b");
        expect(cleanup).not.toHaveBeenCalled();
    });

    it("ignores an old token rejection while the new login is still loading", async () =>
    {
        await render();
        let rejectOldRequest!: (response: Response) => void;
        fetchMock.mockImplementationOnce(() => new Promise(resolve => { rejectOldRequest = resolve; }));
        const oldRequest = apiRequest("/users/me", {}, "session-a").catch(error => error);

        let resolveNewUser!: (response: Response) => void;
        let newUserRequested!: () => void;
        const requested = new Promise<void>(resolve => { newUserRequested = resolve; });
        fetchMock.mockResolvedValueOnce(json({ access_token: "session-b", token_type: "bearer" }));
        fetchMock.mockImplementationOnce(() => new Promise(resolve => {
            resolveNewUser = resolve;
            newUserRequested();
        }));

        let login!: ReturnType<typeof current.login>;
        await act(async () => {
            login = current.login({ email: "b@example.com", password: "password" });
            void login.catch(() => {});
            await requested;
        });
        expect(current.auth.status).toBe("loading");

        await act(async () => {
            rejectOldRequest(errorResponse(401, "INVALID_TOKEN"));
            await oldRequest;
        });
        expect(current.auth.status).toBe("loading");
        expect(localStorage.getItem("accessToken")).toBe("session-b");

        await act(async () => {
            resolveNewUser(json(nextUser));
            await expect(login).resolves.toEqual({ requiresTwoFactor: false });
        });
        expect(current.auth.user).toEqual(nextUser);
        expect(current.auth.status).toBe("authenticated");
        expect(cleanup).not.toHaveBeenCalled();
    });

    it.each([
        [401, "INVALID_TOKEN"],
        [403, "ACCOUNT_INACTIVE"],
    ] as const)("rejects login when the new token receives %s %s", async (status, code) =>
    {
        await render();
        fetchMock.mockResolvedValueOnce(json({ access_token: "session-b", token_type: "bearer" }));
        fetchMock.mockResolvedValueOnce(errorResponse(status, code));
        await act(async () => {
            await expect(current.login({ email: "b@example.com", password: "password" })).rejects.toThrow();
        });
        expect(current.auth.status).toBe("unauthenticated");
        expect(current.auth.accessToken).toBeNull();
        expect(current.auth.user).toBeNull();
        expect(localStorage.getItem("accessToken")).toBeNull();
        expect(container.textContent).toContain(message);
        expect(cleanup).toHaveBeenCalledTimes(1);
    });

    it.each([
        { name: "profile update", run: () => current.updateProfile({ display_name: "New name" }), response: user },
        { name: "avatar update", run: () => current.updateAvatar(new File(["image"], "avatar.png")), response: user },
        { name: "password update", run: () => current.updatePassword({ new_password: "new-password" }), response: user },
        { name: "2FA confirmation", run: () => current.confirmTwoFactor("123456"), response: { user, recovery_codes: ["code"] } },
        { name: "2FA disable", run: () => current.disableTwoFactor("123456"), response: user },
        { name: "Google unlink", run: () => current.unlinkGoogle(), response: user },
        { name: "Google link", run: () => current.finishGoogleRedirect(), response: { purpose: "link", user } },
        { name: "2FA setup", run: () => current.setupTwoFactor({ current_password: "password" }), response: { provisioning_uri: "otpauth://test" } },
        { name: "recovery codes", run: () => current.regenerateTwoFactorRecoveryCodes("123456"), response: { recovery_codes: ["code"] } },
    ])("rejects a stale $name response after expiry", async ({ run, response }) =>
    {
        await render();
        let resolveMutation!: (response: Response) => void;
        fetchMock.mockImplementationOnce(() => new Promise(resolve => { resolveMutation = resolve; }));
        const mutation = run().catch(error => error);

        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await request();

        await act(async () => {
            resolveMutation(json(response));
            expect(await mutation).toBeInstanceOf(Error);
        });
        expect(current.auth.user).toBeNull();
        expect(current.auth.status).toBe("unauthenticated");
        expect(localStorage.getItem("accessToken")).toBeNull();
    });

    it("does not overwrite a new user's profile with an older update response", async () =>
    {
        await render();
        let resolveMutation!: (response: Response) => void;
        fetchMock.mockImplementationOnce(() => new Promise(resolve => { resolveMutation = resolve; }));
        const mutation = current.updateProfile({ display_name: "Old session" }).catch(error => error);

        fetchMock.mockResolvedValueOnce(json({ access_token: "session-b", token_type: "bearer" }));
        await act(async () => {
            await current.login({ email: "b@example.com", password: "password" });
        });
        await act(async () => {
            resolveMutation(json(user));
            expect(await mutation).toBeInstanceOf(Error);
        });
        expect(current.auth.user).toEqual(nextUser);
        expect(current.auth.accessToken).toBe("session-b");
    });

    it("allows a pending Google login to finish after the old session expires", async () =>
    {
        await render("/auth/google/callback");
        let resolveGoogle!: (response: Response) => void;
        fetchMock.mockImplementationOnce(() => new Promise(resolve => { resolveGoogle = resolve; }));
        const pending = current.finishGoogleRedirect();

        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await request();
        expect(path).toBe("/auth/google/callback");

        await act(async () => {
            resolveGoogle(json({ purpose: "login", login: { access_token: "session-b", token_type: "bearer" } }));
            await expect(pending).resolves.toEqual({ purpose: "login", result: { requiresTwoFactor: false } });
        });
        expect(current.auth.user).toEqual(nextUser);
        expect(current.auth.status).toBe("authenticated");
        expect(current.sessionExpired).toBe(false);
    });

    it.each([
        { name: "WebSocket ticket", run: () => getWebSocketTicket("session-a") },
        { name: "lobby game resume", run: () => getLobbyGame(7, "session-a") },
    ])("expires the session on a rejected $name request", async ({ run }) =>
    {
        await render();
        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await act(async () => {
            await expect(run()).rejects.toThrow();
        });
        expect(current.auth.status).toBe("unauthenticated");
        expect(current.auth.accessToken).toBeNull();
        expect(container.textContent).toContain(message);
        expect(cleanup).toHaveBeenCalledTimes(1);
    });

    it("handles concurrent expired requests only once", async () =>
    {
        await render();
        fetchMock.mockImplementation(async () => errorResponse(401, "INVALID_TOKEN"));
        await act(async () => {
            await Promise.allSettled([
                apiRequest("/users/me", {}, "session-a"),
                apiRequest("/auth/ws-ticket", { method: "POST" }, "session-a"),
            ]);
        });
        expect(cleanup).toHaveBeenCalledTimes(1);
        expect(path).toBe("/auth?mode=login");
        expect(container.textContent).toContain(message);
    });

    it("does not erase a newer token stored by another tab", async () =>
    {
        await render();
        localStorage.setItem("accessToken", "other-tab-token");
        fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
        await request();
        expect(current.auth.status).toBe("unauthenticated");
        expect(localStorage.getItem("accessToken")).toBe("other-tab-token");
    });

    it("shows a notice if the stored access token is already expired on reload", async () =>
    {
        fetchMock.mockImplementation(async () => errorResponse(401, "INVALID_TOKEN"));
        await render();
        expect(current.auth.status).toBe("unauthenticated");
        expect(container.textContent).toContain(message);
        expect(cleanup).toHaveBeenCalledTimes(1);
    });

    it("preserves the Google callback when the previous session expires", async () =>
    {
        fetchMock.mockImplementation(async () => errorResponse(401, "INVALID_TOKEN"));
        await render("/auth/google/callback");
        expect(current.auth.status).toBe("unauthenticated");
        expect(path).toBe("/auth/google/callback");
        expect(cleanup).toHaveBeenCalledTimes(1);
    });

    it("clears the session in another connected tab after account deletion", async () =>
    {
        await render();
        const requestsBeforeClose = fetchMock.mock.calls.length;
        await act(async () => invalidateSession("session-a", "websocket"));
        expect(current.auth.status).toBe("unauthenticated");
        expect(path).toBe("/auth?mode=login");
        expect(cleanup).toHaveBeenCalledTimes(1);
        expect(fetchMock).toHaveBeenCalledTimes(requestsBeforeClose);
    });

    async function invalidateDuringDeletion(source: "http" | "websocket")
    {
        if (source === "http")
        {
            fetchMock.mockResolvedValueOnce(errorResponse(401, "INVALID_TOKEN"));
            await request();
        }
        else
            await act(async () => invalidateSession("session-a", "websocket"));
    }

    it.each(["http", "websocket"] as const)("allows the initiating tab to finish normal deletion after %s invalidation", async (source) =>
    {
        await render();
        let resolve!: (response: Response) => void;
        fetchMock.mockReturnValueOnce(new Promise<Response>(done => { resolve = done; }));
        let deletion!: Promise<void>;
        await act(async () => { deletion = current.deleteAccount(); });
        await invalidateDuringDeletion(source);
        expect(current.auth.status).toBe("authenticated");
        expect(cleanup).not.toHaveBeenCalled();

        localStorage.setItem("accessToken", "newer-tab-token");
        await act(async () =>
        {
            resolve(new Response(null, { status: 204 }));
            await deletion;
        });
        expect(current.auth.status).toBe("unauthenticated");
        expect(current.sessionExpired).toBe(false);
        expect(localStorage.getItem("accessToken")).toBe("newer-tab-token");
        expect(container.textContent).not.toContain(message);
    });

    it.each(["http", "websocket"] as const)("expires the initiating tab if its deletion response is lost after %s invalidation", async (source) =>
    {
        await render();
        let reject!: (error: Error) => void;
        fetchMock.mockReturnValueOnce(new Promise<Response>((_done, fail) => { reject = fail; }));
        let deletion!: Promise<void>;
        await act(async () => { deletion = current.deleteAccount(); });
        await invalidateDuringDeletion(source);
        await act(async () =>
        {
            reject(new Error("Response lost"));
            await expect(deletion).rejects.toThrow("Response lost");
        });
        expect(current.auth.status).toBe("unauthenticated");
        expect(cleanup).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain(message);
    });

    it.each(["http", "websocket"] as const)("does not let an old deletion response clear a newer login after %s invalidation", async (source) =>
    {
        await render();
        let resolve!: (response: Response) => void;
        fetchMock.mockReturnValueOnce(new Promise<Response>(done => { resolve = done; }));
        const deletion = current.deleteAccount().catch(error => error);
        await invalidateDuringDeletion(source);

        fetchMock.mockResolvedValueOnce(json({ access_token: "session-b", token_type: "bearer" }));
        await act(async () => { await current.login({ email: "b@example.com", password: "password" }); });
        await act(async () =>
        {
            resolve(new Response(null, { status: 204 }));
            expect(await deletion).toBeInstanceOf(Error);
        });
        expect(current.auth.user).toEqual(nextUser);
        expect(current.auth.accessToken).toBe("session-b");
        expect(localStorage.getItem("accessToken")).toBe("session-b");
    });

    it("does not show an expiration notice for manual logout", async () =>
    {
        await render();
        await act(async () => current.logout());
        expect(path).toBe("/auth?mode=login");
        expect(container.textContent).not.toContain(message);
        expect(cleanup).not.toHaveBeenCalled();
    });
});
