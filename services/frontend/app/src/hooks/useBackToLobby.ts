import { useNavigate } from "react-router-dom";
import { useAuth } from "../contexts/AuthContext";
import { useLobbies } from "../contexts/LobbiesContext";
import { RoutePath } from "../utils/utils";

export default function useBackToLobby()
{
    const navigate = useNavigate();
    const { auth } = useAuth();
    const { lobbies } = useLobbies();

    return function backToLobby()
    {
        const lobby = Object.values(lobbies).find(
            (lobby) => lobby.members.some(
                (member) => member.user.id === auth.user?.id
            ));
        navigate(lobby ? `${RoutePath.mpLobby}/${lobby.id}` : RoutePath.mpBrowser, { replace: true });
    }
}