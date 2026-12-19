import { ApiError } from "../api/http";


export const MIN_USERNAME_LENGTH = 3;
export const MAX_USERNAME_LENGTH = 50;

export const MIN_LOBBY_NAME_LENGTH = 3;
export const MAX_LOBBY_NAME_LENGTH = 50;


export enum ErrorType
{
    none,
    usernameAlreadyTaken,
    emailAlreadyTaken,
    usernameCannotBeEmpty,
    badUsernameLength,
    usernameContainsInvalChars,
    usernameRequired,
    displayNameCannotBeEmpty,
    displayNameTooLong,
    displayNameInvalid,

    passwordsDontMatch,
    passwordCannotBeEmpty,
    passwordTooShort,
    passwordAlreadySet,

    emailCannotBeEmpty,
    invalidEmail,

    incorrectCreds,
    accountInactive,
    registrationFailed,
    loginRateLimitExceeded,
    registrationRateLimitExceeded,

    googleLoginFailed,
    googleLoginUnavailable,
    googleAccountNotLinked,
    googleNotLinkedToUnlink,
    googleAccountAlreadyLinked,
    googleProviderAlreadyLinked,
    googleLinkFailed,
    googleRegistrationFailed,
    googleEmailConflict,
    googleUnlinkRequiresPassword,
    googleUnlinkFailed,

    avatarBadFileType,
    avatarTooLarge,

    cannotAddSelf,
    cannotRemoveSelf,
    userDoesNotExist,
    userAlreadyFriend,
    noFriendSelected,
    friendRequestAlreadySent,
    friendRequestNotFound,
    friendRequestNotPending,
    friendshipNotFound,
    lobbyNameCannotBeEmpty,
    badLobbyNameLength,
    lobbyNameContainsInvalChars,
    lobbyNameAlreadyExists,
    lobbyDoesNotExist,
    lobbyFull,
    lobbyInviteNotDelivered,
    lobbyInviteAlreadySent,
    lobbyInvitationInvalid,
    lobbyInviteRateLimited,
    lobbyAlreadyMember,
    lobbyAlreadyInAnotherLobby,
    lobbySwitchConfirmationRequired,
    lobbyInviteNotMember,
    lobbyCannotInviteSelf,
    lobbyNotInGame,
    lobbyInGame,

    chatMessageTooLong,
    chatMessageInvalid,
    chatNotFriends,

    currentPasswordRequired,
    invalidCurrentPassword,
    passwordEmailUnavailable,
    passwordEmailConflict,
    passwordUpdateFailed,
    passwordSameAsCurrent,

    twoFactorCodeRequired,
    twoFactorRecoveryCodeRequired,
    invalidTwoFactorCode,
    invalidTwoFactorRecoveryCode,
    twoFactorChallengeInvalid,
    twoFactorNotEnabled,
    twoFactorAlreadyEnabled,
    twoFactorSetupRequired,
    twoFactorRateLimitExceeded,
    twoFactorFailed,
    clipboardCopyFailed,

    noOperatorsSelected,
    offlineGameBlockedByMultiplayer,
    gameStartCheckingSession,
    gameStartSessionUnavailable,
    gameStartCheckingLobby,
    gameStartLobbyUnavailable,

    unknown,
}


