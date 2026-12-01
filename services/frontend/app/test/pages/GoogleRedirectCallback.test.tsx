import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GoogleRedirectCallback from "../../src/pages/Auth/GoogleRedirectCallback";
import GoogleRedirectButton from "../../src/components/GoogleRedirectButton";
import { ErrorType } from "../../src/utils/errors";

const mocks = vi.hoisted(() => ({
    finish: vi.fn(),
    start: vi.fn(),
    status: "unauthenticated",
}));

vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => ({
        auth: { status: mocks.status },
        finishGoogleRedirect: mocks.finish,
        startGoogleRedirect: mocks.start,
    }),
}));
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
    TwoFactorForm: ({ challengeToken }: { challengeToken: string }) => <div>{challengeToken}</div>,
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
    });

    async function renderCallback(query = "") {
        await act(async () => {
            root.render(
                <StrictMode>
                    <MemoryRouter initialEntries={["/auth/google/callback" + query]}>
                        <Routes>
                            <Route path="/auth/google/callback" element={<GoogleRedirectCallback />} />
                            <Route path="/main-menu" element={<div>Main menu</div>} />
                            <Route path="/profile" element={<div>Profile</div>} />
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
        expect(mocks.start).toHaveBeenCalledWith("login");
        expect(onError).toHaveBeenCalledWith(ErrorType.none);
        expect(button.disabled).toBe(true);
    });
});
