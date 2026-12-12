import { useCallback, useContext } from "react";
import { ActiveGameContext } from "../contexts/ActiveGameContext";
import { useAuth } from "../contexts/AuthContext";
import { useLobbies } from "../contexts/LobbiesContext";
import { ErrorType } from "../utils/errors";
import { GameType } from "../utils/utils";

// The restriction is evaluated at the point of use: ActiveGameContext reads
// the live Phaser instance, not a second copy of the active game state.
export default function useGameStartRestriction()
{
    const { auth } = useAuth();
    const { currentLobby, lobbyListStatus, startedMultiGame, refreshLobbies } = useLobbies();
    const hasActiveGame = useContext(ActiveGameContext);

    const getSinglePlayerRestriction = useCallback((): ErrorType =>
    {
        if (auth.status === "loading")
            return ErrorType.gameStartCheckingSession;
        if (auth.status === "error")
            return ErrorType.gameStartSessionUnavailable;

        if (hasActiveGame(GameType.OnlineCoop) ||
            (auth.status === "authenticated" && (currentLobby || startedMultiGame)))
            return ErrorType.singlePlayerBlockedByMultiplayer;

        if (auth.status === "unauthenticated")
            return ErrorType.none;
        if (!auth.user?.username)
            return ErrorType.usernameRequired;
        if (lobbyListStatus === "loading")
            return ErrorType.gameStartCheckingLobby;
        if (lobbyListStatus === "error")
            return ErrorType.gameStartLobbyUnavailable;

        return ErrorType.none;
    }, [auth.status, auth.user?.username, currentLobby, lobbyListStatus, startedMultiGame, hasActiveGame]);

    return { getSinglePlayerRestriction, refreshLobbies };
}
