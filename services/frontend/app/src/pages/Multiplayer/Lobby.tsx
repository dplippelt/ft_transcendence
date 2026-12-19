import React, {
	useEffect,
	useRef,
	useState,
} from "react";
import {
	Link,
	Navigate,
	useLocation,
	useParams,
} from "react-router-dom";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { MenuTitle } from "../../components/PageTitle";
import SideBar from "../../components/SideBar";
import {
	PopupType,
	GameType,
	AvatarSize,
	RoutePath,
	MobilePosition,
	JoinStatus,
	getLobbyDraftKey,
} from "../../utils/utils";
import { BottomButtons, } from "../../components/ButtonContainers";
import { BottomButton, } from "../../components/Buttons";
import styles from "./Lobby.module.scss";
import Avatar from "../../components/Avatar";
import noAvatar from "../../assets/no_avatar.png";
import { LobbyChatHistory, } from "../../components/Chat/ChatHistory";
import { LobbyChatBox, } from "../../components/Chat/ChatBox";
import useIsMobile from "../../hooks/useIsMobile";
import InviteFriendPopup, { type IInvitePopup } from "./LobbyInviteFriendPopup";
import Popup from "../../components/Popup";
import ErrorPopup from "../../components/ErrorPopup";
import {
	useLobbies,
	type LobbyData,
} from "../../contexts/LobbiesContext";

import { useError, } from "../../contexts/ErrorContext";
import { useHistoryTraversal } from "../../contexts/HistoryTraversalContext";
import useBack from "../../hooks/useBack";
import {
	ErrorType,
	mapLobbyApiError,
} from "../../utils/errors";

import { useCurrentUser, } from "../../contexts/AuthContext";
import OperatorSelectionPopup from "../../components/OperatorSelectionPopup";

// How long Start game stays disabled after a start request when the lobby
// never reports the game (e.g. the websocket is down or the request hangs).
const START_PENDING_TIMEOUT_MS = 10_000;

interface IHostButtons
{
	lobbyID: string;
    setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
    setIsExiting: React.Dispatch<React.SetStateAction<boolean>>;
	startPending: boolean;
}

interface IStartGameButton extends IInvitePopup
{
	startPending: boolean;
}

interface IGuestButtons
{
	lobbyID: string;
    setIsExiting: React.Dispatch<React.SetStateAction<boolean>>;
}

interface IPlayer
{
    profileName?: string | null;
	username: string;
	avatar: string;
	alt: string;
}

interface IPlayers
{
	lobbyID: string;
}

interface ILobbyWindow
{
	lobbyID: string;
}

function Player( { profileName, username, avatar, alt }: IPlayer,)
{
	const isMobile = useIsMobile(480);

	const avatarSize = isMobile ? AvatarSize.medium : AvatarSize.large;
	const playerInfo = <>
		<Avatar
			src={avatar}
			alt={alt}
			size={avatarSize}
		/>

		<div className={styles.username}>
			{username}
		</div>
	</>;

	if ( profileName )
		return <Link to={`${RoutePath.profile}/${profileName}`} className={`${styles.player} ${styles.playerLink}`}>{playerInfo}</Link>;

	return <div className={styles.player}>{playerInfo}</div>;
}

function getHost( lobby: LobbyData,)
{
	return lobby.members.find(member => member.role === "host",);
}

function getSecondPlayer(lobby: LobbyData,)
{
	return lobby.members.find(member => member.role === "guest",);
}

function Players({ lobbyID }: IPlayers,)
{
	const { lobbies } = useLobbies();
	const lobby = lobbies[lobbyID];

	if (!lobby)
		return null;

	const host = getHost(lobby);
	const secondPlayer = getSecondPlayer(lobby);

	function username(member: typeof host, fallback: string,)
	{
		if (!member)
			return fallback;
		return (member.user.username ?? member.user.display_name ?? "Unknown");
	}

	return (
		<div className={styles.players}>
			<Player
				profileName={host?.user.username}
				username={ username(host, "Host",) }
				avatar={ host?.user.avatar_url ?? noAvatar }
				alt="Host avatar"
			/>

			<Player
				profileName={secondPlayer?.user.username}
				username={ username(secondPlayer,"Waiting...",) }
				avatar={ secondPlayer ?.user.avatar_url ?? noAvatar }
				alt="Player 2 avatar"
			/>
		</div>
	);
}

