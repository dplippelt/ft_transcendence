
import { Link } from "react-router-dom";
import Avatar from "../Avatar";
import { AvatarSize, RoutePath } from "../../utils/utils";
import { SideBarBackButton } from "../Buttons";
import styles from "./ChatTitle.module.scss";
import { useFriends, type IFriendData } from "../../contexts/FriendsContext";

interface IFriendProfileLink
{
	activeFriend: IFriendData;
}

interface IChatTitle
{
	activeFriend: IFriendData | undefined;
}

function FriendProfileLink( { activeFriend } : IFriendProfileLink )
{
	return(
		<Link to={`${RoutePath.profile}/${activeFriend.username}`} className={styles.profileLink}>
			<Avatar src={activeFriend.avatar} alt={`${activeFriend.username}'s avatar`} size={AvatarSize.small} />
			<div className={styles.chatTitleText}>{activeFriend.username}</div>
		</Link>
	);
}

export function ChatTitleSideBar( { activeFriend } : IFriendProfileLink )
{
	const { setActiveFriendID } = useFriends();

	return(
		<div className={styles.chatTitle}>
			<SideBarBackButton onClick={ () => setActiveFriendID(undefined) } />
			<FriendProfileLink activeFriend={activeFriend} />
		</div>
	);
}

export function ChatTitle( { activeFriend } : IChatTitle )
{
	return(
		<div className={styles.chatTitle}>
			{ activeFriend
				? <FriendProfileLink activeFriend={activeFriend} />
				: <div className={`${styles.chatTitleText} ${styles.noChatSelected}`}>No chat selected</div> }
		</div>
	);
}