export function errorMsg(error: ErrorType): string
{
    switch (error)
    {
        case ErrorType.usernameAlreadyTaken:
            return "Username already taken!";
        case ErrorType.usernameCannotBeEmpty:
            return "Username cannot be empty!";
        case ErrorType.usernameRequired:
            return "Choose a username before continuing.";
        case ErrorType.badUsernameLength:
            return (
                "Username must be between " +
                MIN_USERNAME_LENGTH +
                " and " +
                MAX_USERNAME_LENGTH +
                " characters long!"
            );
        case ErrorType.usernameContainsInvalChars:
            return (
                "Username may only contain letters, numbers " +
                "and the symbols _ . -"
            );
        case ErrorType.displayNameCannotBeEmpty:
            return "Display name cannot be empty.";

        case ErrorType.displayNameTooLong:
            return "Display name cannot be longer than 50 characters.";
        case ErrorType.displayNameInvalid:
            return "Display name contains an invalid character.";
        case ErrorType.passwordsDontMatch:
            return "Passwords don't match!";
        case ErrorType.passwordCannotBeEmpty:
            return "Password cannot be empty!";
        case ErrorType.passwordTooShort:
            return "Password must be at least 8 characters long!";
        case ErrorType.passwordAlreadySet:
            return "A password was already set. Please try again.";
        case ErrorType.emailCannotBeEmpty:
            return "Email cannot be empty!";
        case ErrorType.invalidEmail:
            return "Please enter a valid email address!";
        case ErrorType.emailAlreadyTaken:
            return "Email already registered!";
        case ErrorType.incorrectCreds:
            return "Incorrect email or password!";
        case ErrorType.accountInactive:
            return "This account is inactive.";
        case ErrorType.registrationFailed:
            return "Failed to create account.";
        case ErrorType.loginRateLimitExceeded:
            return (
                "Too many authentication attempts. " +
                "Please try again shortly."
            );
        case ErrorType.registrationRateLimitExceeded:
            return (
                "Too many registration attempts. " +
                "Please try again shortly."
            );
        case ErrorType.googleLoginFailed:
            return "Google login failed.";
        case ErrorType.googleLoginUnavailable:
            return "Google login is currently unavailable.";
        case ErrorType.googleAccountNotLinked:
            return (
                "An account with this email already exists. " +
                "Sign in with email and password, then link " +
                "Google from your profile."
            );
        case ErrorType.googleNotLinkedToUnlink:
            return "Google is not linked to this account.";
        case ErrorType.googleAccountAlreadyLinked:
            return (
                "This Google account is already linked " +
                "to another user."
            );
        case ErrorType.googleProviderAlreadyLinked:
            return (
                "A Google account is already linked " +
                "to this profile."
            );
        case ErrorType.googleLinkFailed:
            return "Failed to link the Google account.";
        case ErrorType.googleRegistrationFailed:
            return "Failed to create an account with Google.";
        case ErrorType.googleEmailConflict:
            return (
                "A Google account with this email is already " +
                "registered under a different Google identity."
            );
        case ErrorType.googleUnlinkRequiresPassword:
            return "Password is required to unlink Google account.";
        case ErrorType.googleUnlinkFailed:
            return "Failed to unlink Google account.";
        
        case ErrorType.avatarBadFileType:
            return "Choose a non-empty JPEG, PNG, or WebP image.";
        case ErrorType.avatarTooLarge:
            return "Avatar must be at most 2 MiB!";
        case ErrorType.cannotAddSelf:
            return "You cannot add yourself as a friend!";
        case ErrorType.cannotRemoveSelf:
            return "You cannot remove yourself as a friend!";
        case ErrorType.userDoesNotExist:
            return "User does not exist!";
        case ErrorType.userAlreadyFriend:
            return "User already in friends list!";
        case ErrorType.noFriendSelected:
            return "Select a friend to invite";
        case ErrorType.friendRequestAlreadySent:
            return "Friend request already sent!";
        case ErrorType.friendRequestNotFound:
            return "This friend request no longer exists.";
        case ErrorType.friendRequestNotPending:
            return "This friend request has already been handled.";
        case ErrorType.friendshipNotFound:
            return "You are not friends with this user.";
        case ErrorType.lobbyNameCannotBeEmpty:
            return "Lobby name cannot be empty!";
        case ErrorType.badLobbyNameLength:
            return (
                "Lobby name must be between " +
                MIN_LOBBY_NAME_LENGTH +
                " and " +
                MAX_LOBBY_NAME_LENGTH +
                " characters long!"
            );
        case ErrorType.lobbyNameContainsInvalChars:
            return (
                "Lobby name may only contain letters, numbers, " +
                "spaces and the symbols _ . -"
            );
        case ErrorType.lobbyNameAlreadyExists:
            return "A lobby with this name already exists!";
        case ErrorType.lobbyDoesNotExist:
            return "This lobby no longer exists.";
        case ErrorType.lobbyFull:
            return "This lobby is full.";
        case ErrorType.lobbyInviteNotDelivered:
            return "Invitation could not be delivered. Your friend may be offline. Try again in 30 seconds.";
        case ErrorType.lobbyInviteAlreadySent:
            return "You already invited this friend recently.";
        case ErrorType.lobbyInvitationInvalid:
            return "This invitation is invalid, expired, or has already been used.";
        case ErrorType.lobbyInviteRateLimited:
            return "You're sending invites too quickly. Try again shortly.";
        case ErrorType.lobbyAlreadyMember:
            return "This user is already a member of the lobby.";
        case ErrorType.lobbyAlreadyInAnotherLobby:
            return "You must leave your current lobby before joining or creating another.";
        case ErrorType.lobbySwitchConfirmationRequired:
            return "Please confirm before leaving your current lobby.";
        case ErrorType.lobbyInviteNotMember:
            return "You are not a member of this lobby.";
        case ErrorType.lobbyCannotInviteSelf:
            return "You cannot invite yourself.";
        case ErrorType.lobbyNotInGame:
            return "The game of this lobby has already ended.";
        
        case ErrorType.chatMessageTooLong:
            return "Message is too long (max 2000 characters).";
        case ErrorType.chatMessageInvalid:
            return "Message must contain text and no invalid characters.";
        case ErrorType.chatNotFriends:
            return "You're no longer friends, so this message wasn't sent.";
        case ErrorType.currentPasswordRequired:
            return "Current password is required.";
        case ErrorType.invalidCurrentPassword:
            return "Current password is incorrect.";
        case ErrorType.passwordEmailUnavailable:
            return "No verified email is available for this account.";
        case ErrorType.passwordEmailConflict:
            return "This email is already used by another password account.";
        case ErrorType.passwordUpdateFailed:
            return "Failed to update password.";
        case ErrorType.passwordSameAsCurrent:
            return "New password must be different from your current password.";
        case ErrorType.twoFactorCodeRequired:
            return "Authentication code is required.";
        case ErrorType.twoFactorRecoveryCodeRequired:
            return "Recovery code is required.";
        case ErrorType.invalidTwoFactorCode:
            return "Invalid or already used authentication code.";
        case ErrorType.invalidTwoFactorRecoveryCode:
            return "Invalid or already used recovery code.";
        case ErrorType.twoFactorChallengeInvalid:
            return (
                "Your login session has expired. " +
                "Go back and sign in again."
            );
        case ErrorType.twoFactorNotEnabled:
            return "Two-factor authentication is not enabled.";
        case ErrorType.twoFactorAlreadyEnabled:
            return "Two-factor authentication is already enabled.";
        case ErrorType.twoFactorSetupRequired:
            return "Two-factor authentication setup is incomplete.";
        case ErrorType.twoFactorRateLimitExceeded:
            return (
                "Too many authentication attempts. " +
                "Please try again shortly."
            );
        case ErrorType.twoFactorFailed:
            return "Two-factor authentication operation failed.";
        case ErrorType.clipboardCopyFailed:
            return "Could not copy to clipboard.";
        case ErrorType.noOperatorsSelected:
            return "You must select at least 1 operator";
        case ErrorType.offlineGameBlockedByMultiplayer:
            return "Leave your current online lobby or game before starting a single-player or local co-op game.";
        case ErrorType.gameStartCheckingSession:
            return "Checking your login session. Please wait.";
        case ErrorType.gameStartSessionUnavailable:
            return "Could not restore your login session. Please refresh and try again.";
        case ErrorType.gameStartCheckingLobby:
            return "Checking your multiplayer lobby membership. Please wait.";
        case ErrorType.gameStartLobbyUnavailable:
            return "Could not check your lobby membership. Please try starting again.";
        case ErrorType.unknown:
            return "Something went wrong!";
        default:
            return "";
    }
}


