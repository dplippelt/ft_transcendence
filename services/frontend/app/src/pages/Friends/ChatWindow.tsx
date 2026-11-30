import styles from "./ChatWindow.module.scss";
import ChatBox from  "../../components/Chat/ChatBox";
import ChatHistory from "../../components/Chat/ChatHistory";
import { ChatTitle } from "../../components/Chat/ChatTitle";
import { useFriends } from "../../contexts/FriendsContext";

export default function ChatWindow()
{
	const { friends, activeFriendID } = useFriends();
	const activeFriend = activeFriendID ? friends[activeFriendID] : undefined;

	return (
		<div className={styles.chatWindow}>
			<ChatTitle activeFriendID={activeFriendID} activeFriend={activeFriend} />
			{ activeFriend && <ChatHistory /> }
			{ activeFriend && <ChatBox /> }
		</div>
	)
}
