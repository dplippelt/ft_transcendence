import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useLobbies } from "../contexts/LobbiesContext";
import { useAuth } from "../contexts/AuthContext";
import { DEFAULT_OPS_MASK, GameType, getPathToGame } from "../utils/utils";


export default function MultiGameLauncher() {
    const { startedMultiGame, clearStartedMultiGame } = useLobbies();
    const { auth } = useAuth();
    const navigate = useNavigate();

    useEffect(() => {
        if (!startedMultiGame)
            return;

        // A queued launch may arrive just as the current session is cleared.
        if (auth.status !== "authenticated")
        {
            clearStartedMultiGame();
            return;
        }

        navigate(getPathToGame(
            parseInt(DEFAULT_OPS_MASK, 2), 
            GameType.OnlineCoop, 
            startedMultiGame.gameSessionId
        ), { replace: true }); // the game takes the lobby's place in history

        clearStartedMultiGame();

    }, [startedMultiGame, navigate, clearStartedMultiGame, auth.status]);

    return null;
}