
import { Link } from "react-router-dom";
import Avatar from "../Avatar";
import { AvatarSize, RoutePath } from "../../utils/utils";
import { SideBarBackButton } from "../Buttons";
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

export function ChatTitle( { activeFriendID, activeFriend } : IChatTitle )
{
	return(
		<div className={styles.chatTitle}>
			{ activeFriend && activeFriendID
				? <FriendProfileLink activeFriendID={activeFriendID} activeFriend={activeFriend} />
				: <div className={`${styles.chatTitleText} ${styles.noChatSelected}`}>No chat selected</div> }
		</div>
	);
}
