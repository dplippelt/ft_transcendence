import { Navigate, Outlet, useLocation, } from "react-router-dom";

import Background from "./Background";
import Page from "./Page";
import { MenuTitle } from "./PageTitle";

import { useAuth } from "../contexts/AuthContext";
import { buildRoute, RouteParamKey, RouteParamValue, RoutePath, } from "../utils/utils";

import styles from "./ProtectedRoute.module.scss";

export default function ProtectedRoute()
{
    const { auth, sessionExpired } = useAuth();
    const location = useLocation();

    // SeesionExpirationHandler owns the redirect and its notice.
    if(sessionExpired || auth.status === "loading")
        return <Background />;

    if (auth.status === "error")
    {
        return (
            <>
                <Background />
                <Page>
                    <MenuTitle title="Connection error" />
                    <p className={styles.text}>
                        Your session could not be restored.<br />
                        Please check the backend connection
                        and refresh the page.
                    </p>
                </Page>
            </>
        );
    }

    if (auth.status !== "authenticated" || !auth.user)
    {
        return (
            <Navigate
                to={buildRoute(RoutePath.auth, { [RouteParamKey.mode]: RouteParamValue.login })}
                state={{ from: location.pathname, }}
                replace
            />
        );
    }

    return <Outlet />;
}
