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

export default function GoogleRedirectCallback()
{
    const { auth, finishGoogleRedirect } = useAuth();
    const [params] = useSearchParams();
    const navigate = useNavigate();
    const cancelled = params.has("cancelled");
    const invalid = params.has("error");
    const [result, setResult] = useState<GoogleRedirectResult | null>(null);
    const [error, setError] = useState(ErrorType.none);
    // StrictMode runs effects twice in development. Share the in-flight
    // request so the one-time authorization code is never redeemed twice.
    const request = useRef<Promise<GoogleRedirectResult> | null>(null);

    useEffect(() =>
    {
        if (cancelled || invalid || (!request.current && auth.status === "loading"))
            return;
        if (!request.current && auth.status === "error")
            return;

        request.current ??= finishGoogleRedirect();
        let active = true;
        void request.current.then(
            response => { if (active) setResult(response); },
            reason => { if (active) setError(mapAuthApiError(reason)); },
        );
        return () => { active = false; };
    }, [auth.status, cancelled, invalid, finishGoogleRedirect]);

    const back = auth.status === "authenticated" ? RoutePath.profile : "/auth?mode=login";
    const goBack = () => navigate(back, { replace: true });

    if (result?.purpose === "login" && !result.result.requiresTwoFactor)
        return <Navigate to={RoutePath.mainMenu} replace />;
    if (result?.purpose === "link")
        return <Navigate to={RoutePath.profile} replace />;

    return (
        <>
            <Background />
            <Page>
                <MenuTitle title="Google authentication" />
                {cancelled || invalid || error !== ErrorType.none || auth.status === "error" ?
                    <>
                        {cancelled
                            ? <p>Google authentication was cancelled.</p>
                            : <ErrorText error={invalid || error === ErrorType.none ? ErrorType.googleLoginFailed : error} />
                        }
                        <MossButton label="Back" onClick={goBack} />
                    </>
                : result?.purpose === "login" && result.result.requiresTwoFactor ?
                    <TwoFactorForm challengeToken={result.result.challengeToken} onBack={goBack} />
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
