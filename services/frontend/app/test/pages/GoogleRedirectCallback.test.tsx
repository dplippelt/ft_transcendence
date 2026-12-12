import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GoogleRedirectCallback from "../../src/pages/Auth/GoogleRedirectCallback";
import GoogleRedirectButton from "../../src/components/GoogleRedirectButton";
import { ActiveGameContext } from "../../src/contexts/ActiveGameContext";
import { ErrorType } from "../../src/utils/errors";

const mocks = vi.hoisted(() => ({
    finish: vi.fn(),
    start: vi.fn(),
    cleanup: vi.fn(),
    status: "unauthenticated",
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => ({
        auth: { status: mocks.status },
        finishGoogleRedirect: mocks.finish,
        startGoogleRedirect: mocks.start,
    }),
}));
vi.mock("../../src/hooks/useSessionCleanup", () => ({ default: () => mocks.cleanup }));
vi.mock("../../src/components/Background", () => ({ default: () => null }));
vi.mock("../../src/components/Page", () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../src/components/PageTitle", () => ({
    MenuTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("../../src/components/Buttons", () => ({
    MossButton: ({ label, onClick, disabled, type }: {
        label: string; onClick: () => void; disabled?: boolean; type?: "button" | "submit";
    }) => <button type={type ?? "button"} onClick={onClick} disabled={disabled}>{label}</button>,
}));
vi.mock("../../src/pages/Auth/Auth", () => ({
    TwoFactorForm: ({ challengeToken, replaceOnSuccess }: { challengeToken: string; replaceOnSuccess?: boolean }) =>
        <div data-replace={replaceOnSuccess}>{challengeToken}</div>,
}));
vi.mock("../../src/pages/Profile/TwoFactorPopup", () => ({
    default: ({ initialProvisioningUri }: { initialProvisioningUri: string }) => <div>{initialProvisioningUri}</div>,
}));

describe("Google redirect", () => {
    let container: HTMLDivElement;
    let root: Root;

    beforeEach(() => {
        vi.resetAllMocks();
        mocks.status = "unauthenticated";
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
        vi.restoreAllMocks();
        vi.unstubAllGlobals();
    });

    function LocationProbe() {
        return <output data-query={useLocation().search} />;
    }

    async function renderCallback(query = "") {
        await act(async () => {
            root.render(
                <StrictMode>
                    <MemoryRouter initialEntries={["/auth/google/callback" + query]}>
                        <LocationProbe />
                        <Routes>
                            <Route path="/auth/google/callback" element={<GoogleRedirectCallback />} />
                            <Route path="/main-menu" element={<div>Main menu</div>} />
                            <Route path="/profile" element={<div>Profile</div>} />
                            <Route path="/auth" element={<div>Sign in</div>} />
                        </Routes>
                    </MemoryRouter>
                </StrictMode>
            );
        });
    }

    it("redeems the redirect only once in StrictMode and navigates to the main menu", async () => {
        mocks.finish.mockResolvedValue({ purpose: "login", result: { requiresTwoFactor: false } });
        await renderCallback();
        expect(mocks.finish).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain("Main menu");
    });

    it("preserves the two-factor login challenge", async () => {
        mocks.finish.mockResolvedValue({
            purpose: "login", result: { requiresTwoFactor: true, challengeToken: "test-challenge" },
        });
        await renderCallback();
        expect(container.textContent).toContain("test-challenge");
        expect(container.querySelector("output")?.getAttribute("data-query")).toBe("?completed=login-2fa");
        expect(container.querySelector("[data-replace]")?.getAttribute("data-replace")).toBe("true");
        expect(mocks.finish).toHaveBeenCalledTimes(1);
    });

    it("returns to the profile after linking", async () => {
        mocks.status = "authenticated";
        mocks.finish.mockResolvedValue({ purpose: "link" });
        await renderCallback();
        expect(container.textContent).toContain("Profile");
    });

    it("resumes the existing authenticator setup", async () => {
        mocks.status = "authenticated";
        mocks.finish.mockResolvedValue({ purpose: "setup", provisioningUri: "otpauth://test" });
        await renderCallback();
        expect(container.textContent).toContain("otpauth://test");
        expect(container.querySelector("output")?.getAttribute("data-query")).toBe("?completed=setup");
    });

    it("does not redeem a cancelled Google flow", async () => {
        await renderCallback("?cancelled=1");
        expect(container.textContent).toContain("cancelled");
        expect(mocks.finish).not.toHaveBeenCalled();
    });

    it("does not submit its parent password form and prevents duplicate startup", async () => {
        const submit = vi.fn();
        const onError = vi.fn();
        mocks.start.mockReturnValue(new Promise(() => {}));
        await act(async () => {
            root.render(
                <form onSubmit={submit}>
                    <GoogleRedirectButton purpose="login" onError={onError} />
                </form>,
            );
        });
        const button = container.querySelector("button")!;
        expect(button.type).toBe("button");
        await act(async () => { button.click(); button.click(); });
        expect(submit).not.toHaveBeenCalled();
        expect(mocks.start).toHaveBeenCalledTimes(1);
        expect(mocks.start).toHaveBeenCalledWith("login", expect.anything());
        expect(onError).toHaveBeenCalledWith(ErrorType.none);
        expect(button.disabled).toBe(true);
    });

    it("does not consume the flow when restoring the session temporarily fails", async () => {
        mocks.status = "error";
        await renderCallback();
        expect(container.textContent).toContain("Connection error");
        expect(container.textContent).toContain("refresh");
        expect(mocks.finish).not.toHaveBeenCalled();
        mocks.status = "authenticated";
        mocks.finish.mockResolvedValue({ purpose: "link" });
        await renderCallback();
        expect(mocks.finish).toHaveBeenCalledTimes(1);
        expect(container.textContent).toContain("Profile");
    });

    it("does not redeem setup again on a refresh of the completed callback", async () => {
        mocks.status = "authenticated";
        await renderCallback("?completed=setup");
        expect(container.textContent).toContain("Two-factor setup was interrupted");
        expect(mocks.finish).not.toHaveBeenCalled();
    });

    it.each(["authenticated", "unauthenticated"])("does not redeem login again on refresh of the 2FA form (%s)", async status => {
        mocks.status = status;
        await renderCallback("?completed=login-2fa");
        expect(container.textContent).toContain("Authentication was interrupted");
        expect(container.textContent).toContain("sign in with Google again");
        expect(mocks.finish).not.toHaveBeenCalled();
        await act(async () => container.querySelector("button")!.click());
        expect(container.querySelector("output")?.getAttribute("data-query")).toBe(
            status === "authenticated" ? "" : "?mode=login",
        );
        expect(container.textContent).toContain(status === "authenticated" ? "Profile" : "Sign in");
    });

    it("warns before a running game is unloaded and respects cancellation", async () => {
        const confirm = vi.fn().mockReturnValue(false);
        vi.stubGlobal("confirm", confirm);
        mocks.start.mockResolvedValue(undefined);
        await act(async () => {
            root.render(
                <ActiveGameContext.Provider value={() => true}>
                    <GoogleRedirectButton purpose="link" onError={vi.fn()} />
                </ActiveGameContext.Provider>,
            );
        });
        const button = container.querySelector("button")!;
        await act(async () => button.click());
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(mocks.start).not.toHaveBeenCalled();
        expect(button.disabled).toBe(false);
        confirm.mockReturnValue(true);
        await act(async () => button.click());
        expect(mocks.start).toHaveBeenCalledWith("link", expect.anything());
    });

    it("resets the busy state after a bfcache restoration", async () => {
        const onBusyChange = vi.fn();
        mocks.start.mockResolvedValue(undefined);
        await act(async () => root.render(
            <GoogleRedirectButton purpose="login" onError={vi.fn()} onBusyChange={onBusyChange} />,
        ));
        const button = container.querySelector("button")!;
        await act(async () => button.click());
        expect(button.disabled).toBe(true);
        const event = new Event("pageshow");
        Object.defineProperty(event, "persisted", { value: true });
        await act(async () => { window.dispatchEvent(event); });
        expect(button.disabled).toBe(false);
        expect(button.textContent).toBe("Continue with Google");
        expect(onBusyChange).toHaveBeenLastCalledWith(false);
        await act(async () => button.click());
        expect(mocks.start).toHaveBeenCalledTimes(2);
    });

    it("aborts an in-flight start when the button is unmounted", async () => {
        const onBusyChange = vi.fn();
        mocks.start.mockReturnValue(new Promise(() => {}));
        await act(async () => root.render(
            <GoogleRedirectButton purpose="setup" onError={vi.fn()} onBusyChange={onBusyChange} />,
        ));
        await act(async () => container.querySelector("button")!.click());
        const signal = mocks.start.mock.calls[0][1] as AbortSignal;
        expect(signal.aborted).toBe(false);
        await act(async () => root.render(null));
        expect(signal.aborted).toBe(true);
        expect(onBusyChange).toHaveBeenLastCalledWith(false);
    });

});
