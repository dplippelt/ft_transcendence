import { describe, expect, it } from "vitest";
import { emailError, usernameError, lobbyNameError } from "../../src/utils/inputValidation";
import { ErrorType } from "../../src/utils/errors";

describe("account and lobby form checks", () => {
    it.each(["user..name@example.com", ".user@example.com", "user.@example.com",
        "user@example..com", "user@-example.com", "user@example-.com", "user\0@example.com",
        "user@@example.com", "user@example"])(
        "rejects invalid email %s", email => {
            expect(emailError(email)).toBe(ErrorType.invalidEmail);
        },
    );
    it.each(["user@example.com", "user+tag@example.com", "josé@example.com", "user!name@example.com"])(
        "preserves acceptance of %s", email => {
            expect(emailError(email)).toBe(ErrorType.none);
        },
    );
    it("validates normalized email, username and lobby name", () => {
        expect(emailError("  user@example.com  ".trim())).toBe(ErrorType.none);
        expect(usernameError("  test_user  ".trim())).toBe(ErrorType.none);
        expect(lobbyNameError("  Team lobby  ".trim())).toBe(ErrorType.none);
    });
    it("reports required values separately from invalid values", () => {
        expect(emailError("   ".trim())).toBe(ErrorType.emailCannotBeEmpty);
        expect(usernameError("   ".trim())).toBe(ErrorType.usernameCannotBeEmpty);
        expect(lobbyNameError("   ".trim())).toBe(ErrorType.lobbyNameCannotBeEmpty);
    });
    it("validates username and lobby name characters and length boundaries", () => {
        expect(usernameError("bad name")).toBe(ErrorType.usernameContainsInvalChars);
        expect(lobbyNameError("bad/name")).toBe(ErrorType.lobbyNameContainsInvalChars);
        for (const value of ["abc", "a".repeat(50)]) {
            expect(usernameError(value)).toBe(ErrorType.none);
            expect(lobbyNameError(value)).toBe(ErrorType.none);
        }
        for (const value of ["ab", "a".repeat(51)]) {
            expect(usernameError(value)).toBe(ErrorType.badUsernameLength);
            expect(lobbyNameError(value)).toBe(ErrorType.badLobbyNameLength);
        }
    });
});
