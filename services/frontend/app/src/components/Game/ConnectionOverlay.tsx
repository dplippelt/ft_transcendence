import { GameConnectionStatus } from "../../utils/utils";
import Popup from "../Popup";
import { PopupButtons } from "../ButtonContainers";
import { MossButton } from "../Buttons";
import useBackToLobby from "../../hooks/useBackToLobby";

interface IConnectionOverlay
{
    status: GameConnectionStatus;
}

export default function ConnectionOverlay({ status }: IConnectionOverlay)
{
    const backToLobby = useBackToLobby();

    if ( status === GameConnectionStatus.connected )
        return null;

    const message = status === GameConnectionStatus.connecting
        ? "Connecting to the game..."
        : "Disconnected from the game.";
    
    return (
        <Popup>
            <div style={{ textAlign: "center" }}>{message}</div>
            <PopupButtons>
                <MossButton label="Back to lobby" onClick={backToLobby} />
            </PopupButtons>
        </Popup>
    )
}