export function mapAuthApiError(error: unknown): ErrorType
{
    if (!(error instanceof ApiError))
        return ErrorType.unknown;

    switch (error.code)
    {
        case "INVALID_CREDENTIALS":
            return ErrorType.incorrectCreds;
        case "EMAIL_ALREADY_EXISTS":
            return ErrorType.emailAlreadyTaken;
        case "USERNAME_ALREADY_EXISTS":
            return ErrorType.usernameAlreadyTaken;
        case "USERNAME_REQUIRED":
            return ErrorType.usernameRequired;
        case "ACCOUNT_INACTIVE":
            return ErrorType.accountInactive;
        case "AVATAR_BAD_FILE_TYPE":
            return ErrorType.avatarBadFileType;
        case "AVATAR_TOO_LARGE":
            return ErrorType.avatarTooLarge;
        case "REGISTRATION_FAILED":
            return ErrorType.registrationFailed;
        case "LOGIN_RATE_LIMIT_EXCEEDED":
        case "GOOGLE_AUTH_RATE_LIMIT_EXCEEDED":
            return ErrorType.loginRateLimitExceeded;
        case "REGISTRATION_RATE_LIMIT_EXCEEDED":
            return ErrorType.registrationRateLimitExceeded;
        case "GOOGLE_NOT_CONFIGURED":
        case "GOOGLE_AUTH_UNAVAILABLE":
            return ErrorType.googleLoginUnavailable;
        case "INVALID_GOOGLE_CREDENTIALS":
        case "GOOGLE_SUBJECT_MISSING":
        case "GOOGLE_EMAIL_MISSING":
        case "GOOGLE_EMAIL_NOT_VERIFIED":
            return ErrorType.googleLoginFailed;
        case "GOOGLE_ACCOUNT_NOT_LINKED":
            return ErrorType.googleAccountNotLinked;
        case "GOOGLE_NOT_LINKED_TO_UNLINK":
            return ErrorType.googleNotLinkedToUnlink;
        case "GOOGLE_ACCOUNT_ALREADY_LINKED":
            return ErrorType.googleAccountAlreadyLinked;
        case "GOOGLE_PROVIDER_ALREADY_LINKED":
            return ErrorType.googleProviderAlreadyLinked;
        case "GOOGLE_LINK_FAILED":
            return ErrorType.googleLinkFailed;
        case "GOOGLE_REGISTRATION_FAILED":
            return ErrorType.googleRegistrationFailed;
        case "GOOGLE_EMAIL_CONFLICT":
            return ErrorType.googleEmailConflict;
        case "PASSWORD_REQUIRED_TO_UNLINK_GOOGLE":
            return ErrorType.googleUnlinkRequiresPassword;

        case "GOOGLE_UNLINK_FAILED":
            return ErrorType.googleUnlinkFailed;
        case "PASSWORD_REQUIRED":
            return ErrorType.currentPasswordRequired;
        case "INVALID_CURRENT_PASSWORD":
            return ErrorType.invalidCurrentPassword;
        case "PASSWORD_EMAIL_UNAVAILABLE":
            return ErrorType.passwordEmailUnavailable;
        case "PASSWORD_EMAIL_CONFLICT":
            return ErrorType.passwordEmailConflict;
        case "PASSWORD_UPDATE_FAILED":
            return ErrorType.passwordUpdateFailed;
        case "PASSWORD_SAME_AS_CURRENT":
            return ErrorType.passwordSameAsCurrent;
        case "PASSWORD_ALREADY_SET":
            return ErrorType.passwordAlreadySet;
        case "INVALID_TWO_FACTOR_CODE":
            return ErrorType.invalidTwoFactorCode;
        case "INVALID_TWO_FACTOR_RECOVERY_CODE":
            return ErrorType.invalidTwoFactorRecoveryCode;
        case "TWO_FACTOR_CHALLENGE_INVALID":
            return ErrorType.twoFactorChallengeInvalid;
        case "TWO_FACTOR_NOT_ENABLED":
            return ErrorType.twoFactorNotEnabled;
        case "TWO_FACTOR_ALREADY_ENABLED":
            return ErrorType.twoFactorAlreadyEnabled;
        case "TWO_FACTOR_SETUP_REQUIRED":
            return ErrorType.twoFactorSetupRequired;
        case "TWO_FACTOR_RATE_LIMIT_EXCEEDED":
            return ErrorType.twoFactorRateLimitExceeded;
        case "TWO_FACTOR_FAILED":
            return ErrorType.twoFactorFailed;
    }
    if (error.status === 422 && error.validationErrors)
    {
        for (const validationError of error.validationErrors)
        {
            const field = validationError.loc?.[validationError.loc.length - 1];

            switch (field)
            {
                case "email":
                    return ErrorType.invalidEmail;
                case "password":
                case "new_password":
                    return validationError.type === "string_too_short" ? ErrorType.passwordTooShort : ErrorType.unknown;
                case "username":
                    return validationError.type === "string_pattern_mismatch" ? ErrorType.usernameContainsInvalChars : ErrorType.badUsernameLength;
                case "display_name":
                    if (validationError.type === "string_too_long")
                        return ErrorType.displayNameTooLong;
                    return validationError.type === "value_error" ? ErrorType.displayNameInvalid : ErrorType.displayNameCannotBeEmpty;
                case "code":
                    return ErrorType.invalidTwoFactorCode;
                case "recovery_code":
                    return ErrorType.invalidTwoFactorRecoveryCode;
            }
        }
    }

    return ErrorType.unknown;
}

