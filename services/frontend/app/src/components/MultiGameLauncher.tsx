import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useLobbies } from "../contexts/LobbiesContext";
import { useAuth } from "../contexts/AuthContext";
import { DEFAULT_OPS_MASK, GameType, getPathToGame, RoutePath } from "../utils/utils";


export default function MultiGameLauncher() {
    const { startedMultiGame, clearStartedMultiGame } = useLobbies();
    const { auth } = useAuth();
    const navigate = useNavigate();
    const { pathname } = useLocation();

    useEffect(() => {
        if (!startedMultiGame)
            return;

        // A queued launch may arrive just as the current session is cleared.
        if (auth.status !== "authenticated")
        {
            clearStartedMultiGame();
            return;
        }

        // From the lobby the game takes its place in history; from any other page
        // (a member can browse away) it is pushed, so "Back to lobby" + Leave returns there.
        navigate(getPathToGame(
            parseInt(DEFAULT_OPS_MASK, 2), 
            GameType.OnlineCoop, 
            startedMultiGame.gameSessionId
        ), { replace: pathname.startsWith(RoutePath.mpLobby) });

        clearStartedMultiGame();

    }, [startedMultiGame, navigate, clearStartedMultiGame, auth.status, pathname]);

    return null;
}