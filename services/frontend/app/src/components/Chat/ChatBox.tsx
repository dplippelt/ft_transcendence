import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";

import { SendButton } from "../Buttons";
import { ChatInput } from "../TextInput";
import ErrorText from "../ErrorText";
import styles from "./ChatBox.module.scss";

import { useChatHistory } from "../../contexts/ChatHistoryContext";
import { useFriends } from "../../contexts/FriendsContext";
import { useLobbies } from "../../contexts/LobbiesContext";
import { useAuth, useCurrentUser } from "../../contexts/AuthContext";

import { getFriendDraftKey, getLobbyDraftKey, } from "../../utils/utils";
import { ErrorType, mapChatApiError, mapLobbyApiError } from "../../utils/errors";
import { CHAT_MESSAGE_MAX_LENGTH } from "../../api/chatApi";
import { LOBBY_MESSAGE_MAX_LENGTH } from "../../api/lobbyApi";
import { chatMessageError } from "../../utils/inputValidation";
import useLatestRef from "../../hooks/useLatestRef";


// A failed send may restore a draft only in the session that sent it.
// Clearing the identity on unmount also prevents writes after logout.
function useChatSessionRevision()
{
	const { auth } = useAuth();
	const sessionRevisionRef = useRef<symbol | null>(null);

	useLayoutEffect(() =>
	{
		sessionRevisionRef.current = auth.status === "authenticated" && auth.accessToken ? Symbol() : null;

		return () =>
		{
			sessionRevisionRef.current = null;
		};
	}, [auth.status, auth.accessToken, auth.user?.id]);

	return sessionRevisionRef;
}

export default function ChatBox()
{
	const { addChatHistory } = useChatHistory();
	const { activeFriendID } = useFriends();
	const user = useCurrentUser();
	const sessionRevisionRef = useChatSessionRevision();

	const [msg, setMsg] = useState<string>("");
	const [error, setError] = useState<ErrorType>(ErrorType.none);
	const timeoutIDRef = useRef<number | undefined>(undefined);

	// Lets handleSend's failure handler (below) check, once a send actually
	// fails, whether the user is still on the same friend's chat -- read
	// from a ref rather than the activeFriendID in this render's closure,
	// since that closure is stale by the time an async rejection arrives.
	const activeFriendIDRef = useLatestRef(activeFriendID);

	const userID = String(user.id);

	useEffect(() =>
	{
		if (activeFriendID === undefined)
			return;

		const draft =
			localStorage.getItem(
				getFriendDraftKey(userID, activeFriendID),
			) ?? "";

		setMsg(draft);
		setError(ErrorType.none);
	}, [userID, activeFriendID]);

	useEffect(() =>
	{
		if (activeFriendID === undefined)
			return;

		const friendID = activeFriendID;
		const sessionRevision = sessionRevisionRef.current;

		function persistDraft()
		{
			if ( !sessionRevision || sessionRevisionRef.current !== sessionRevision )
				return;

			if (msg.trim().length === 0)
			{
				localStorage.removeItem(
					getFriendDraftKey(userID, friendID),
				);
				return;
			}

			localStorage.setItem(
				getFriendDraftKey(userID, friendID),
				msg,
			);
		}

		timeoutIDRef.current =
			window.setTimeout(persistDraft, 400);

		return () =>
		{
			clearTimeout(timeoutIDRef.current);
		};
	}, [msg, userID, activeFriendID, sessionRevisionRef]);

	if (!activeFriendID)
		return null;

	function handleSend()
	{
		const sessionRevision = sessionRevisionRef.current;
		if ( !sessionRevision || msg.trim().length === 0 )
			return;

		const validation = chatMessageError(msg, CHAT_MESSAGE_MAX_LENGTH);
		if (validation !== ErrorType.none)
			return setError(validation);

		const content = msg;
		const sentFriendID = activeFriendID!;

		clearTimeout(timeoutIDRef.current);

		localStorage.removeItem(
			getFriendDraftKey(
				userID,
				activeFriendID!,
			),
		);

		setMsg("");
		setError(ErrorType.none);

		addChatHistory(activeFriendID!, content)
			.catch((err) =>
			{
				if ( sessionRevisionRef.current !== sessionRevision )
					return;

				// Only surface an error for this send if the user is still
				// looking at the chat it failed on -- otherwise it'd show
				// up attached to whatever friend they've since switched to.
				if (activeFriendIDRef.current === sentFriendID)
					setError(mapChatApiError(err));

				// If the user has switched to a different friend's chat by
				// now, there's no live autosave running for this one to
				// race with, so it's always safe to persist the failed
				// content as its draft.
				if (activeFriendIDRef.current !== sentFriendID)
				{
					localStorage.setItem(
						getFriendDraftKey(userID, sentFriendID),
						content,
					);
					return;
				}

				// Only restore the failed content if the input is still empty.
				// The existing debounced draft effect persists the restored text.
				setMsg(current => current.length > 0 ? current : content);
			});
	}

	return (
		<div className={styles.chatBox}>
			{ error !== ErrorType.none &&
				<div className={styles.chatError}>
					<ErrorText error={error}/>
				</div>
			}

			<ChatInput
				placeholder="Type here..."
				onSend={handleSend}
				msg={msg}
				setMsg={setMsg}
				maxLength={CHAT_MESSAGE_MAX_LENGTH}
			/>

			<SendButton onClick={handleSend}/>
		</div>
	);
}