function Chat()
{
	return (
		<div className={styles.chat}>
			<LobbyChatHistory/>
			<LobbyChatBox/>
		</div>
	);
}

function LobbyWindow({ lobbyID }: ILobbyWindow,)
{
	return (
		<div className={styles.lobbyWindow}>
			<Players lobbyID={lobbyID} />
			<Chat/>
		</div>
	);
}

function StartGameButton({ lobbyID, setPopupType, startPending }: IStartGameButton)
{
	const { lobbies } = useLobbies();
	const numPlayers = lobbies[lobbyID] ?.members.length ?? 0;

	return (
		<BottomButton
			label="Start game"
			onClick={ () => setPopupType(PopupType.operatorSelection) }
			disabled={numPlayers !== 2 || startPending}
			mobilePosition={ MobilePosition.top }
		/>
	);
}

function ResumeButton({ lobbyID }: ILobbyWindow )
{
    const { setError } = useError();
    const { lobbyResumeGame } = useLobbies();
    const [resumePending, setResumePending] = useState(false);

    async function onResume () {
        if (resumePending)
            return;

        setResumePending(true);
        try
        {
            await lobbyResumeGame(lobbyID);
        }
        catch(error)
        {
            setError(mapLobbyApiError(error));
        }
        finally
        {
            setResumePending(false);
        }
    }
    return <BottomButton label="Resume game" onClick={onResume} disabled={resumePending}/>
}

function LeaveButton({ lobbyID, setIsExiting }: IGuestButtons)
{
	const goBack = useBack();
	const user = useCurrentUser();
	const { setError } = useError();
	const { leaveLobby } = useLobbies();

	async function onLeaveLobby()
    {
        setIsExiting(true);
		try
		{
			await leaveLobby(lobbyID);

			localStorage.removeItem(
				getLobbyDraftKey(
					String(user.id),
					lobbyID,
				),
			);

			goBack(RoutePath.mpBrowser);
		}
		catch (error)
        {
            setIsExiting(false);
			setError(mapLobbyApiError(error),);
		}
	}

	return (
        <BottomButton
            label="Leave lobby"
            onClick={onLeaveLobby}
            mobilePosition={ MobilePosition.bottom }
        />
	);
}

function InviteButton({ lobbyID, setPopupType}: IInvitePopup)
{
	const { lobbies } = useLobbies();
	const numPlayers = lobbies[lobbyID] ?.members.length ?? 0;
    const inviteDisabled = numPlayers >= 2;
    const inGame = lobbies[lobbyID]?.in_game ?? false;

    return (
        <BottomButton
            label="Invite friend"
            onClick={ () => setPopupType(PopupType.inviteFriend,) }
            disabled={inviteDisabled || inGame}
        />
    );
}

function CloseButton({ lobbyID, setIsExiting }: IGuestButtons)
{
	const goBack = useBack();
	const { setError } = useError();
	const user = useCurrentUser();
	const { lobbies, closeLobby } = useLobbies();
	const numPlayers = lobbies[lobbyID] ?.members.length ?? 0;
    const inGame = lobbies[lobbyID]?.in_game ?? false;
    const closeDisabled = inGame && numPlayers > 1;

	async function onCloseLobby()
	{
        if (closeDisabled)
            return;

		setIsExiting(true);

		try
		{
			await closeLobby(lobbyID);

			localStorage.removeItem(
				getLobbyDraftKey(
					String(user.id),
					lobbyID,
				),
			);

			goBack(RoutePath.mpBrowser);
		}
		catch (error)
		{
			setIsExiting(false);
			setError(mapLobbyApiError(error),);
		}
	}

    return (
        <BottomButton
            label="Close lobby"
            onClick={onCloseLobby}
            disabled={closeDisabled}
            mobilePosition={ MobilePosition.bottom }
        />
    );
}

