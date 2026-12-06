import { useNavigate } from "react-router-dom";
import { ConnectionStatus } from "../../game/network/GameSocket";
import { useAuth } from "../../contexts/AuthContext";
import { useLobbies } from "../../contexts/LobbiesContext";
import { RoutePath } from "../../utils/utils";
import Popup from "../Popup";
import { PopupButtons } from "../ButtonContainers";
import { MossButton } from "../Buttons";

interface IConnectionOverlay
{
    status: ConnectionStatus;
}

export default function ConnectionOverlay({ status }: IConnectionOverlay)
{
    const navigate = useNavigate();
    const { auth } = useAuth();
    const { lobbies } = useLobbies();

    if ( status === ConnectionStatus.CONNECTED )
        return null;

    const message = status === ConnectionStatus.CONNECTING
        ? "Connecting to the game..."
        : "Disconnected from the game.";
    
    function backToLobby()
    {
        const lobby = Object.values(lobbies).find(
            (lobby) => lobby.members.some(
                (member) => member.user.id === auth.user?.id
            ));
        navigate(lobby ? `${RoutePath.mpLobby}/${lobby.id}` : RoutePath.mpBrowser, { replace: true });
    }

    return (
        <Popup>
            <div style={{ textAlign: "center" }}>{message}</div>
            <PopupButtons>
                <MossButton label="Back to lobby" onClick={backToLobby} />
            </PopupButtons>
        </Popup>
    )
}
