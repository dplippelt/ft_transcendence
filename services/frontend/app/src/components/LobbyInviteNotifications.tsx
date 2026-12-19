import { startTransition, useContext, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAuth } from "../contexts/AuthContext";
import { ActiveGameContext } from "../contexts/ActiveGameContext";
import { useLobbies, type LobbyInvite } from "../contexts/LobbiesContext";
import { ErrorType, mapLobbyApiError } from "../utils/errors";
import { GameType, RoutePath } from "../utils/utils";
import { MossButton } from "./Buttons";
import ErrorText from "./ErrorText";
import styles from "./LobbyInviteNotifications.module.scss";

interface IInviteNotificationCard
{
    invite: LobbyInvite;
    remainingInvites: number;
}

// A keyed component keeps loading/error state scoped to this invitation.
// When A disappears and B becomes first, B starts with a clean state.
function InviteNotificationCard({ invite, remainingInvites }: IInviteNotificationCard)
{
    const { currentLobby: membership, switchToInvitedLobby, dismissLobbyInvite, lobbySwitchPending, setLobbySwitchPending } = useLobbies();
    const navigate = useNavigate();
    const location = useLocation();
    const hasActiveGame = useContext(ActiveGameContext);
    const [joining, setJoining] = useState(false);
    // lobbySwitchPending is shared, so it also covers a switch started by a
    // previous invitation card that is still in flight.
    const switching = joining || lobbySwitchPending;
    const [confirmation, setConfirmation] = useState<{
        leaveLobby: boolean;
        gameType: GameType | null;
    } | null>(null);

    const currentLobby = membership?.id !== invite.lobby_id ? membership : undefined;
    const [error, setError] = useState<ErrorType>(ErrorType.none);
    const cannotJoin = error === ErrorType.lobbyDoesNotExist || error === ErrorType.lobbyFull || error === ErrorType.lobbyInvitationInvalid;

    function getActiveGameType(): GameType | null
    {
        // Read the live game at click time, including games hidden behind
        // profile/friends pages.
        return [GameType.SinglePlayer, GameType.LocalCoop, GameType.OnlineCoop]
            .find(type => hasActiveGame(type)) ?? null;
    }

    async function accept()
    {
        if (switching)
            return;

        const gameType = getActiveGameType();
        const leaveLobby = Boolean(currentLobby || confirmation?.leaveLobby);

        // A new game or newly discovered membership also needs consent.
        // No API request is made just by opening the confirmation.
        if ((leaveLobby && !confirmation?.leaveLobby) ||
            (gameType !== null && confirmation?.gameType !== gameType))
        {
            setConfirmation({ leaveLobby, gameType });
            setError(ErrorType.none);
            return;
        }

        setJoining(true);
        setError(ErrorType.none);
        // Holds back the old Lobby page's redirect until we have navigated.
        setLobbySwitchPending(true);

        try
        {
            // Confirming closure of a local game is not consent to leave an
            // unknown server-side lobby. Let the server request that separately.
            await switchToInvitedLobby(String(invite.lobby_id), invite.invitation_id, confirmation?.leaveLobby ?? false);
            // Switching from a lobby or game replaces it, so history never leads back to the old lobby.
            const fromLobbyOrGame = location.pathname.startsWith(RoutePath.mpLobby)
                || location.pathname.startsWith(RoutePath.game);
            navigate(`${RoutePath.mpLobby}/${invite.lobby_id}`, { replace: fromLobbyOrGame });
            // React Router applies navigations in a transition. Clearing the flag
            // in the same transition renders both together; a plain update would
            // render first and let the old Lobby page redirect.
            startTransition(() => setLobbySwitchPending(false));
        }
        catch (cause)
        {
            // No navigation to wait for.
            setLobbySwitchPending(false);
            const mapped = mapLobbyApiError(cause);
            if (mapped === ErrorType.lobbySwitchConfirmationRequired)
            {
                // The server found an old membership unknown to this tab.
                setConfirmation({ leaveLobby: true, gameType: getActiveGameType() });
                setError(ErrorType.none);
                return;
            }

            // Keep failed invitations visible so the error can be read.
            setConfirmation(null);
            setError(mapped);
        }
        finally
        {
            setJoining(false);
        }
    }

    function dismiss()
    {
        dismissLobbyInvite(invite.lobby_id);
        setConfirmation(null);
        setError(ErrorType.none);
    }

    const gameLabel = confirmation?.gameType === GameType.SinglePlayer ? "single-player"
        : confirmation?.gameType === GameType.LocalCoop ? "local co-op" : "multiplayer";

    return (
        <aside className={styles.notification} role="status" aria-label="Lobby invitation">
            <strong>Lobby invitation</strong>
            <p>
                {invite.inviter.username ?? invite.inviter.display_name ?? "A friend"}
                {" invited you to "}
                <strong>{invite.lobby_name}</strong>
            </p>
            {confirmation ? (
                <div className={styles.confirmation} role="alertdialog" aria-label="Confirm lobby switch" aria-describedby="switch-confirmation">
                    <p id="switch-confirmation">
                        {confirmation.leaveLobby ? (
                            <>
                                {`Joining ${invite.lobby_name} will leave your current lobby${currentLobby ? ` (${currentLobby.name})` : ""}.`}
                                {currentLobby?.in_game && " You will also leave its running game and won't be able to resume it."}
                                {!currentLobby && " If a game is running there, you will leave it for good."}
                                {confirmation.gameType && (confirmation.gameType !== GameType.OnlineCoop || !currentLobby?.in_game) &&
                                    ` Your current ${gameLabel} game will also be closed.`}
                            </>
                        ) : (
                            `Joining ${invite.lobby_name} will close your current ${gameLabel} game.`
                        )}
                        {confirmation.gameType && confirmation.gameType !== GameType.OnlineCoop && " Your progress will be lost."}
                        {" Continue?"}
                    </p>
                    <div className={styles.actions}>
                        <MossButton label={joining ? "Switching..." : "Leave & join"} disabled={switching} onClick={() => void accept()} />
                        <MossButton label="Cancel" disabled={joining} onClick={() => setConfirmation(null)} />
                    </div>
                </div>
            ) : (
                <>
                    {error !== ErrorType.none && <ErrorText error={error} />}
                    <div className={styles.actions}>
                        <MossButton label={joining ? "Joining..." : "Join"} disabled={switching || cannotJoin} onClick={() => void accept()} />
                        <MossButton label="Dismiss" disabled={joining} onClick={dismiss} />
                    </div>
                </>
            )}
            {remainingInvites > 0 && <small>{remainingInvites} more invitation(s)</small>}
        </aside>
    );
}

// Mounted inside BrowserRouter so invitations are visible on any page,
// not only when the recipient is already browsing lobbies.
export default function LobbyInviteNotifications()
{
    const { auth } = useAuth();
    const { lobbyInvites } = useLobbies();

    if (auth.status !== "authenticated" || lobbyInvites.length === 0)
        return null;

    const invite = lobbyInvites[0];
    return (
        <InviteNotificationCard
            key={invite.invitation_id}
            invite={invite}
            remainingInvites={lobbyInvites.length - 1}
        />
    );
}