function HostButtons({ lobbyID, setPopupType,  setIsExiting, startPending, }: IHostButtons,)
{
    const { lobbies } = useLobbies();
    const inGame = lobbies[lobbyID]?.in_game ?? false;

	return (
		<BottomButtons>
            <CloseButton lobbyID={lobbyID} setIsExiting={setIsExiting} />
            <LeaveButton lobbyID={lobbyID} setIsExiting={setIsExiting} />
            <InviteButton lobbyID={lobbyID} setPopupType={setPopupType} />
            {inGame
                ? <ResumeButton lobbyID={lobbyID}/>
                : <StartGameButton lobbyID={lobbyID} setPopupType={setPopupType} startPending={startPending} />
            }
		</BottomButtons>
	);
}

function GuestButtons({ lobbyID, setIsExiting  }: IGuestButtons,)
{
	const { lobbies } = useLobbies();
    const inGame = lobbies[lobbyID]?.in_game ?? false;

	return (
		<BottomButtons>
			<LeaveButton lobbyID={lobbyID} setIsExiting={setIsExiting} />
            {inGame && <ResumeButton lobbyID={lobbyID} />}
		</BottomButtons>
	);
}

// goBack(fallback) from useBack, as a component: the <Navigate> equivalent
// for "go back" instead of "go to a path".
// The ref stops StrictMode's double effect from going back twice.
function GoBackRedirect({ fallback }: { fallback: string })
{
	const goBack = useBack();
	const done = useRef(false);

	useEffect(() =>
	{
		if (done.current)
			return;
		done.current = true;
		goBack(fallback);
	}, [goBack, fallback]);

	return <Background/>;
}

export default function Lobby()
{
    const { key } = useLocation();
    // Reset the entry's join status before rendering a different history entry.
    // Without resetting, local states belong to the prev lobby.
    return <LobbyPage key={key} />;
}

