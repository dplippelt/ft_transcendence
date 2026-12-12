import { useCallback } from "react";
import { useChatHistory } from "../contexts/ChatHistoryContext";
import { useFriends } from "../contexts/FriendsContext";
import { useLobbies } from "../contexts/LobbiesContext";
import { useError } from "../contexts/ErrorContext";
import { DRAFT_STORAGE_PREFIX } from "../utils/utils";

function clearStorageByPrefix( prefix: string )
{
	for ( let i = localStorage.length - 1; i >= 0; i-- )
	{
		const key = localStorage.key(i);
		if ( key?.startsWith(prefix) )
			localStorage.removeItem(key);
	}
}

export default function useSessionCleanup()
{
	const { resetFriends } = useFriends();
	const { resetChatHistory } = useChatHistory();
	const { resetLobbies } = useLobbies();
	const { resetError } = useError();

	return useCallback(() =>
	{
		resetFriends();
		resetChatHistory();
		resetLobbies();
		resetError();
		clearStorageByPrefix(DRAFT_STORAGE_PREFIX);
	}, [resetFriends, resetChatHistory, resetLobbies, resetError]);
}
