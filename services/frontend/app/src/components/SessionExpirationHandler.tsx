import { useEffect } from "react";
import { matchPath, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import useSessionCleanup from "../hooks/useSessionCleanup";
import { buildRoute, requiresGameLogin, RouteParam, RouteParamKey, RouteParamValue, RoutePath } from "../utils/utils";

// Keep in sync with the routes wrapped by ProtectedRoute in App.tsx.
const protectedRoutes = [
    RoutePath.completeProfile,
    RoutePath.mainMenu,
    RoutePath.multiplayer,
    RoutePath.mpLobby + RouteParam.lobbyID,
    RoutePath.mpBrowser,
    RoutePath.friends,
    RoutePath.profile,
    RoutePath.playerProfile,
    RoutePath.settings,
];

function requiresAuthentication(pathname: string, search: string): boolean
{
    if (pathname === RoutePath.game)
        return requiresGameLogin(new URLSearchParams(search).get(RouteParamKey.type));

    return protectedRoutes.some(route => matchPath(route, pathname) !== null);
}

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

    // navigate to login only from routes that require authentication
    useEffect(() =>
    {
        if (!sessionExpired)
            return;

        // A pending Google login (including its 2FA step) can still succeed
        // even if the previous application's session has expired. Let the
        // callback finish or return to login before consuming this notice.
        if (location.pathname === RoutePath.googleCallback)
            return;

        // Public pages (including login after a redirect) need no further
        // navigation. Acknowledge only after reaching a public route.
        if (!requiresAuthentication(location.pathname, location.search))
        {
            acknowledgeSessionExpiration();
            return;
        }

        const loginRoute = buildRoute(RoutePath.auth, { [RouteParamKey.mode]: RouteParamValue.login });
        navigate(loginRoute, {
            replace: true,
            state: { sessionExpired: true },
        });
    }, [sessionExpired, location, navigate, acknowledgeSessionExpiration]);

    return null;
}