export function mapFriendsApiError(error: unknown): ErrorType
{
    if (!(error instanceof ApiError))
        return ErrorType.unknown;

    switch (error.code)
    {
        case "USER_NOT_FOUND":
            return ErrorType.userDoesNotExist;
        case "CANNOT_ADD_SELF":
            return ErrorType.cannotAddSelf;
        case "CANNOT_REMOVE_SELF":
            return ErrorType.cannotRemoveSelf;
        case "ALREADY_FRIENDS":
            return ErrorType.userAlreadyFriend;
        case "FRIEND_REQUEST_ALREADY_SENT":
            return ErrorType.friendRequestAlreadySent;
        case "FRIEND_REQUEST_NOT_FOUND":
            return ErrorType.friendRequestNotFound;
        case "FRIEND_REQUEST_NOT_PENDING":
            return ErrorType.friendRequestNotPending;
        case "FRIENDSHIP_NOT_FOUND":
            return ErrorType.friendshipNotFound;
    }
    if (error.status === 422)
    {
        const validation = error.validationErrors?.find(item => item.loc?.at(-1) === "username");
        if (validation)
            return validation.type === "string_pattern_mismatch" ? ErrorType.usernameContainsInvalChars : ErrorType.badUsernameLength;
    }
    return ErrorType.unknown;
}

