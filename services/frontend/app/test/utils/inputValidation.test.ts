import { describe, expect, it } from "vitest";
import { ErrorType, mapAuthApiError, mapChatApiError, mapFriendsApiError, mapLobbyApiError } from "../../src/utils/errors";
import { ApiError } from "../../src/api/http";
import { avatarFileError, chatMessageError, displayNameError, passwordError, twoFactorCodeError } from "../../src/utils/inputValidation";

describe("client-side input validation", () => {
    it("preserves the existing password policy and never trims passwords", () => {
        expect(passwordError("")).toBe(ErrorType.passwordCannotBeEmpty);
        expect(passwordError("short", true)).toBe(ErrorType.passwordTooShort);
        expect(passwordError("x")).toBe(ErrorType.none);
        expect(passwordError("x".repeat(300), true)).toBe(ErrorType.none);
        expect(passwordError(" password ", true)).toBe(ErrorType.none);
        expect(passwordError("😀".repeat(4), true)).toBe(ErrorType.passwordTooShort);
        expect(passwordError("😀".repeat(8), true)).toBe(ErrorType.none);
    });

    it("validates TOTP syntax and preserves the server's recovery-code contract", () => {
        expect(twoFactorCodeError("012345")).toBe(ErrorType.none);
        expect(twoFactorCodeError("12345")).toBe(ErrorType.invalidTwoFactorCode);
        expect(twoFactorCodeError("1234567")).toBe(ErrorType.invalidTwoFactorCode);
        expect(twoFactorCodeError("12345a")).toBe(ErrorType.invalidTwoFactorCode);
        expect(twoFactorCodeError(" 012345 ".trim())).toBe(ErrorType.none);
        expect(twoFactorCodeError("１２３４５６")).toBe(ErrorType.invalidTwoFactorCode);
        expect(twoFactorCodeError("abcd efgh-jklm npqr", true)).toBe(ErrorType.none);
        expect(twoFactorCodeError("   ".trim(), true)).toBe(ErrorType.twoFactorRecoveryCodeRequired);
        expect(twoFactorCodeError("a".repeat(65), true)).toBe(ErrorType.invalidTwoFactorRecoveryCode);
    });

    it("validates display name limits after trimming without restricting Unicode names", () => {
        expect(displayNameError("  ".trim())).toBe(ErrorType.displayNameCannotBeEmpty);
        expect(displayNameError("name\0")).toBe(ErrorType.displayNameInvalid);
        expect(displayNameError("😀".repeat(50))).toBe(ErrorType.none);
        expect(displayNameError("a".repeat(51))).toBe(ErrorType.displayNameTooLong);
        expect(displayNameError("  Bell Wong  ".trim())).toBe(ErrorType.none);
    });

    it("checks chat messages before sending", () => {
        expect(chatMessageError("   ", 2000)).toBe(ErrorType.chatMessageInvalid);
        expect(chatMessageError("hello\0", 2000)).toBe(ErrorType.chatMessageInvalid);
        expect(chatMessageError("a".repeat(2001), 2000)).toBe(ErrorType.chatMessageTooLong);
        expect(chatMessageError("😀".repeat(2000), 2000)).toBe(ErrorType.none);
        expect(chatMessageError(" hello ", 2000)).toBe(ErrorType.none);
    });

    it("checks declared file type and size, not actual image bytes", () => {
        expect(avatarFileError(new File(["abc"], "fake.txt", { type: "text/plain" }))).toBe(ErrorType.avatarBadFileType);
        expect(avatarFileError(new File([], "empty.png", { type: "image/png" }))).toBe(ErrorType.avatarBadFileType);
        expect(avatarFileError(new File([new Uint8Array(2 * 1024 * 1024 + 1)], "large.png", { type: "image/png" }))).toBe(ErrorType.avatarTooLarge);
        expect(avatarFileError(new File([new Uint8Array(2 * 1024 * 1024)], "image.png", { type: "image/png" }))).toBe(ErrorType.none);
    });
});

describe("backend validation error messages", () => {
    function validationError(field: string, type: string) {
        return new ApiError(422, "Invalid input", undefined, [{ loc: ["body", field], type }]);
    }

    it("distinguishes invalid username characters from invalid length", () => {
        const patternError = validationError("username", "string_pattern_mismatch");
        expect(mapAuthApiError(patternError)).toBe(ErrorType.usernameContainsInvalChars);
        expect(mapFriendsApiError(patternError)).toBe(ErrorType.usernameContainsInvalChars);
        expect(mapFriendsApiError(validationError("username", "string_too_short"))).toBe(ErrorType.badUsernameLength);
    });

    it("maps invalid lobby names", () => {
        expect(mapLobbyApiError(validationError("name", "string_pattern_mismatch"))).toBe(ErrorType.lobbyNameContainsInvalChars);
        expect(mapLobbyApiError(validationError("name", "string_too_long"))).toBe(ErrorType.badLobbyNameLength);
    });

    it("distinguishes invalid chat content from message length", () => {
        expect(mapChatApiError(validationError("content", "string_too_long"))).toBe(ErrorType.chatMessageTooLong);
        expect(mapChatApiError(validationError("content", "value_error"))).toBe(ErrorType.chatMessageInvalid);
    });

    it("maps invalid display name content to a useful message", () => {
        expect(mapAuthApiError(validationError("display_name", "value_error"))).toBe(ErrorType.displayNameInvalid);
    });
});
