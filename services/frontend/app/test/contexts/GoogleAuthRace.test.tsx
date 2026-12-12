import { act, StrictMode, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../src/api/http";
import AuthProvider, { useAuth } from "../../src/contexts/AuthContext";

const mocks = vi.hoisted(() => ({
    getCurrentUser: vi.fn(),
    finishGoogleRedirect: vi.fn(),
}));

vi.mock("../../src/api/authApi", async importOriginal => ({
    ...await importOriginal<typeof import("../../src/api/authApi")>(),
    ...mocks,
}));

describe("Stale session restoration", () => {
    const userA = { id: 1, username: "A" };
    const userB = { id: 2, username: "B" };
    let restores: {
        resolve: (user: typeof userA) => void;
        reject: (error: unknown) => void;
    }[];
    let container: HTMLDivElement;
    let root: Root;
    let current: ReturnType<typeof useAuth>;

    function Capture() {
        const value = useAuth();
        useEffect(() => { current = value; }, [value]);
        return null;
    }

    beforeEach(async () => {
        vi.resetAllMocks();
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        localStorage.setItem("accessToken", "session-a");
        restores = [];
        mocks.getCurrentUser.mockImplementation((token: string) =>
            token === "session-a"
                ? new Promise((resolve, reject) => restores.push({ resolve, reject }))
                : Promise.resolve(userB),
        );
        mocks.finishGoogleRedirect.mockResolvedValue({
            purpose: "login", login: { access_token: "session-b", token_type: "bearer" },
        });
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await act(async () => root.render(
            <StrictMode><AuthProvider><Capture /></AuthProvider></StrictMode>,
        ));
        expect(restores).toHaveLength(2);
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
        localStorage.clear();
    });

    it.each(["success", "unauthorized", "network"] as const)(
        "ignores a stale %s restoring the old session after Google login", async outcome => {
            await act(async () => restores[1].resolve(userA));
            expect(current.auth.user).toEqual(userA);

            await act(async () => { await current.finishGoogleRedirect(); });
            expect(current.auth.user).toEqual(userB);
            expect(current.auth.accessToken).toBe("session-b");

            await act(async () => {
                if (outcome === "success")
                    restores[0].resolve(userA);
                else if (outcome === "unauthorized")
                    restores[0].reject(new ApiError(401, "Invalid token"));
                else
                    restores[0].reject(new Error("Connection failed"));
            });

            expect(current.auth.user).toEqual(userB);
            expect(current.auth.accessToken).toBe("session-b");
            expect(current.auth.status).toBe("authenticated");
            expect(localStorage.getItem("accessToken")).toBe("session-b");
        },
    );

    it("does not restore a session after logout", async () => {
        await act(async () => current.logout());
        await act(async () => {
            for (const restore of restores)
                restore.resolve(userA);
        });
        expect(current.auth.user).toBeNull();
        expect(current.auth.accessToken).toBeNull();
        expect(current.auth.status).toBe("unauthenticated");
        expect(localStorage.getItem("accessToken")).toBeNull();
    });
});