export function mapChatApiError(error: unknown): ErrorType
{
    if (!(error instanceof ApiError))
        return ErrorType.unknown;

    switch (error.code)
    {
        case "NOT_FRIENDS":
            return ErrorType.chatNotFriends;
    }

    if (error.status === 422 && error.validationErrors)
    {
        for (const validationError of error.validationErrors)
        {
            if (validationError.loc?.[validationError.loc.length - 1] === "content")
                return validationError.type === "string_too_long" ? ErrorType.chatMessageTooLong : ErrorType.chatMessageInvalid;
        }
    }

    return ErrorType.unknown;
}

export function mapLobbyApiError(error: unknown): ErrorType
{
    if (!(error instanceof ApiError))
        return ErrorType.unknown;

    switch (error.code)
    {
        case "LOBBY_NAME_ALREADY_EXISTS":
            return ErrorType.lobbyNameAlreadyExists;
        case "LOBBY_NOT_FOUND":
            return ErrorType.lobbyDoesNotExist;
        case "LOBBY_FULL":
            return ErrorType.lobbyFull;
        case "ALREADY_LOBBY_MEMBER":
            return ErrorType.lobbyAlreadyMember;
        case "ALREADY_IN_ANOTHER_LOBBY":
            return ErrorType.lobbyAlreadyInAnotherLobby;
        case "LOBBY_SWITCH_CONFIRMATION_REQUIRED":
            return ErrorType.lobbySwitchConfirmationRequired;
        case "LOBBY_INVITATION_INVALID":
            return ErrorType.lobbyInvitationInvalid;
        case "NOT_LOBBY_MEMBER":
            return ErrorType.lobbyInviteNotMember;
        case "CANNOT_INVITE_SELF":
            return ErrorType.lobbyCannotInviteSelf;
        case "INVITE_ALREADY_SENT":
            return ErrorType.lobbyInviteAlreadySent;
        case "INVITE_RATE_LIMIT_EXCEEDED":
            return ErrorType.lobbyInviteRateLimited;
        case "FRIENDSHIP_NOT_FOUND":
            return ErrorType.friendshipNotFound;
        case "LOBBY_NOT_IN_GAME":
            return ErrorType.lobbyNotInGame;
        case "LOBBY_IN_GAME":
            return ErrorType.lobbyInGame;
    }
    if (error.status === 422)
    {
        const validation = error.validationErrors?.find(item => item.loc?.at(-1) === "name");
        if (validation)
            return validation.type === "string_pattern_mismatch" ? ErrorType.lobbyNameContainsInvalChars : ErrorType.badLobbyNameLength;
    }
    return ErrorType.unknown;
}
