import { act, useEffect } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AuthProvider, { useAuth } from "../../src/contexts/AuthContext";

const mocks = vi.hoisted(() => ({
    getCurrentUser: vi.fn(),
    finishGoogleRedirect: vi.fn(),
    startGoogleRedirect: vi.fn(),
    loginWithTwoFactor: vi.fn(),
    loginWithRecoveryCode: vi.fn(),
}));

vi.mock("../../src/api/authApi", async importOriginal => ({
    ...await importOriginal<typeof import("../../src/api/authApi")>(),
    ...mocks,
}));

describe("Google redirect session switching", () => {
    let container: HTMLDivElement;
    let root: Root;
    let current: ReturnType<typeof useAuth>;
    const userA = { id: 1, username: "A" };
    const userB = { id: 2, username: "B" };

    function Capture() {
        const value = useAuth();
        useEffect(() => { current = value; }, [value]);
        return null;
    }

    beforeEach(async () => {
        vi.resetAllMocks();
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        localStorage.setItem("accessToken", "session-a");
        mocks.getCurrentUser.mockImplementation(async (token: string) =>
            token === "session-a" ? userA : userB);
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        await act(async () => root.render(<AuthProvider><Capture /></AuthProvider>));
        expect(current.auth.user).toEqual(userA);
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
        localStorage.clear();
        vi.restoreAllMocks();
    });

    it.each(["loginWithTwoFactor", "loginWithRecoveryCode"] as const)(
        "keeps A until B successfully completes %s", async (method) => {
            const cleanup = vi.fn(() => {
                expect(localStorage.getItem("accessToken")).toBe("session-a");
            });
            mocks.finishGoogleRedirect.mockResolvedValue({
                purpose: "login", login: { requires_two_factor: true, challenge_token: "challenge-b" },
            });
            await act(async () => {
                expect(await current.finishGoogleRedirect(cleanup)).toEqual({
                    purpose: "login", result: { requiresTwoFactor: true, challengeToken: "challenge-b" },
                });
            });
            expect(current.auth.user).toEqual(userA);
            expect(localStorage.getItem("accessToken")).toBe("session-a");
            expect(cleanup).not.toHaveBeenCalled();

            mocks[method].mockRejectedValueOnce(new Error("invalid code"));
            await act(async () => {
                await expect(current[method]("challenge-b", "bad-code", cleanup)).rejects.toThrow("invalid code");
            });
            expect(current.auth.user).toEqual(userA);
            expect(cleanup).not.toHaveBeenCalled();

            mocks[method].mockResolvedValue({ access_token: "session-b", token_type: "bearer" });
            await act(async () => { await current[method]("challenge-b", "valid-code", cleanup); });
            expect(cleanup).toHaveBeenCalledTimes(1);
            expect(current.auth.user).toEqual(userB);
            expect(localStorage.getItem("accessToken")).toBe("session-b");
        },
    );

    it("cleans up the existing session only when Google returns a new access token", async () => {
        const cleanup = vi.fn();
        mocks.finishGoogleRedirect.mockResolvedValue({
            purpose: "login", login: { access_token: "session-b", token_type: "bearer" },
        });
        await act(async () => { await current.finishGoogleRedirect(cleanup); });
        expect(cleanup).toHaveBeenCalledTimes(1);
        expect(current.auth.user).toEqual(userB);
    });

    it("does not navigate after an aborted start request resolves", async () => {
        let resolve!: (value: { authorization_url: string }) => void;
        mocks.startGoogleRedirect.mockReturnValue(new Promise(r => { resolve = r; }));
        const controller = new AbortController();
        const assign = vi.spyOn(window.location, "assign").mockImplementation(() => {});
        const pending = current.startGoogleRedirect("login", controller.signal);
        controller.abort();
        resolve({ authorization_url: "https://accounts.google.com/example" });
        await pending;
        expect(assign).not.toHaveBeenCalled();
    });
});
