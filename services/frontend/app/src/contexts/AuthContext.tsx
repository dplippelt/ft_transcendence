import {createContext, useContext, useEffect, useCallback, useRef, useState,} from "react";
import type { ReactNode } from "react";

import {
    loginUser,
    registerUser,
    getCurrentUser,
    startGoogleRedirect as startGoogleRedirectRequest,
    finishGoogleRedirect as finishGoogleRedirectRequest,
    unlinkGoogleAccount,
    updateUser,
    updatePassword as updatePasswordRequest,
    updateAvatar as updateAvatarRequest,
    loginWithTwoFactor as loginWithTwoFactorRequest,
    loginWithRecoveryCode as loginWithRecoveryCodeRequest,
    setupTwoFactor as setupTwoFactorRequest,
    confirmTwoFactor as confirmTwoFactorRequest,
    disableTwoFactor as disableTwoFactorRequest,
    regenerateTwoFactorRecoveryCodes as regenerateTwoFactorRecoveryCodesRequest,
} from "../api/authApi";
import { deleteAccount as deleteAccountRequest } from "../api/usersApi";

import type {
    AuthUser,
    LoginRequest,
    LoginResponse,
    GoogleRedirectPurpose,
    RegisterRequest,
    UpdateUserRequest,
    PasswordUpdateRequest,
    TwoFactorSetupRequest,
    TwoFactorSetupResponse,
} from "../api/authApi";

import { ApiError, subscribeSessionInvalidation } from "../api/http";

const ACCESS_TOKEN_KEY = "accessToken";

type AuthStatus =
    | "loading"
    | "authenticated"
    | "unauthenticated"
    | "error";

export type LoginResult =
    | { requiresTwoFactor: false }
    | { requiresTwoFactor: true; challengeToken: string };

export interface IAuth
{
    accessToken: string | null;
    user: AuthUser | null;
    status: AuthStatus;
}

export type GoogleRedirectResult =
    | { purpose: "login"; result: LoginResult }
    | { purpose: "link" }
    | { purpose: "setup"; provisioningUri: string };

interface IAuthContext
{
	auth: IAuth;
    login: (credentials: LoginRequest) => Promise<LoginResult>;
	register: (userData: RegisterRequest) => Promise<LoginResult>;
    startGoogleRedirect: (purpose: GoogleRedirectPurpose, signal?: AbortSignal) => Promise<void>;
    finishGoogleRedirect: (beforeSession?: () => void) => Promise<GoogleRedirectResult>;
    loginWithTwoFactor: (challengeToken: string, code: string, beforeSession?: () => void) => Promise<void>;
    loginWithRecoveryCode: (challengeToken: string, recoveryCode: string, beforeSession?: () => void) => Promise<void>;
    setupTwoFactor: (data: TwoFactorSetupRequest) => Promise<TwoFactorSetupResponse>;
    confirmTwoFactor: (code: string,) => Promise<string[]>;
    disableTwoFactor: (code: string,) => Promise<void>;
    regenerateTwoFactorRecoveryCodes: (code: string,) => Promise<string[]>;
    updateProfile: (data: UpdateUserRequest) => Promise<void>;
    updatePassword: (data: PasswordUpdateRequest) => Promise<void>;
    updateAvatar: (avatar: File) => Promise<void>;
    unlinkGoogle: () => Promise<void>;
    deleteAccount: () => Promise<void>;
    logout: () => void;
    sessionExpired: boolean;
    acknowledgeSessionExpiration: () => void;
}

const AuthContext = createContext<IAuthContext | null>(null);

export function useCurrentUser(): AuthUser
{
	const { auth } = useAuth();

	if (!auth.user)
		throw new Error("useCurrentUser() requires an authenticated user");

	return auth.user;
}

