import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLobbies } from "../contexts/LobbiesContext";
import { RoutePath } from "../utils/utils";
import useBack from "./useBack";

export default function useBackToLobby()
{
    const navigate = useNavigate();
    const goBack = useBack();
    const { auth } = useAuth();
    const { lobbies } = useLobbies();

    return function backToLobby()
    {
        const lobby = Object.values(lobbies).find(
            (lobby) => lobby.members.some(
                (member) => member.user.id === auth.user?.id
            ));
        if (lobby)
            navigate(`${RoutePath.mpLobby}/${lobby.id}`, { replace: true }); // the lobby takes the game's place again
        else
            goBack(RoutePath.mpBrowser); // lobby is gone: leave the game like leaving a lobby
    }
}