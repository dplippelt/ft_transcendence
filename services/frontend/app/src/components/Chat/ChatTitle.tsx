
import React from "react";
import { Link } from "react-router-dom";
import useIsMobile from "../../hooks/useIsMobile";
import Avatar from "../Avatar";
import { PopupType, AvatarSize, RoutePath } from "../../utils/utils";
import { InviteToPlayButton, SideBarBackButton } from "../Buttons";
import styles from "./ChatTitle.module.scss";
import { useFriends, type IFriendData } from "../../contexts/FriendsContext";

interface IFriendProfileLink
{
	activeFriendID: string;
	activeFriend: IFriendData;
}

interface IChatTitle
{
	activeFriendID: string | undefined;
	activeFriend: IFriendData | undefined;
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

function FriendProfileLink( { activeFriendID, activeFriend } : IFriendProfileLink )
{
	return(
		<Link to={`${RoutePath.profile}/${activeFriendID}`} className={styles.profileLink}>
			<Avatar src={activeFriend.avatar} alt={`${activeFriend.username}'s avatar`} size={AvatarSize.small} />
			<div className={styles.chatTitleText}>{activeFriend.username}</div>
		</Link>
	);
}

export function ChatTitleSideBar( { activeFriendID, activeFriend } : IFriendProfileLink )
{
	const { setActiveFriendID } = useFriends();

	return(
		<div className={styles.chatTitle}>
			<SideBarBackButton onClick={ () => setActiveFriendID(undefined) } />
			<FriendProfileLink activeFriendID={activeFriendID} activeFriend={activeFriend} />
		</div>
	);
}

export function ChatTitle( { activeFriendID, activeFriend, setPopupType } : IChatTitle )
{
	const { setSelectedFriendID } = useFriends();
	const isMobile = useIsMobile(720);

	function handleInviteToPlay()
	{
		setPopupType(PopupType.inviteFriend);
		setSelectedFriendID(activeFriendID);
	}

	return(
		<div className={styles.chatTitle}>
			{ activeFriend && activeFriendID
				? <FriendProfileLink activeFriendID={activeFriendID} activeFriend={activeFriend} />
				: <div className={`${styles.chatTitleText} ${styles.noChatSelected}`}>No chat selected</div> }
			{ isMobile && activeFriend && <InviteToPlayButton onClick={ () => handleInviteToPlay() } />}
		</div>
	);
}
