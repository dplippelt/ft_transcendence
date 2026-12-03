import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Auth, { TwoFactorForm } from "../../src/pages/Auth/Auth";
import TwoFactorPopup from "../../src/pages/Profile/TwoFactorPopup";

const mocks = vi.hoisted(() => ({
    startGoogleRedirect: vi.fn(),
    login: vi.fn(),
    register: vi.fn(),
    loginWithTwoFactor: vi.fn(),
    loginWithRecoveryCode: vi.fn(),
    setupTwoFactor: vi.fn(),
}));
vi.mock("../../src/contexts/AuthContext", () => ({
    useAuth: () => mocks,
    useCurrentUser: () => ({ linked_providers: ["google", "password"], two_factor_enabled: false }),
}));
vi.mock("../../src/components/Background", () => ({ default: () => null }));
vi.mock("../../src/components/Page", () => ({
    default: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));
vi.mock("../../src/components/PageTitle", () => ({
    MenuTitle: ({ title }: { title: string }) => <h1>{title}</h1>,
}));
vi.mock("../../src/components/TextInput", () => {
    const Input = ({ id, setter }: { id: string; setter: (value: string) => void }) =>
        <input id={id} onInput={event => setter(event.currentTarget.value)} />;
    return { TextInput: Input, PasswordInput: Input };
});

describe("Google redirect form coordination", () => {
    let container: HTMLDivElement;
    let root: Root;

    function button(label: string) {
        const match = [...container.querySelectorAll("button")].find(b => b.textContent?.trim() === label);
        if (!match) throw new Error("Missing button: " + label);
        return match;
    }

    beforeEach(() => {
        vi.resetAllMocks();
        globalThis.IS_REACT_ACT_ENVIRONMENT = true;
        container = document.createElement("div");
        document.body.appendChild(container);
        root = createRoot(container);
        mocks.startGoogleRedirect.mockReturnValue(new Promise(() => {}));
    });

    afterEach(async () => {
        await act(async () => root.unmount());
        container.remove();
    });

    it.each(["login", "signup"])("disables competing password actions during Google %s startup", async mode => {
        await act(async () => root.render(
            <MemoryRouter initialEntries={["/auth?mode=" + mode]}><Auth /></MemoryRouter>,
        ));
        await act(async () => {
            const values = mode === "login"
                ? { email: "tester@example.com", password: "Password123!" }
                : { newEmail: "tester@example.com", newUsername: "tester",
                    newPassword: "Password123!", confirmPassword: "Password123!" };
            for (const [id, value] of Object.entries(values)) {
                const input = container.querySelector<HTMLInputElement>("#" + id)!;
                input.value = value;
                input.dispatchEvent(new Event("input", { bubbles: true }));
            }
        });
        await act(async () => button("Continue with Google").click());
        expect(button(mode === "login" ? "Login" : "Sign-up").disabled).toBe(true);
        expect(container.querySelector<HTMLButtonElement>("button[type=submit]")?.disabled).toBe(true);
        expect([...container.querySelectorAll("button")].every(b => b.disabled)).toBe(true);
        await act(async () => {
            container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
        });
        expect(mocks.login).not.toHaveBeenCalled();
        expect(mocks.register).not.toHaveBeenCalled();
    });

    it("disables Back and password verification while Google setup starts", async () => {
        const close = vi.fn();
        await act(async () => root.render(<TwoFactorPopup setPopupType={close} />));
        await act(async () => button("Continue with Google").click());
        expect(button("Back").disabled).toBe(true);
        expect([...container.querySelectorAll("button")].every(b => b.disabled)).toBe(true);
        await act(async () => button("Back").click());
        expect(close).not.toHaveBeenCalled();
        expect(mocks.setupTwoFactor).not.toHaveBeenCalled();
    });

    it("replaces the consumed Google callback after successful two-factor verification", async () => {
        mocks.loginWithTwoFactor.mockResolvedValue(undefined);
        function Menu() {
            const navigate = useNavigate();
            return <button onClick={() => navigate(-1)}>Browser Back</button>;
        }
        await act(async () => root.render(
            <MemoryRouter initialEntries={["/before", "/auth/google/callback"]}>
                <Routes>
                    <Route path="/before" element={<p>Previous page</p>} />
                    <Route path="/auth/google/callback" element={
                        <TwoFactorForm challengeToken="challenge" onBack={vi.fn()} replaceOnSuccess />
                    } />
                    <Route path="/main-menu" element={<Menu />} />
                </Routes>
            </MemoryRouter>,
        ));
        await act(async () => {
            const input = container.querySelector("input")!;
            input.value = "123456";
            input.dispatchEvent(new Event("input", { bubbles: true }));
        });
        await act(async () => button("Continue").click());
        expect(mocks.loginWithTwoFactor).toHaveBeenCalledWith("challenge", "123456", undefined);
        await act(async () => button("Browser Back").click());
        expect(container.textContent).toContain("Previous page");
    });
});
