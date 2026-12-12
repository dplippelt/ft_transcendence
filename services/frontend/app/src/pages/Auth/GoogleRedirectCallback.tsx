import { useEffect, useRef, useState } from "react";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../../contexts/AuthContext";
import type { GoogleRedirectResult } from "../../contexts/AuthContext";
import { ErrorType, mapAuthApiError } from "../../utils/errors";
import { RoutePath } from "../../utils/utils";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { MenuTitle } from "../../components/PageTitle";
import { MossButton } from "../../components/Buttons";
import ErrorText from "../../components/ErrorText";
import TwoFactorPopup from "../Profile/TwoFactorPopup";
import Popup from "../../components/Popup";
import { TwoFactorForm } from "./Auth";
import useSessionCleanup from "../../hooks/useSessionCleanup";

export default function GoogleRedirectCallback()
{
    const { auth, finishGoogleRedirect } = useAuth();
    const sessionCleanup = useSessionCleanup();
    const beforeSession = auth.status === "authenticated" ? sessionCleanup : undefined;
    const [params, setParams] = useSearchParams();
    const navigate = useNavigate();
    const cancelled = params.has("cancelled");
    const invalid = params.has("error");
    // A non-secret history marker, never the TOTP URI or the challenge token.
    // On refresh, restart the interrupted step instead of redeeming twice.
    const completed = params.get("completed");
    const setupReturned = completed === "setup";
    const flowCompleted = setupReturned || completed === "login-2fa";
    const [result, setResult] = useState<GoogleRedirectResult | null>(null);
    const [error, setError] = useState(ErrorType.none);
    const [finishStarted, setFinishStarted] = useState(false);
    // StrictMode runs effects twice in development. Share the in-flight
    // request so the one-time authorization code is never redeemed twice.
    const request = useRef<Promise<GoogleRedirectResult> | null>(null);

    useEffect(() =>
    {
        if (cancelled || invalid || flowCompleted)
            return;
        if (!request.current && (auth.status === "loading" || auth.status === "error"))
            return;

        request.current ??= Promise.resolve().then(() =>
        {
            setFinishStarted(true);
            return finishGoogleRedirect(beforeSession);
        });
        let active = true;
        void request.current.then(
            response => { if (active) setResult(response); },
            reason => { if (active) setError(mapAuthApiError(reason)); },
        );
        return () => { active = false; };
    }, [auth.status, cancelled, invalid, flowCompleted, finishGoogleRedirect, beforeSession]);

    useEffect(() =>
    {
        let marker: string | undefined;
        if (result?.purpose === "setup")
            marker = "setup";
        else if (result?.purpose === "login" && result.result.requiresTwoFactor)
            marker = "login-2fa";

        if (marker && marker !== completed)
            setParams({ completed: marker }, { replace: true });
    }, [result, completed, setParams]);

    const back = auth.status === "authenticated" ? RoutePath.profile : "/auth?mode=login";
    const goBack = () => navigate(back, { replace: true });
    const restoreFailed = !cancelled && !invalid && !finishStarted && auth.status === "error";

    if (result?.purpose === "login" && !result.result.requiresTwoFactor)
        return <Navigate to={RoutePath.mainMenu} replace />;
    if (result?.purpose === "link")
        return <Navigate to={RoutePath.profile} replace />;

    return (
        <>
            <Background />
            <Page>
                <MenuTitle title={restoreFailed ? "Connection error" : "Google authentication"} />
                {restoreFailed ?
                    <p>
                        Your session could not be restored. Please check the backend
                        connection and refresh this page {flowCompleted
                            ? "before restarting authentication or returning to your profile."
                            : "to continue Google authentication."}
                    </p>
                : cancelled || invalid || error !== ErrorType.none || auth.status === "error" ?
                    <>
                        {cancelled
                            ? <p>Google authentication was cancelled.</p>
                            : <ErrorText error={invalid || error === ErrorType.none ? ErrorType.googleLoginFailed : error} />}
                        <MossButton label="Back" onClick={goBack} />
                    </>
                : flowCompleted && !result && auth.status !== "loading" ?
                    <>
                        {setupReturned
                            ? <p>Two-factor setup was interrupted. Return to your profile. If two-factor
                                authentication is not yet enabled, start setup again.</p>
                            : <p>Authentication was interrupted. Please sign in with Google again.</p>}
                        <MossButton label="Back" onClick={goBack} />
                    </>
                : result?.purpose === "login" && result.result.requiresTwoFactor ?
                    <TwoFactorForm challengeToken={result.result.challengeToken} onBack={goBack}
                        replaceOnSuccess beforeSession={beforeSession} />
                : result?.purpose === "setup" && auth.status === "authenticated" ?
                    <Popup>
                        <TwoFactorPopup initialProvisioningUri={result.provisioningUri} setPopupType={goBack} />
                    </Popup>
                :
                    <p>Completing Google authentication...</p>
                }
            </Page>
        </>
    );
}
