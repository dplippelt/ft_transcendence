import { createContext, useContext, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import { useAuth } from "./AuthContext";
import { getConversation, markConversationAsRead, sendChatMessage } from "../api/chatApi";
import type { ChatMessageResponse } from "../api/chatApi";
import { useWebSocket } from "./WebSocketContext";

export interface IChatMsg
{
	id: number;
	senderId: number;
	content: string;
	createdAt: string;
	read: boolean;
}

type userID = string;
type ChatHistory = Record<userID, IChatMsg[]>;

function toChatMsg( message: ChatMessageResponse, currentUserId: number ): IChatMsg
{
	return {
		id: message.id,
		senderId: message.sender_id,
		content: message.content,
		createdAt: message.created_at,
		// A message the current user sent is never "unread" for them; one
		// the backend already has a read_at for was read on another device.
		read: message.sender_id === currentUserId || message.read_at !== null,
	};
}

// Combines a friend's existing message list with a newly-fetched/received
// batch, keyed by id so the same message from two sources (e.g. the REST
// backfill and a live WebSocket push racing each other) collapses into one
// entry instead of the later source silently discarding the other, and
// sorted by id (== send order, ids are assigned sequentially by the
// backend) so messages display in the order they were actually sent
// regardless of which network response happens to resolve first.
function mergeMessages( existing: IChatMsg[], incoming: IChatMsg[] ): IChatMsg[]
{
	const byId = new Map<number, IChatMsg>();

	for ( const msg of existing )
		byId.set(msg.id, msg);

	for ( const msg of incoming )
	{
		const prior = byId.get(msg.id);

		// read only ever moves forward (unread -> read), never back: without
		// this, a REST response that started before a WS-triggered local
		// read mark but resolves after it (its own read_at may still be
		// null server-side at that point) would silently regress an
		// already-seen message back to unread.
		byId.set(msg.id, prior?.read ? { ...msg, read: true } : msg);
	}

	return Array.from(byId.values()).sort((a, b) => a.id - b.id);
}

interface IChatHistoryContext
{
	chatHistory: ChatHistory;
	resetChatHistory: () => void;
	addChatHistory: ( friendID: string, content: string ) => Promise<void>;
	setChatToRead: ( friendID: string ) => void;
	hasNewMsg: () => boolean;
	countUnreadMsg: ( friendID: string ) => number;
	addChatHistoryEntry: ( friendID: string ) => void;
	removeChatHistoryEntry: ( friendID: string ) => void;
}

const ChatHistoryContext = createContext<IChatHistoryContext | null>(null);

export default function ChatHistoryProvider( { children } : {children: ReactNode} )
{
	const { auth } = useAuth();
	const { subscribe, subscribeOpen } = useWebSocket();
	const [chatHistory, setChatHistory] = useState<ChatHistory>({});

	// Which friends' history has already been fetched at least once, so a
	// repeat addChatHistoryEntry call (e.g. every friends-list refresh
	// after any friend-request action) can skip the network round-trip
	// entirely instead of just no-op'ing the local state write.
	const fetchedFriendIDsRef = useRef<Set<string>>(new Set());

	// Friend ids with a markConversationAsRead request currently in flight,
	// so two setChatToRead calls fired back to back for the same friend
	// (e.g. a live message landing right as the chat opens, or React
	// StrictMode's dev double-invoke) -- both reading the same
	// not-yet-updated chatHistory and both seeing it as unread -- don't
	// both fire the same network call.
	const pendingReadMarksRef = useRef<Set<string>>(new Set());

	// Friend ids that got another setChatToRead call while their
	// markConversationAsRead was still in flight, mapped to the ids that
	// call marked read locally. A new message can arrive (and be marked
	// read locally) in that window, so rather than dropping the second call
	// we run one more pass once the in-flight request settles, to push that
	// newer read state to the backend too. Accumulating the actual ids (not
	// just the friend id) lets that follow-up pass roll them back if it
	// fails too -- otherwise a failed requeue has nothing to revert and
	// those messages silently stay read locally forever, since mergeMessages
	// won't move read back to false.
	const rereadFriendsRef = useRef<Map<string, Set<number>>>(new Map());

	// Each conversation gets its own identity. Removing it or resetting the
	// session invalidates every request that captured its previous identity.
	// Symbol is used for identifying a lifetime of a conversation,
	const conversationRevisionRef = useRef<Map<string, symbol>>(new Map());
	const accessTokenRef = useRef<string | null>(null);
	// A delayed friends snapshot must not recreate a deleted conversation.
	const deletedFriendIDsRef = useRef<Set<string>>(new Set());

	// This clears all conversation-related tracking information
	const clearChatTracking = useCallback(() =>
	{
		conversationRevisionRef.current.clear();
		fetchedFriendIDsRef.current.clear();
		pendingReadMarksRef.current.clear();
		rereadFriendsRef.current.clear();
	}, []);

	const resetChatHistory = useCallback(() =>
	{
		clearChatTracking();
		setChatHistory({});
	}, [clearChatTracking]);

	// Also reset when AuthContext changes session without explicit logout
	// cleanup (e.g. an expired token). Invalidate outstanding requests
	// before the new session's effects start loading conversations.
	useLayoutEffect(() =>
	{
		resetChatHistory();
		deletedFriendIDsRef.current.clear();
		accessTokenRef.current = auth.status === "authenticated" ? auth.accessToken : null;

		return () =>
		{
			accessTokenRef.current = null;
			clearChatTracking();
		};
	}, [auth.status, auth.accessToken, auth.user?.id, resetChatHistory, clearChatTracking]);

	// Reserves the entry immediately (so the UI has something to render
	// right away) then backfills it from the real conversation history, so
	// a friend's chat survives a refresh instead of starting empty every
	// time. No-ops if this friend is already tracked or already fetched.
	const addChatHistoryEntry = useCallback(( friendID: string ) =>
	{
		const accessToken = auth.accessToken;
		const currentUserId = auth.user?.id;

		if ( !accessToken || accessTokenRef.current !== accessToken || currentUserId === undefined || deletedFriendIDsRef.current.has(friendID) )
			return;

		const revision = conversationRevisionRef.current.get(friendID) ?? Symbol();
		conversationRevisionRef.current.set(friendID, revision);

		setChatHistory(prev =>
		{
			if ( prev[friendID] !== undefined )
				return prev;

			return { ...prev, [friendID]: [] };
		});

		if ( fetchedFriendIDsRef.current.has(friendID) )
			return;

		fetchedFriendIDsRef.current.add(friendID);

		getConversation(Number(friendID), accessToken)
			.then(messages =>
			{
				if ( conversationRevisionRef.current.get(friendID) !== revision )
					return;

				setChatHistory(prev =>
				{
					// The friend may have been removed (removeChatHistoryEntry)
					// while this request was in flight -- applying it now
					// would resurrect an entry the user explicitly removed.
					if ( prev[friendID] === undefined )
						return prev;

					return {
						...prev,
						[friendID]: mergeMessages(
							prev[friendID],
							messages.map(message => toChatMsg(message, currentUserId)),
						),
					};
				});
			})
			.catch(() =>
			{
				// Let a later call retry instead of leaving this friend's
				// history permanently stuck empty because of one failure.
				if ( conversationRevisionRef.current.get(friendID) === revision )
					fetchedFriendIDsRef.current.delete(friendID);
			});
	}, [auth.accessToken, auth.user?.id]);

	const removeChatHistoryEntry = useCallback(( friendID: string ) =>
	{
		conversationRevisionRef.current.delete(friendID);
		fetchedFriendIDsRef.current.delete(friendID);
		pendingReadMarksRef.current.delete(friendID);
		rereadFriendsRef.current.delete(friendID);

		setChatHistory(prev =>
		{
			if ( prev[friendID] === undefined )
				return prev;

			const chatHistory = { ...prev };
			delete chatHistory[friendID];
			return chatHistory;
		});
	}, []);

	const addChatHistory = useCallback(async ( friendID: string, content: string ) =>
	{
		if ( !auth.accessToken || accessTokenRef.current !== auth.accessToken || auth.user === null )
			throw new Error("No authenticated session");

		const revision = conversationRevisionRef.current.get(friendID);
		if ( revision === undefined )
			throw new Error("No tracked conversation");

		const currentUserId = auth.user.id;
		const message = await sendChatMessage(Number(friendID), content, auth.accessToken);

		if ( conversationRevisionRef.current.get(friendID) !== revision )
			return;

		setChatHistory(prev =>
		{
			// The friend may have been removed (removeChatHistoryEntry)
			// while this send was in flight -- same guard the fetch and
			// reconnect paths use, so a send that resolves late can't
			// resurrect an entry the user explicitly removed.
			if ( prev[friendID] === undefined )
				return prev;

			// Merge (keyed + sorted by id) rather than blind-append: two
			// sends fired in quick succession resolve in whatever order the
			// network happens to return them, not necessarily the order
			// they were sent in, so appending naively can display them
			// reversed.
			return {
				...prev,
				[friendID]: mergeMessages(prev[friendID], [toChatMsg(message, currentUserId)]),
			};
		});
	}, [auth.accessToken, auth.user]);

	// Fire the actual /read call independently of local read state: the
	// messages have already been optimistically marked read. Revert only
	// the ids belonging to this call if it fails.
	const fireReadRequest = useCallback(function fireReadRequest( friendID: string, rollbackIds: Set<number> )
	{
		const accessToken = auth.accessToken;
		const revision = conversationRevisionRef.current.get(friendID);

		if ( !accessToken || accessTokenRef.current !== accessToken || revision === undefined )
			return;

		pendingReadMarksRef.current.add(friendID);

		markConversationAsRead(Number(friendID), accessToken)
			.catch(() =>
			{
				if ( conversationRevisionRef.current.get(friendID) !== revision )
					return;

				// Roll back just the messages this call marked read (not
				// the whole friend, in case more arrived and got marked
				// read in the meantime) so a failed request leaves them
				// unread rather than silently drifting from the backend's
				// real state -- the next time this chat is (re)opened or a
				// new message arrives, the effect that calls setChatToRead
				// retries naturally.
				setChatHistory(prev =>
				{
					const friendChatHistory = prev[friendID];
					if ( !friendChatHistory )
						return prev;

					return {
						...prev,
						[friendID]: friendChatHistory.map(msg =>
							rollbackIds.has(msg.id)
								? { ...msg, read: false }
								: msg
						)
					};
				});
			})
			.finally(() =>
			{
				// An old request must not clear or replay a new conversation's queue.
				if ( conversationRevisionRef.current.get(friendID) !== revision )
					return;

				pendingReadMarksRef.current.delete(friendID);

				// Something asked to mark this friend read again while
				// this request was in flight -- fire one more pass now,
				// unconditionally (not gated on local unread state, which
				// the earlier optimistic mark already emptied out), passing
				// along the ids that pass marked read so this one can still
				// roll them back if it fails too.
				const requeuedIds = rereadFriendsRef.current.get(friendID);
				if ( requeuedIds )
				{
					rereadFriendsRef.current.delete(friendID);
					fireReadRequest(friendID, requeuedIds);
				}
			});
	}, [auth.accessToken]);

	const setChatToRead = useCallback(( friendID: string ) =>
	{
		if ( !auth.accessToken || accessTokenRef.current !== auth.accessToken || !conversationRevisionRef.current.has(friendID) )
			return;

		const unreadIds = new Set(
			(chatHistory[friendID] ?? []).filter(msg => !msg.read).map(msg => msg.id)
		);

		// Bail out (including on the backend call below) when there's
		// nothing locally unread to mark -- most importantly, right after
		// opening a friend's chat for the first time, before their history
		// has finished loading: without this, the backend call would still
		// fire and mark that friend's real messages read before the user
		// had actually seen them, so the unread badge would never show
		// them as unread once they do load.
		if ( unreadIds.size === 0 )
			return;

		setChatHistory(prev =>
		{
			const friendChatHistory = prev[friendID];
			if ( !friendChatHistory )
				return prev;

			return {
				...prev,
				[friendID]: friendChatHistory.map(msg =>
					unreadIds.has(msg.id)
						? { ...msg, read: true }
						: msg
				)
			}
		});

		// A request is already in flight for this friend: the messages
		// this call just marked read locally weren't covered by it (it
		// started before they even arrived), so once it settles we owe
		// the backend another call regardless of what's left unread
		// locally by then -- see fireReadRequest's requeue above. Accumulate
		// onto any ids a prior queued call already stashed, in case several
		// setChatToRead calls land while the same request is in flight.
		if ( pendingReadMarksRef.current.has(friendID) )
		{
			const queued = rereadFriendsRef.current.get(friendID) ?? new Set<number>();
			for ( const id of unreadIds )
				queued.add(id);
			rereadFriendsRef.current.set(friendID, queued);
			return;
		}

		fireReadRequest(friendID, unreadIds);
	}, [chatHistory, auth.accessToken, fireReadRequest]);

	const hasNewMsg = useCallback(() : boolean =>
	{
		return Object.values(chatHistory).some(data =>
			data.some(({ read }) => !read)
		);
	}, [chatHistory]);

	const countUnreadMsg = useCallback(( friendID: string ) : number =>
	{
		const friendChatHistory = chatHistory[friendID];
		if ( !friendChatHistory )
			return 0;

		return friendChatHistory.filter(({ read }) => !read).length;
	}, [chatHistory]);

	// Live delivery for messages other people send us. Only updates a
	// friend we're already tracking (i.e. addChatHistoryEntry has loaded
	// them) -- a message from someone not yet tracked is picked up the
	// next time their entry loads instead. The shared WebSocket provider
	// handles reconnection; this effect only handles chat events and backfill.
	useEffect(() =>
	{
		const accessToken = auth.accessToken;
		const currentUserId = auth.user?.id;

		if ( auth.status !== "authenticated" || !accessToken || currentUserId === undefined )
			return;

		// Re-pulls a friend's full conversation and merges it into local
		// state (mergeMessages dedupes by id, so this is safe to call
		// against an already-populated history). Run from the "open"
		// listener below on every successful connect: a message persisted
		// between this client's last delivery and the socket (re)connecting
		// was never pushed anywhere, and fetchedFriendIDsRef would
		// otherwise stop addChatHistoryEntry from ever fetching it either.
		// accessToken/currentUserId are taken as parameters (rather than
		// read from the outer closure) so they keep their already-narrowed
		// non-nullable types here without needing a non-null assertion.
		function refetchConversation( friendID: string, accessToken: string, currentUserId: number )
		{
			const revision = conversationRevisionRef.current.get(friendID);
			if ( revision === undefined )
				return;

			getConversation(Number(friendID), accessToken)
				.then(messages =>
				{
					if ( conversationRevisionRef.current.get(friendID) !== revision )
						return;

					setChatHistory(prev =>
					{
						// Friend may have been removed since the reconnect
						// started (removeChatHistoryEntry) -- don't resurrect it.
						if ( prev[friendID] === undefined )
							return prev;

						return {
							...prev,
							[friendID]: mergeMessages(
								prev[friendID],
								messages.map(message => toChatMsg(message, currentUserId)),
							),
						};
					});
				})
				.catch(() => {}); // best-effort; the next reconnect retries this too
		}


		const unsubscribeOpen = subscribeOpen(() =>
		{
			if ( accessTokenRef.current !== accessToken )
				return;

			// Every successful connect, first one included: between the
			// initial REST history resolving and this handshake
			// completing there's a window where a freshly-persisted
			// message is pushed to nobody. The redundant fetch that
			// overlaps addChatHistoryEntry's own initial load on first
			// connect is harmless -- mergeMessages dedupes by id.
			for ( const friendID of fetchedFriendIDsRef.current )
				refetchConversation(friendID, accessToken, currentUserId);
		});

		// The user read this conversation on another tab/device --
		// clear our own unread state for it so the badge doesn't
		// stay stuck until the next refetch/reconnect. Only up to
		// up_to_message_id, the highest id that backend call
		// actually marked: a message that arrives on this tab after
		// that call started but before this event is processed was
		// never touched by it, so it must stay unread here too.
		const unsubscribeConversationRead = subscribe("conversation_read", payload =>
		{
			if ( accessTokenRef.current !== accessToken )
				return;

			if ( typeof payload.friend_id !== "number" || typeof payload.up_to_message_id !== "number" )
				return;

			const readFriendID = String(payload.friend_id);
			const upToMessageId = payload.up_to_message_id;

			setChatHistory(prev =>
			{
				const friendChatHistory = prev[readFriendID];
				if ( !friendChatHistory || !friendChatHistory.some(msg => !msg.read && msg.id <= upToMessageId) )
					return prev;

				return {
					...prev,
					[readFriendID]: friendChatHistory.map(msg =>
						(!msg.read && msg.id <= upToMessageId) ? { ...msg, read: true } : msg
					),
				};
			});
		});

		const unsubscribeAccountDeleted = subscribe("account_deleted", payload =>
		{
			if ( accessTokenRef.current !== accessToken || typeof payload.user_id !== "number" )
				return;

			const friendID = String(payload.user_id);
			deletedFriendIDsRef.current.add(friendID);
			removeChatHistoryEntry(friendID);
		});

		const unsubscribeChatMessage = subscribe("chat_message", payload =>
		{
			if ( accessTokenRef.current !== accessToken )
				return;

			if (
				typeof payload.id !== "number" ||
				typeof payload.sender_id !== "number" ||
				typeof payload.receiver_id !== "number" ||
				typeof payload.content !== "string" ||
				typeof payload.created_at !== "string"
			)
				return;

			// The backend pushes a sent message back to the sender's
			// own other tabs/devices too, not just the receiver's, so
			// this push can be our own echo. The conversation it
			// belongs to is keyed by whichever side isn't us.
			const isOwnMessage = payload.sender_id === currentUserId;
			if ( !isOwnMessage && payload.receiver_id !== currentUserId )
				return;

			const friendID = String(isOwnMessage ? payload.receiver_id : payload.sender_id);

			// Route through the same mapping toChatMsg uses for
			// REST-loaded messages instead of a second hand-built
			// IChatMsg, so the two paths can't silently drift apart.
			const incoming = toChatMsg(
				{
					id: payload.id,
					sender_id: payload.sender_id,
					receiver_id: payload.receiver_id,
					content: payload.content,
					created_at: payload.created_at,
					read_at: typeof payload.read_at === "string" ? payload.read_at : null,
				},
				currentUserId,
			);

			setChatHistory(prev =>
			{
				if ( prev[friendID] === undefined )
					return prev;

				return {
					...prev,
					[friendID]: mergeMessages(prev[friendID], [incoming]),
				};
			});
		});

		return () =>
		{
			unsubscribeOpen();
			unsubscribeConversationRead();
			unsubscribeChatMessage();
			unsubscribeAccountDeleted();
		};
	}, [auth.status, auth.accessToken, auth.user?.id, subscribe, subscribeOpen, removeChatHistoryEntry]);

	const value = useMemo(() => (
	{
		chatHistory,
		resetChatHistory,
		addChatHistory,
		setChatToRead,
		hasNewMsg,
		countUnreadMsg,
		addChatHistoryEntry,
		removeChatHistoryEntry,
	}), [
		chatHistory,
		resetChatHistory,
		addChatHistory,
		setChatToRead,
		hasNewMsg,
		countUnreadMsg,
		addChatHistoryEntry,
		removeChatHistoryEntry,
	]);

	return (
		<ChatHistoryContext.Provider value={value}>
			{children}
		</ChatHistoryContext.Provider>
	);
}

// import and use useChatHistory() anywhere you want to reference or change Friends values.
export function useChatHistory()
{
	const context = useContext(ChatHistoryContext);
	if ( !context )
		throw new Error("useChatHistory() must be used within a ChatHistoryProvider");
	return context;
}