export function LobbyChatBox()
{
	const { lobbyID } = useParams();
	const { sendLobbyChatMessage } = useLobbies();
	const user = useCurrentUser();
	const sessionRevisionRef = useChatSessionRevision();

	const [msg, setMsg] = useState<string>("");
	const [error, setError] = useState<ErrorType>(ErrorType.none);
	const timeoutIDRef = useRef<number | undefined>(undefined);
	const currentLobbyIDRef = useLatestRef(lobbyID);

	const userID = String(user.id);

	useEffect(() =>
	{
		if (lobbyID === undefined)
			return;

		const draft =
			localStorage.getItem(
				getLobbyDraftKey(userID, lobbyID),
			) ?? "";

		setMsg(draft);
		setError(ErrorType.none);
	}, [userID, lobbyID]);

	useEffect(() =>
	{
		if (lobbyID === undefined)
			return;

		const currentLobbyID = lobbyID;
		const sessionRevision = sessionRevisionRef.current;

		function persistDraft()
		{
			if ( !sessionRevision || sessionRevisionRef.current !== sessionRevision )
				return;

			if (msg.trim().length === 0)
			{
				localStorage.removeItem(
					getLobbyDraftKey(
						userID,
						currentLobbyID,
					),
				);
				return;
			}

			localStorage.setItem(
				getLobbyDraftKey(
					userID,
					currentLobbyID,
				),
				msg,
			);
		}

		timeoutIDRef.current =
			window.setTimeout(persistDraft, 400);

		return () =>
		{
			clearTimeout(timeoutIDRef.current);
		};
	}, [msg, userID, lobbyID, sessionRevisionRef]);

	if (!lobbyID)
		return null;

	function handleSend()
	{
		const sessionRevision = sessionRevisionRef.current;
		if ( !sessionRevision || msg.trim().length === 0 )
			return;

		const validation = chatMessageError(msg.trim(), LOBBY_MESSAGE_MAX_LENGTH);
		if (validation !== ErrorType.none)
			return setError(validation);

		const content = msg;
		const sentLobbyID = lobbyID!;

		clearTimeout(timeoutIDRef.current);
		localStorage.removeItem(getLobbyDraftKey(userID, sentLobbyID));
		setMsg("");
		setError(ErrorType.none);

		sendLobbyChatMessage(sentLobbyID, content).catch(err =>
		{
			if ( sessionRevisionRef.current !== sessionRevision )
				return;

			if (currentLobbyIDRef.current === sentLobbyID)
			{
				const chatError = mapChatApiError(err);
				setError(chatError !== ErrorType.unknown ? chatError : mapLobbyApiError(err));
			}

			// Preserve a failed send as a draft, but never overwrite text
			// that was typed after the request started.
			if (currentLobbyIDRef.current !== sentLobbyID)
			{
				localStorage.setItem(getLobbyDraftKey(userID, sentLobbyID), content);
				return;
			}

			// The existing debounced draft effect persists the restored text.
			// Keep state updaters pure; don't write to localStorage inside one.
			setMsg(current => current.length > 0 ? current : content);
		});
	}

	return (
		<div className={styles.chatBox}>
			{ error !== ErrorType.none &&
				<div className={styles.chatError}>
					<ErrorText error={error}/>
				</div>
			}
			<ChatInput
				placeholder="Type here..."
				onSend={handleSend}
				msg={msg}
				setMsg={setMsg}
				maxLength={LOBBY_MESSAGE_MAX_LENGTH}
			/>

			<SendButton onClick={handleSend}/>
		</div>
	);
}
