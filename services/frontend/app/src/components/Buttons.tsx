import { useNavigate } from "react-router-dom";
import type React from "react";
import styles from "./Buttons.module.scss";
import { PopupType, AvatarSize, MobilePosition, RoutePath, SortBy } from "../utils/utils";
import { ArrowDown01, ArrowDown10, ArrowDownAZ, ArrowDownZA, ChevronLeft, Dot, Menu, CircleUserRound, MessageCircle, MessageCircleWarning, RefreshCcw, SendHorizontal, UserMinus, UserPlus, User } from "lucide-react";
import Avatar from "./Avatar";
import { useChatHistory } from "../contexts/ChatHistoryContext";
import { useLobbies } from "../contexts/LobbiesContext";
import { useAuth, useCurrentUser } from "../contexts/AuthContext";
import useBack from "../hooks/useBack";

interface IMenuButton
{
	label: string;
	onClick: () => void;
}

interface IMossButton
{
	label: string;
	onClick?: () => void;
	extraStyling?: string;
	disabled?: boolean;
	mobilePosition?: string;
	type?: "button" | "submit" | "reset";
}

interface IBottomButton
{
	label: string;
	onClick: () => void;
	disabled?: boolean;
	mobilePosition?: string;
}

type IBackButton =
	|	{ fallback: string; to?: never; }
	|	{ to: string; fallback?: never; };