export default function AuthProvider( { children } : {children: ReactNode} )
{
    const [accessToken, setAccessToken] = useState<string | null>(() =>
		localStorage.getItem(ACCESS_TOKEN_KEY),
	);

    const [user, setUser] = useState<AuthUser | null>(null);
    const [status, setStatus] = useState<AuthStatus>("loading");
    const [sessionExpired, setSessionExpired] = useState(false);
    const sessionToken = useRef(accessToken);
    // Only the most recent session attempt may update authentication state.
    const sessionGeneration = useRef(0);

    const clearSession = useCallback((expired: boolean) => {
        sessionGeneration.current++;
        // Another tab may already have stored a newer token. And expired request
        // from this tab must not erase that newer credential.
        if (!expired || localStorage.getItem(ACCESS_TOKEN_KEY) === sessionToken.current)
            localStorage.removeItem(ACCESS_TOKEN_KEY)
        sessionToken.current = null;
        setSessionExpired(expired);
        setAccessToken(null);
        setUser(null);
        setStatus("unauthenticated");
    }, []);

    const logout = useCallback(() => clearSession(false), [clearSession]);
    const expireSession = useCallback(() => clearSession(true), [clearSession]);
    const acknowledgeSessionExpiration = useCallback(() => setSessionExpired(false), []);

    useEffect(() =>
    {
        const unsubscribe = subscribeSessionInvalidation(token =>
        {
            if (sessionToken.current === token)
                expireSession();
        });
        return unsubscribe;
    }, [expireSession]);

    // expired/invalid token/inactive account -> logout, network/backend 500/temporary restart -> preserve token
    const establishSession = useCallback(async (token: string, beforeSession?: () => void) =>
    {
        const generation = ++sessionGeneration.current;
        beforeSession?.();
        setStatus("loading");

        localStorage.setItem(ACCESS_TOKEN_KEY, token);
        setAccessToken(token);

        try
        {
            const currentUser = await getCurrentUser(token);
            if (generation !== sessionGeneration.current)
                return;
            setUser(currentUser);
            setStatus("authenticated");
            setSessionExpired(false);
            sessionToken.current = token;
        }
        catch (error)
        {
            if (generation !== sessionGeneration.current)
                return;
            if (error instanceof ApiError && (error.status === 401 || error.status === 403))
                expireSession();
            else
                setStatus("error");
            throw error;
        }
    }, [expireSession]);

    const handleLoginResponse = useCallback(async (response: LoginResponse, beforeSession?: () => void): Promise<LoginResult> =>
    {
        if ("requires_two_factor" in response)
        {
            return {
                requiresTwoFactor: true,
                challengeToken: response.challenge_token,
            };
        }
    
        await establishSession(response.access_token, beforeSession);
    
        return {
            requiresTwoFactor: false,
        };
    }, [establishSession]);

    const login = useCallback(async (credentials: LoginRequest): Promise<LoginResult> =>
    {
        const response = await loginUser(credentials);
        return handleLoginResponse(response);
    }, [handleLoginResponse]);

    const register = useCallback(async (userData: RegisterRequest): Promise<LoginResult> =>
    {
        await registerUser(userData);

        return login({
            email: userData.email,
            password: userData.password,
        });
    }, [login]);

    const setupTwoFactor = useCallback(async (data: TwoFactorSetupRequest): Promise<TwoFactorSetupResponse> =>
    {
        if (!accessToken)
            throw new Error("No authenticated session");

        return setupTwoFactorRequest(data, accessToken);
    }, [accessToken]);

    const confirmTwoFactor = useCallback(async (code: string): Promise<string[]> =>
    {
        if (!accessToken)
            throw new Error("No authenticated session");
        const response = await confirmTwoFactorRequest({ code }, accessToken);
        setUser(response.user);
        return response.recovery_codes;
    }, [accessToken]);

    const startGoogleRedirect = useCallback(async (purpose: GoogleRedirectPurpose, signal?: AbortSignal) =>
    {
        if (purpose !== "login" && (!accessToken || status !== "authenticated"))
            throw new Error("No authenticated session");

        const response = await startGoogleRedirectRequest(
            purpose, purpose === "login" ? undefined : accessToken ?? undefined, signal,
        );
        // Aborting fetch alone cannot prevent a redirect if the response
        // was already received before the caller unmounted.
        if (!signal?.aborted)
            window.location.assign(response.authorization_url);
    }, [accessToken, status]);

    const finishGoogleRedirect = useCallback(async (beforeSession?: () => void): Promise<GoogleRedirectResult> =>
    {
        const response = await finishGoogleRedirectRequest(accessToken ?? undefined);
        if (response.purpose === "login")
        {
            // Preserve any existing session until the new login (including 2FA) succeeds.
            return { purpose: "login", result: await handleLoginResponse(response.login, beforeSession) };
        }
        if (response.purpose === "link")
        {
            setUser(response.user);
            return { purpose: "link" };
        }
        return { purpose: "setup", provisioningUri: response.setup.provisioning_uri };
    }, [accessToken, handleLoginResponse]);

    useEffect(() =>
    {
        const storedToken = localStorage.getItem(ACCESS_TOKEN_KEY);
        if (!storedToken)
        {
            setStatus("unauthenticated");
            return;
        }

        void establishSession(storedToken).catch(() => {
            // Auth state is handled by establishSession.
        });
    }, [establishSession]);

    const loginWithTwoFactor = useCallback(async (challengeToken: string, code: string, beforeSession?: () => void) =>
    {
        const response = await loginWithTwoFactorRequest({
            challenge_token: challengeToken,
            code: code,
        });
        await establishSession(response.access_token, beforeSession);
    }, [establishSession]);

    const loginWithRecoveryCode = useCallback(async (challengeToken: string, recoveryCode: string, beforeSession?: () => void) =>
    {
        const response = await loginWithRecoveryCodeRequest({
            challenge_token: challengeToken,
            recovery_code: recoveryCode,
        });
        await establishSession(response.access_token, beforeSession);
    }, [establishSession]);

    const disableTwoFactor = useCallback(async (code: string,): Promise<void> => {
        if (!accessToken)
            throw new Error("No authenticated session");
        const updatedUser = await disableTwoFactorRequest({ code }, accessToken);
        setUser(updatedUser);
    }, [accessToken]);

    const regenerateTwoFactorRecoveryCodes = useCallback(async (code: string,): Promise<string[]> =>
    {
        if (!accessToken)
            throw new Error("No authenticated session");
        const response = await regenerateTwoFactorRecoveryCodesRequest({ code }, accessToken);
        return response.recovery_codes;
    }, [accessToken]);

    const auth: IAuth = {accessToken, user,status,};
    
    const updateProfile = useCallback(async (data: UpdateUserRequest) =>
    {
        if (!accessToken || !user)
            throw new Error("No authenticated session");
    
        const updatedUser = await updateUser(
            data,
            accessToken,
        );
    
        setUser(updatedUser);
    }, [accessToken, user]);

    const updateAvatar = useCallback(async (avatar: File) =>
    {
        if (!accessToken || !user)
            throw new Error("No authenticated session");

        const updateUser = await updateAvatarRequest(
            user.id,
            avatar,
            accessToken,
        );

        setUser(updateUser);
    }, [accessToken, user]);
    
    const deleteAccount = useCallback(async () =>
    {
        if (!accessToken || !user)
            throw new Error("No authenticated session");

        await deleteAccountRequest(user.id, accessToken);
        logout();
    }, [accessToken, user, logout]);

    const unlinkGoogle = useCallback(async () =>
    {
        if (!accessToken)
            throw new Error("No authenticated session");
        const updatedUser = await unlinkGoogleAccount(
            accessToken,
        );
        setUser(updatedUser);
    }, [accessToken]);

    const refreshUser = useCallback(async () =>
        {
            if (!accessToken)
                return;
            const refreshedUser = await getCurrentUser(accessToken,);
            setUser(refreshedUser);
        }, [accessToken]);

    const updatePassword = useCallback(async (data: PasswordUpdateRequest) =>
    {
        if (!accessToken)
            throw new Error("No authenticated session");
        try
        {
            const updatedUser = await updatePasswordRequest(
                data,
                accessToken,
            );
    
            setUser(updatedUser);
        }
        catch (error)
        {
            if (error instanceof ApiError && (error.code === "PASSWORD_ALREADY_SET"))
            {
                await refreshUser();
            }
            throw error;
        }
    }, [accessToken, refreshUser]);


	return (
		<AuthContext.Provider
			value=
			{{
                auth,
                login,
                register,
                startGoogleRedirect,
                finishGoogleRedirect,
                loginWithTwoFactor,
                loginWithRecoveryCode,
                setupTwoFactor,
                confirmTwoFactor,
                disableTwoFactor,
                regenerateTwoFactorRecoveryCodes,
                unlinkGoogle,
                deleteAccount,
                logout,
                sessionExpired,
                acknowledgeSessionExpiration,
                updateProfile,
                updatePassword,
                updateAvatar,
			}}
		>
			{children}
		</AuthContext.Provider>
	);
}

// import and use useAuth() anywhere you want to reference or change Auth values.
export function useAuth(): IAuthContext
{
	const context = useContext(AuthContext);

	if (!context)
		throw new Error("useAuth() must be used within AuthProvider");

	return context;
}
