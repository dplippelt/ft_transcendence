import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import useSessionCleanup from "../hooks/useSessionCleanup";
import { buildRoute, RouteParamKey, RouteParamValue, RoutePath } from "../utils/utils";

export default function SessionExpirationHandler()
{
    const { sessionExpired, acknowledgeSessionExpiration } = useAuth();
    const sessionCleanup = useSessionCleanup();
    const location = useLocation();
    const navigate = useNavigate();

    // clean application state
    useEffect(() =>
    {
        if (sessionExpired)
            sessionCleanup();
    }, [sessionExpired, sessionCleanup]);

    // navigate to login
    useEffect(() =>
    {
        if (!sessionExpired)
            return;

        // A pending Google login (including its 2FA step) can still succeed
        // even if the previous application's session has expired. Let the
        // callback finish or return to login before consuming this notice.
        if (location.pathname === RoutePath.googleCallback)
            return;

        // Wait for the navigation to commit before clearing the flag.
        // Otherwise ProtectedRoute can redirect again without the notice.
        const loginRoute = buildRoute(RoutePath.auth, { [RouteParamKey.mode]: RouteParamValue.login });
        if (location.pathname + location.search === loginRoute && location.state?.sessionExpired === true)
        {
            acknowledgeSessionExpiration();
            return;
        }

        navigate(loginRoute, {
            replace: true,
            state: { sessionExpired: true },
        });
    }, [sessionExpired, location, navigate, acknowledgeSessionExpiration]);

    return null;
}
