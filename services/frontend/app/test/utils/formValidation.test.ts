import { describe, expect, it } from "vitest";
import { getValidEmail } from "../../src/utils/emailCheck";
import { getValidUsername } from "../../src/utils/usernameCheck";
import { getValidLobbyName } from "../../src/utils/lobbyNameCheck";
import { ErrorType } from "../../src/utils/errors";

describe("account and lobby form checks", () => {
    it.each(["user..name@example.com", ".user@example.com", "user@example..com",
        "user@-example.com", "user\0@example.com"])(
        "rejects invalid email %s", email => {
            expect(getValidEmail(email)).toBe(ErrorType.invalidEmail);
        },
    );
    it("accepts valid email and normalizes surrounding whitespace", () => {
        expect(getValidEmail("  user@example.com  ")).toBe("user@example.com");
    });
    it("validates usernames and lobby names consistently", () => {
        expect(getValidUsername("  test_user  ")).toBe("test_user");
        expect(getValidUsername("bad name")).toBe(ErrorType.usernameContainsInvalChars);
        expect(getValidLobbyName("  Team lobby  ")).toBe("Team lobby");
        expect(getValidLobbyName("bad/name")).toBe(ErrorType.lobbyNameContainsInvalChars);
    });
});