function LobbyPage()
{
	const { error, setError } = useError();
	const { lobbies, lobbyListStatus, lobbySwitchPending, loadLobby, joinLobby, lobbyStartGame, } = useLobbies();
	const { lobbyID } = useParams();
	const user = useCurrentUser();
	const location = useLocation();
  const isHistoryTraversal = useHistoryTraversal();
	const lobby = lobbyID ? lobbies[lobbyID] : undefined
	const host = lobby ? getHost(lobby) : undefined;
	const isMember = lobby?.members.some( member => member.user.id === user.id,) ?? false;
  const isHost = host?.user.id === user.id;
  // LobbyPage is keyed by location.key. Capture the entry's initial snapshot
  // so membership changes during a normal visit do not restart the entry effect.
  const [skipHistoryLoad] = useState(() =>
      isHistoryTraversal && lobbyListStatus === "ready" && !isMember);
	const [isExiting, setIsExiting] = useState(false);
	const [joinStatus, setJoinStatus,] = useState<JoinStatus>(JoinStatus.pending,);
	const [popupType,setPopupType,] = useState<PopupType>(PopupType.none,);
	const [startPending, setStartPending] = useState(false);
	const startTimeoutRef = useRef<number | undefined>(undefined);
	const inGame = lobby?.in_game ?? false;
	const canStartGame = lobby?.members.length === 2 && !inGame;

	if (popupType === PopupType.operatorSelection && !canStartGame)
		setPopupType(PopupType.none);

	// A start stays pending until the lobby reports the game, so Start game
	// can't send a second request in between. The timeout re-enables it if
	// that report never comes or the request hangs.
	if (startPending && inGame)
		setStartPending(false);

	useEffect(() => () => window.clearTimeout(startTimeoutRef.current), []);

	async function startOnlineGame(ops: number)
	{
		if (startPending)
			return;

		setStartPending(true);
		window.clearTimeout(startTimeoutRef.current);
		startTimeoutRef.current = window.setTimeout(() => setStartPending(false), START_PENDING_TIMEOUT_MS);
		try
		{
			await lobbyStartGame(lobbyID!, ops);
			setPopupType(PopupType.none);
		}
		catch (error)
		{
			window.clearTimeout(startTimeoutRef.current);
			setStartPending(false);
			setPopupType(PopupType.none);
			setError(mapLobbyApiError(error));
		}
	}

	useEffect(() =>
	{
		if (!lobbyID)
		{
			setError(ErrorType.lobbyDoesNotExist,);
			setJoinStatus(JoinStatus.failed,);
			return;
		}
        // A history entry cannot create a new membership. If the current
        // snapshot already confirms no membership, avoid an unnecessary GET.
        if (skipHistoryLoad)
        {
            setJoinStatus(JoinStatus.failed);
            return;
        }
		let cancelled = false;

		async function enterLobby()
		{
			try
			{
                const loadedLobby = await loadLobby( lobbyID!, );

                if (cancelled)
                    return;

				const alreadyMember = loadedLobby.members.some( member => member.user.id === user.id,);

				if (!alreadyMember)
                {
                    // Visiting an old history entry is not an explicit Join.
                    if (isHistoryTraversal)
                    {
                        setJoinStatus(JoinStatus.failed);
                        return;
                    }
                    await joinLobby(lobbyID!);
                }

				if (!cancelled)
				{
					setJoinStatus(JoinStatus.ok,);
				}
			}
			catch (error)
			{
				if (cancelled)
					return;
                const mapped = mapLobbyApiError(error);
                // The lobby may have disappeared since the last snapshot.
                // Only silence the expected not-found error on history traversal.
                if (!isHistoryTraversal || mapped !== ErrorType.lobbyDoesNotExist)
                    setError(mapped);
				setJoinStatus(JoinStatus.failed,);
			}
		}

		void enterLobby();

		return () =>
		{
			cancelled = true;
		};
	}, [lobbyID, user.id, loadLobby, joinLobby, setError, isHistoryTraversal, skipHistoryLoad]);

	if (isExiting)
        return <Background/>;

    if (joinStatus === JoinStatus.pending)
        return <Background/>;

    // Accepting an invitation replaces this entry with the new lobby. The old
    // lobby's membership update can arrive first: don't go back meanwhile.
    if (lobbySwitchPending && (!lobby || !isMember))
        return <Background/>;

    if (joinStatus === JoinStatus.ok && !isMember)
    {
        const path = location.state?.from ?? RoutePath.mainMenu;
        return <GoBackRedirect fallback={path} />;
    }

    if (joinStatus === JoinStatus.failed)
    {
        // Replace a stale entry rather than stepping back again (which can
        // skip pages or repeatedly bounce between invalid history entries).
        return isHistoryTraversal
            ? <Navigate to={RoutePath.mpBrowser} replace />
            : <GoBackRedirect fallback={RoutePath.mpBrowser} />;
    }

    if (!lobby)
    {
        const path = location.state?.from ?? RoutePath.mainMenu;
        return <GoBackRedirect fallback={path} />;
    }

	return (
		<>
			<Background/>

			<Page>
				<MenuTitle title="Lobby" />

				<LobbyWindow lobbyID={lobbyID!} />

				{
					isHost &&
						<HostButtons
							lobbyID={ lobbyID! }
							setPopupType={ setPopupType }
							setIsExiting={ setIsExiting }
							startPending={ startPending }
						/>
				}

                {
                    isMember && !isHost &&
                        <GuestButtons
                            lobbyID={lobbyID!}
                            setIsExiting={setIsExiting}
                        />
                }

				<SideBar/>

				{
                    error !== ErrorType.none ?
                        <Popup>
                            <ErrorPopup/>
                        </Popup>
                    :
                    popupType === PopupType.inviteFriend ?
                        <Popup>
                            <InviteFriendPopup
                                lobbyID={lobbyID!}
                                setPopupType={setPopupType}
                            />
                        </Popup>
                    :
                    popupType === PopupType.operatorSelection && isHost &&
                        <Popup>
                            <OperatorSelectionPopup
                                gameType={GameType.OnlineCoop}
                                setPopupType={setPopupType}
                                onStart={ops => void startOnlineGame(ops)}
                                pending={startPending}
                            />
                        </Popup>
                }
			</Page>
		</>
	);
}