interface IEditButton
{
	popupType: PopupType;
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

interface ITextButton
{
	label: string;
	onClick: () => void;
	extraStyling?: string;
	disabled?: boolean;
}

interface IFriendButton
{
	username: string;
	friendID: string;
	avatar: string;
	isOnline: boolean;
	panel: boolean;
	onClick: () => void;
}

interface ISendButton
{
	onClick: () => void;
}

interface IActionButton
{
	onClick: () => void;
}

interface IRequestButton
{
	requestCount: number;
	onClick: () => void;
}

interface IOpenSideBarButton
{
	hasNewMsg: boolean;
	requestCount: number;
	onClick: () => void;
}

interface ISideBarBackButton
{
	onClick: () => void;
}

interface IJoinButton
{
	lobbyID: string;
}

interface IColumnButton
{
	label: string;
	onClick: () => void;
	sortBy?: SortBy;
	extraStyling?: string;
}

interface IRefreshButton
{
	onClick: () => void;
}

interface IOpenGameMenuButton
{
	onClick: () => void;
}

export function MenuButton( { label, onClick } : IMenuButton )
{
	return <button className={styles.menuButton} type="button" onClick={onClick}>{label}</button>
}

export function GameMenuButton( { label, onClick } : IMenuButton )
{
	return <button className={styles.gameMenuButton} type="button" onClick={onClick}>{label}</button>
}

export function MossButton( { label, onClick, extraStyling="", disabled=false, mobilePosition="", type="button" } : IMossButton )
{
	return <button className={`${styles.mossButton} ${extraStyling} ${mobilePosition}`} type={type} disabled={disabled} onClick={onClick}>{label}</button>;
}

export function BottomButton( { label, onClick, disabled=false, mobilePosition="" } : IBottomButton )
{
	return <button className={`${styles.bottomButton} ${mobilePosition}`} type="button" disabled={disabled} onClick={onClick}>{label}</button>;
}

// BackButton accepts exactly one of `to` or `fallback`:
// - `to`:				always navigates to that path.
// - `fallback`:	uses goBack(), which navigates back in the React Router history
//								(navigate(-1)) if there is one, otherwise to the fallback path.
// Passing both (or neither) is a type error: the IBackButton union marks the
// other prop as `never` in each branch.
export function BackButton( { fallback, to } : IBackButton )
{
	const navigate = useNavigate();
	const goBack = useBack();

	function onClick()
	{
		if ( to )
			navigate(to, { replace: true });
		else
			goBack(fallback!);
	}

	return <BottomButton label="Back" onClick={onClick} mobilePosition={MobilePosition.bottom} />;
}

export function EditButton( { popupType, setPopupType } : IEditButton )
{
	return <MossButton label="Edit" onClick={ () => setPopupType(popupType) } extraStyling={styles.editButton}/>;
}

export function TextButton( { label, onClick, extraStyling="", disabled=false } : ITextButton )
{
	return <button className={`${styles.textButton} ${extraStyling}`} type="button" disabled={disabled} onClick={onClick}>{label}</button>
}

export function SendButton( { onClick } : ISendButton )
{
	return (
		<button className={styles.sendButton} type="button" aria-label="Send message" title="Send"  onClick={onClick}>
			<SendHorizontal />
		</button>
	);
}

export function FriendButton( { username, friendID, avatar, isOnline, panel, onClick } : IFriendButton )
{
	const { countUnreadMsg } = useChatHistory();
	const numUnreadMsg = countUnreadMsg(friendID);

	function usernameStyle() : string
	{
		let usernameStyle = styles.friendUsername;

		if ( numUnreadMsg )
			usernameStyle += " " + styles.friendUnread;

		return usernameStyle;
	}

	return (
		<button className={styles.friendButton} type="button" title="Open chat" onClick={onClick}>
			<Avatar src={avatar} alt={`${username}'s avatar`} size={AvatarSize.smaller} />
			<span className={`${styles.presenceIndicator} ${isOnline ? styles.online : styles.offline}`} aria-label={isOnline ? "Online" : "Offline"} title={isOnline ? "Online" : "Offline"} />
			<div className={usernameStyle()}>{username}</div>
			{ !panel && numUnreadMsg !== 0 && <div className={usernameStyle()}>{"(" + (numUnreadMsg > 99 ? "99+" : numUnreadMsg) + ")"}</div> }
			{ panel && numUnreadMsg !== 0 && <Dot size={24} /> }
		</button>
	)
}

export function ProfileButton( { onClick } : IActionButton )
{
	return (
		<button className={styles.actionButton} type="button" aria-label="Open user profile" title="Open user profile" onClick={onClick}>
			<CircleUserRound size={20} />
		</button>
	);
}

export function RequestButton( { requestCount, onClick } : IRequestButton )
{
	return (
		<button className={`${styles.actionButton} ${styles.requestButton}`} type="button" aria-label="Open friend requests" title="Open friend requests" onClick={onClick}>
			{ requestCount > 0
					?	<User size={24} />
					: <UserPlus size={24} /> }
			{ requestCount > 0 && <span className={styles.sideBarRequestCount}>{ requestCount > 99 ? "99+" : requestCount }</span> }
		</button>
	);
}

export function RemoveFriendButton( { onClick } : IActionButton )
{
	return (
		<button className={styles.actionButton} type="button" aria-label="Remove user from friends list" title="Remove friend" onClick={onClick}>
			<UserMinus size={20} />
		</button>
	);
}

export function AddFriendButton( { onClick } : IActionButton )
{
	return (
		<button className={styles.actionButton} type="button" aria-label="Add user to friends" title="Add user to friends" onClick={onClick}>
			<UserPlus size={20} />
		</button>
	);
}

export function OpenSideBarButton( { hasNewMsg, requestCount, onClick } : IOpenSideBarButton )
{
	const label = "Toggle chat side bar" + (hasNewMsg ? ", unread chat messages" : "") +
		(requestCount > 0 ? `, ${requestCount} pending friend requests` : "");

	return (
		<button className={styles.sideBarButton} type="button" aria-label={label} title={label} onClick={onClick}>
			{ hasNewMsg
				? <MessageCircleWarning size={30} className={styles.newMsgGlow} />
				: <MessageCircle size={30} /> }
			{ requestCount > 0 && <span className={styles.sideBarRequestCount}>{requestCount > 99 ? "99+" : requestCount}</span> }
		</button>
	);
}

export function SideBarBackButton( { onClick } : ISideBarBackButton )
{
	return (
		<button className={styles.actionButton} type="button" aria-label="Return to side bar friends list" title="Back" onClick={onClick}>
			<ChevronLeft />
		</button>
	);
}

export function JoinButton( { lobbyID } : IJoinButton )
{
	const navigate = useNavigate();
    const { lobbies } = useLobbies();
    const user = useCurrentUser();
    const lobby = lobbies[lobbyID];
    const isMember = lobby?.members.some(member => member.user.id === user.id) ?? false;
    const inGame = lobby?.in_game ?? false;
    const disabled = !lobby || (!isMember && (lobby.members.length >= 2 || inGame));

	function onClick()
	{
		navigate(RoutePath.mpLobby + `/${lobbyID}`);
	}

	return (
        <MossButton
            label={isMember ? "Return" : inGame ? "In game" : "Join"}
            onClick={onClick}
            extraStyling={styles.joinButton}
            disabled={disabled}
        />
    );
}

export default function ColumnButton( { label, onClick, sortBy, extraStyling="" } : IColumnButton )
{
	function SortIcon()
	{
		switch ( sortBy )
		{
			case SortBy.name:
				return <ArrowDownAZ className={styles.sortIcon} />;
			case SortBy.nameRev:
				return <ArrowDownZA className={styles.sortIcon} />;
			case SortBy.players:
				return <ArrowDown01 className={styles.sortIcon} />;
			case SortBy.playersRev:
				return <ArrowDown10 className={styles.sortIcon} />;
			default:
				return null;
		}
	}

	function getSortDescription() : string | null
	{
		switch ( sortBy )
		{
			case SortBy.name:
				return "sorted name ascending";
			case SortBy.nameRev:
				return "sorted name descending";
			case SortBy.players:
				return "sorted player count ascending";
			case SortBy.playersRev:
				return "sorted player count descending";
			case SortBy.noSort:
				return "not sorted";
			default:
				return null;
		}
	}

	const sortDescription = getSortDescription();
	const ariaLabel = sortDescription ? `${label}, ${sortDescription}` : label;

	return (
		<button
			className={`${styles.columnButton} ${extraStyling}`}
			type="button"
			onClick={onClick}
			aria-label={ariaLabel}
		>
			<div>{label}</div>
			{ SortIcon() }
		</button>
	);
}

export function RefreshButton( { onClick } : IRefreshButton )
{
	return (
		<button className={styles.refreshButton} type="button" aria-label="Refresh lobbies list" title="Refresh" onClick={onClick} >
			<RefreshCcw />
		</button>
	);
}

export function PageNotFoundButton()
{
	const { auth } = useAuth();
	const loggedIn = auth.status === "authenticated";
	const navigate = useNavigate();

	const label = loggedIn
					? "Return to main menu"
					: "Return to landing page";

	const onClick = loggedIn
					? () => navigate(RoutePath.mainMenu, { replace: true })
					: () => navigate(RoutePath.landingPage, { replace: true })

	return <TextButton label={label} onClick={onClick} extraStyling={styles.pageNotFoundButton} />;
}

export function OpenGameMenuButton( { onClick } : IOpenGameMenuButton )
{
	return (
		<button className={styles.openGameMenuButton} type="button" aria-label="Open the game menu" title="Open game menu" onClick={onClick}>
			<Menu size={30} />
		</button>
	);
}
