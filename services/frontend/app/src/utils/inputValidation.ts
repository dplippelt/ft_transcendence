import {
    ErrorType,
    MIN_USERNAME_LENGTH,
    MAX_USERNAME_LENGTH,
    MIN_LOBBY_NAME_LENGTH,
    MAX_LOBBY_NAME_LENGTH,
} from "./errors";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

// Form handlers trim usernames, emails, lobby names, display names and codes
// before validation and submit the same normalized values.
export function usernameError(value: string): ErrorType
{
    if (!value)
        return ErrorType.usernameCannotBeEmpty;
    if (value.length < MIN_USERNAME_LENGTH || value.length > MAX_USERNAME_LENGTH)
        return ErrorType.badUsernameLength;
    if (!/^[a-zA-Z0-9_.-]+$/.test(value))
        return ErrorType.usernameContainsInvalChars;
    return ErrorType.none;
}

export function emailError(value: string): ErrorType
{
    if (!value)
        return ErrorType.emailCannotBeEmpty;
    if (value.includes("\0") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value))
        return ErrorType.invalidEmail;

    const [local, domain] = value.split("@");
    if (local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
        domain.split(".").some(label => !label || label.startsWith("-") || label.endsWith("-")))
        return ErrorType.invalidEmail;

    return ErrorType.none;
}

export function lobbyNameError(value: string): ErrorType
{
    if (!value)
        return ErrorType.lobbyNameCannotBeEmpty;
    if (value.length < MIN_LOBBY_NAME_LENGTH || value.length > MAX_LOBBY_NAME_LENGTH)
        return ErrorType.badLobbyNameLength;
    if (!/^[ a-zA-Z0-9_.-]+$/.test(value))
        return ErrorType.lobbyNameContainsInvalChars;
    return ErrorType.none;
}

// Passwords must not be trimmed.
export function passwordError(value: string, newPassword = false): ErrorType
{
    if (!value)
        return ErrorType.passwordCannotBeEmpty;
    if (newPassword && Array.from(value).length < 8)
        return ErrorType.passwordTooShort;
    return ErrorType.none;
}

export function twoFactorCodeError(value: string, recovery = false): ErrorType
{
    if (!value)
        return recovery ? ErrorType.twoFactorRecoveryCodeRequired : ErrorType.twoFactorCodeRequired;
    // The server already verifies and normalizes recovery codes.
    if (recovery)
        return Array.from(value).length <= 64 ? ErrorType.none : ErrorType.invalidTwoFactorRecoveryCode;
    return /^[0-9]{6}$/.test(value) ? ErrorType.none : ErrorType.invalidTwoFactorCode;
}

export function displayNameError(value: string): ErrorType
{
    if (!value)
        return ErrorType.displayNameCannotBeEmpty;
    if (value.includes("\0"))
        return ErrorType.displayNameInvalid;
    return Array.from(value).length > 50 ? ErrorType.displayNameTooLong : ErrorType.none;
}

export function chatMessageError(value: string, maxLength: number): ErrorType
{
    if (!value.trim() || value.includes("\0"))
        return ErrorType.chatMessageInvalid;
    return Array.from(value).length > maxLength ? ErrorType.chatMessageTooLong : ErrorType.none;
}

export function avatarFileError(file: File): ErrorType
{
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size === 0)
        return ErrorType.avatarBadFileType;
    if (file.size > MAX_AVATAR_BYTES)
        return ErrorType.avatarTooLarge;
    return ErrorType.none;
}
