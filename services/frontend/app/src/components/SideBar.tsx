import React, { useState } from "react";
import { FriendButton, MossButton, OpenSideBarButton } from "./Buttons";
import styles from "./SideBar.module.scss";
import FriendsList from "./FriendsList";
import ChatHistory from "./Chat/ChatHistory";
import ChatBox from "./Chat/ChatBox";
import { ChatTitleSideBar } from "./Chat/ChatTitle";
import useIsMobile from "../hooks/useIsMobile";
import { useNavigate } from "react-router-dom";
import { PopupType, RoutePath } from "../utils/utils";
import { useChatHistory } from "../contexts/ChatHistoryContext";
import { useFriends } from "../contexts/FriendsContext";
import Popup from "./Popup";
import FriendRequests from "../pages/Friends/FriendRequests";

interface ISidePanelToggle
{
	setCollapsed: React.Dispatch<React.SetStateAction<boolean>>;
}

interface ISidePanel
{
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

function FriendsListTitle()
{
	return <div className={styles.friendsListTitle}>My Friends</div>
}

function SidePanelToggle( { setCollapsed } : ISidePanelToggle )
{
	const { hasNewMsg } = useChatHistory();
	const { incomingRequests } = useFriends();
	const isMobile = useIsMobile(480);
	const navigate = useNavigate();

	function handleClick()
	{
		if ( isMobile )
			navigate(RoutePath.friends);
		else
			setCollapsed(prev => !prev);
	}

	return <OpenSideBarButton hasNewMsg={hasNewMsg()} requestCount={incomingRequests.length} onClick={handleClick} />;
}

function SidePanel( { setPopupType } : ISidePanel )
{
	const { friends, activeFriendID, setActiveFriendID, incomingRequests } = useFriends();
	const activeFriend = activeFriendID ? friends[activeFriendID] : undefined;
	const requestCount = incomingRequests.length;

	function handleOpenChat( userID: string )
	{
		setActiveFriendID(userID);
	}

	return (
		<div className={styles.friendsPanel}>
			{ !(activeFriend && activeFriendID) && <FriendsListTitle /> }
			<MossButton label={requestCount ? `Requests (${requestCount})` : "Requests"} onClick={ () => setPopupType(PopupType.friendRequests) } />
			{ activeFriend && activeFriendID
				? <>
					<ChatTitleSideBar activeFriendID={activeFriendID} activeFriend={activeFriend} />
					<ChatHistory />
					<ChatBox />
				  </>
				: <FriendsList>
					{ (friendID, username, avatar, isOnline) =>
						<FriendButton
							username={username}
							friendID={friendID}
							avatar={avatar}
							isOnline={isOnline}
							panel={true}
							onClick={ () => handleOpenChat(friendID) } /> }
				  </FriendsList> }
		</div>
	);
}

export default function SideBar()
{
	const [collapsed, setCollapsed] = useState<boolean>(true);
	const [popupType, setPopupType] = useState<PopupType>(PopupType.none);

	return (
		<>
			<div className={styles.sideBar}>
				<SidePanelToggle setCollapsed={setCollapsed} />
				{ !collapsed && <SidePanel setPopupType={setPopupType} /> }
			</div>
			{ popupType === PopupType.friendRequests && <Popup><FriendRequests setPopupType={setPopupType} /></Popup> }
		</>
	);
}
