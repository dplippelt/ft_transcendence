import { ErrorType } from "./errors";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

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
    const code = value.trim();
    if (!code)
        return recovery ? ErrorType.twoFactorRecoveryCodeRequired : ErrorType.twoFactorCodeRequired;
    // The server already verifies and normalizes recovery codes.
    if (recovery)
        return Array.from(code).length <= 64 ? ErrorType.none : ErrorType.invalidTwoFactorRecoveryCode;
    return /^[0-9]{6}$/.test(code) ? ErrorType.none : ErrorType.invalidTwoFactorCode;
}

export function displayNameError(value: string): ErrorType
{
    const name = value.trim();
    if (!name)
        return ErrorType.displayNameCannotBeEmpty;
    if (name.includes("\0"))
        return ErrorType.displayNameInvalid;
    return Array.from(name).length > 50 ? ErrorType.displayNameTooLong : ErrorType.none;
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
