import { ErrorType } from "./errors";

export function getValidEmail(email: string): string | ErrorType
{
    const trimmedEmail = email.trim();

    if (trimmedEmail.length === 0)
        return ErrorType.emailCannotBeEmpty;

    if (trimmedEmail.includes("\0") || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail))
        return ErrorType.invalidEmail;

    const [local, domain] = trimmedEmail.split("@");
    if (local.startsWith(".") || local.endsWith(".") || local.includes("..") ||
        domain.split(".").some(label => !label || label.startsWith("-") || label.endsWith("-")))
        return ErrorType.invalidEmail;

    return trimmedEmail;
}
