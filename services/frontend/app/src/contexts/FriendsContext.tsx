import { createContext, useContext, useEffect, useLayoutEffect, useState, useCallback, useRef } from "react";
import type { ReactNode } from "react";
import noAvatar from "../assets/no_avatar.png";
import { useAuth } from "./AuthContext";
import { useChatHistory } from "./ChatHistoryContext";
import { useWebSocket } from "./WebSocketContext";
import { getDisplayName } from "../utils/utils";
import
{
	getFriends,
	getIncomingFriendRequests,
	getOutgoingFriendRequests,
	sendFriendRequest,
	acceptFriendRequest,
	rejectFriendRequest,
	cancelFriendRequest,
	removeFriend as removeFriendRequest,
} from "../api/friendsApi";
import type { FriendRequestTarget, PublicUser } from "../api/friendsApi";

export interface IFriendData
{
	username: string;
	avatar: string;
	isOnline: boolean;
}

export interface IFriendRequestData
{
	requestId: number;
	userID: string;
	username: string;
	avatar: string;
}

type userID = string;
type Friends = Record<userID, IFriendData>;

function toFriendData( user: PublicUser, isOnline = false ): IFriendData
{
	return {
		username: getDisplayName(user),
		avatar: user.avatar_url ?? noAvatar,
		isOnline,
	};
}

function toFriendRequestData( requestId: number, user: PublicUser ): IFriendRequestData
{
	return {
		requestId,
		userID: String(user.id),
		username: getDisplayName(user),
		avatar: user.avatar_url ?? noAvatar,
	};
}

interface IFriendsContext
{
	friends: Friends;
	incomingRequests: IFriendRequestData[];
	outgoingRequests: IFriendRequestData[];
	selectedFriendID: string | undefined;
	activeFriendID: string | undefined;
	setSelectedFriendID: React.Dispatch<React.SetStateAction<string | undefined>>;
	setActiveFriendID: React.Dispatch<React.SetStateAction<string | undefined>>;
	resetFriends: () => void;
	refreshFriends: () => Promise<void>;
	addFriend: ( target: FriendRequestTarget ) => Promise<void>;
	removeFriend: ( friendID: string ) => Promise<void>;
	acceptRequest: ( requestId: number ) => Promise<void>;
	rejectRequest: ( requestId: number ) => Promise<void>;
	cancelRequest: ( requestId: number ) => Promise<void>;
}

const FriendsContext = createContext<IFriendsContext | null>(null);

const FRIENDS_RETRY_DELAY_MS = 3000;
const FRIENDS_MAX_RETRIES = 2;

export default function FriendsProvider( { children } : {children: ReactNode} )
{
	const { auth } = useAuth();
	const canUseFriends = auth.status === "authenticated" && !!auth.accessToken && !!auth.user?.username;
	const { subscribe, subscribeOpen } = useWebSocket();
	const { addChatHistoryEntry, removeChatHistoryEntry } = useChatHistory();
	const [friends, setFriends] = useState<Friends>({});
	const [incomingRequests, setIncomingRequests] = useState<IFriendRequestData[]>([]);
	const [outgoingRequests, setOutgoingRequests] = useState<IFriendRequestData[]>([]);
	const [selectedFriendID, setSelectedFriendID] = useState<string | undefined>(undefined);
	const [activeFriendID, setActiveFriendID] = useState<string | undefined>(undefined);

	// Session changes invalidate snapshots, retries and mutations, even
	// if the user logs out and then receives the same token again.
	const accessTokenRef = useRef<string | null>(null);
    const sessionRevisionRef = useRef(0);

	// Each snapshot has its own revision so a presence event cannot
	// invalidate a pending-request fetch.
	const friendListRevisionRef = useRef(0);
	const friendRequestsRevisionRef = useRef(0);

	// Track the IDs of the last applied friendships outside React's state
	// updaters so overlapping refreshes can reconcile chat entries.
	const knownFriendshipsRef = useRef<Map<string, number>>(new Map());
	const deletedUserIDsRef = useRef<Set<string>>(new Set());

	const resetFriends = useCallback(() =>
    {
        sessionRevisionRef.current += 1;
		friendListRevisionRef.current += 1;
		friendRequestsRevisionRef.current += 1;
		knownFriendshipsRef.current.clear();
		setSelectedFriendID(undefined);
		setActiveFriendID(undefined);
		setFriends({});
		setIncomingRequests([]);
		setOutgoingRequests([]);
    }, []);
    
    // Reset before effects for a new session start fetch data.
    useLayoutEffect(() => {
        resetFriends();
        deletedUserIDsRef.current.clear();
        accessTokenRef.current = canUseFriends ? auth.accessToken : null;

        return () => {
            accessTokenRef.current = null;
            sessionRevisionRef.current += 1;
            friendListRevisionRef.current += 1;
            friendRequestsRevisionRef.current += 1;
        }
    }, [canUseFriends, auth.accessToken, auth.user?.id, resetFriends]);

	// Fetch the authoritative friends list, including current presence.
	// Both presence events and full refreshes use this same revision guard.
	const refreshFriendList = useCallback(async () =>
	{
		const requestToken = auth.accessToken;

		if ( !canUseFriends || !requestToken || accessTokenRef.current !== requestToken )
			return;

		const revision = ++friendListRevisionRef.current;
		const friendList = await getFriends(requestToken);

		// Ignore stale responses and responses from previous login sessions.
		if ( accessTokenRef.current !== requestToken || friendListRevisionRef.current !== revision )
			return;

		const survivingFriends = friendList.friends.filter(entry => !deletedUserIDsRef.current.has(String(entry.friend.id)));
		const newFriends: Friends = Object.fromEntries(survivingFriends.map(entry => [String(entry.friend.id), toFriendData(entry.friend, entry.is_online)]) );
		const newFriendships = new Map(survivingFriends.map(entry => [String(entry.friend.id), entry.id]));
        const changedFriendIDs = new Set<string>();

		// A removed friendship may even have been re-created between two
		// snapshots. Its new database ID identifies a new conversation entry.
		for (const [friendID, friendshipID] of knownFriendshipsRef.current)
		{
            if (newFriendships.get(friendID) !== friendshipID)
            {
                changedFriendIDs.add(friendID);
				removeChatHistoryEntry(friendID);
            }
		}
		knownFriendshipsRef.current = newFriendships;

		setFriends(newFriends);
		setActiveFriendID(prev => prev && (newFriends[prev] === undefined || changedFriendIDs.has(prev)) ? undefined : prev);
		setSelectedFriendID(prev => prev && (newFriends[prev] === undefined || changedFriendIDs.has(prev)) ? undefined : prev);

		// addChatHistoryEntry also retries previous failed chat backfills.
		for (const friendID of newFriendships.keys())
			addChatHistoryEntry(friendID);
	}, [canUseFriends, auth.accessToken, accessTokenRef, addChatHistoryEntry, removeChatHistoryEntry]);

	const refreshFriendRequests = useCallback(async () =>
	{
		const requestToken = auth.accessToken;

		if ( !canUseFriends || !requestToken || accessTokenRef.current !== requestToken )
			return;

		const revision = ++friendRequestsRevisionRef.current;
		const [incoming, outgoing] = await Promise.all(
		[
			getIncomingFriendRequests(requestToken),
			getOutgoingFriendRequests(requestToken),
		]);

		if ( accessTokenRef.current !== requestToken || friendRequestsRevisionRef.current !== revision )
			return;

		setIncomingRequests(incoming.filter(request => !deletedUserIDsRef.current.has(String(request.requester.id)))
			.map(request => toFriendRequestData(request.id, request.requester)));
		setOutgoingRequests(outgoing.filter(request => !deletedUserIDsRef.current.has(String(request.recipient.id)))
			.map(request => toFriendRequestData(request.id, request.recipient)));
	}, [canUseFriends, auth.accessToken, accessTokenRef]);

	// Full refresh on login, reconnect and after friend mutations.
	const refreshFriends = useCallback(async () =>
	{
		await Promise.all([refreshFriendList(), refreshFriendRequests()]);
	}, [refreshFriendList, refreshFriendRequests]);

	// Each snapshot has its own refresh handler and retry timer.
	useEffect(() =>
	{
		const requestToken = auth.accessToken;
		const sessionRevision = sessionRevisionRef.current;

		if ( !canUseFriends || !requestToken )
			return;

		let cancelled = false;

		function isCurrentSession()
		{
			return !cancelled && accessTokenRef.current === requestToken &&
				sessionRevisionRef.current === sessionRevision;
		}

		function createRefreshHandler( refresh: () => Promise<void>, revisionRef: { current: number } )
		{
			let retryTimeoutID: number | undefined;

			function clearRetry()
			{
				window.clearTimeout(retryTimeoutID);
				retryTimeoutID = undefined;
			}

			async function run( retriesLeft: number )
			{
				if ( !isCurrentSession() )
					return;

				clearRetry();

				const request = refresh();
				const revision = revisionRef.current;

				try
				{
					await request;
				}
				catch (error)
				{
					if ( !isCurrentSession() || revisionRef.current !== revision )
						return;

					if ( retriesLeft === 0 )
					{
						console.warn("Failed to refresh friends", error);
						return;
					}

					retryTimeoutID = window.setTimeout(() =>
					{
						retryTimeoutID = undefined;

						if ( isCurrentSession() && revisionRef.current === revision )
							void run(retriesLeft - 1);
					}, FRIENDS_RETRY_DELAY_MS);
				}
			}

			return {
				refresh: () => run(FRIENDS_MAX_RETRIES),
				clearRetry,
			};
		}

		const listHandler = createRefreshHandler(refreshFriendList, friendListRevisionRef);
		const requestsHandler = createRefreshHandler(refreshFriendRequests, friendRequestsRevisionRef);

		const refreshAll = async () =>
		{
			await Promise.all([listHandler.refresh(), requestsHandler.refresh()]);
		};

		const unsubscribePresence = subscribe("friend_presence_changed", listHandler.refresh);
		const unsubscribeProfile = subscribe("friend_profile_changed", listHandler.refresh);
		const unsubscribeRequest = subscribe("friend_requests_changed", requestsHandler.refresh);
		const unsubscribeFriendship = subscribe("friendship_changed", refreshAll);
		const unsubscribeOpen = subscribeOpen(refreshAll);
		const unsubscribeAccountDeleted = subscribe("account_deleted", payload =>
		{
			if ( !isCurrentSession() || typeof payload.user_id !== "number" )
				return;

			const userID = String(payload.user_id);
			deletedUserIDsRef.current.add(userID);
			knownFriendshipsRef.current.delete(userID);
			setFriends(prev =>
			{
				if ( prev[userID] === undefined )
					return prev;
				const next = { ...prev };
				delete next[userID];
				return next;
			});
			setActiveFriendID(prev => prev === userID ? undefined : prev);
			setSelectedFriendID(prev => prev === userID ? undefined : prev);
			setIncomingRequests(prev => prev.some(request => request.userID === userID) ? prev.filter(request => request.userID !== userID) : prev);
			setOutgoingRequests(prev => prev.some(request => request.userID === userID) ? prev.filter(request => request.userID !== userID) : prev);
		});

		// Load initial snapshots and recover missed events on reconnect.
		// No periodic polling.
		void refreshAll();

		return () =>
		{
			cancelled = true;
			listHandler.clearRetry();
			requestsHandler.clearRetry();
			unsubscribePresence();
			unsubscribeProfile();
			unsubscribeRequest();
			unsubscribeFriendship();
			unsubscribeOpen();
			unsubscribeAccountDeleted();
		};
	}, [canUseFriends, auth.accessToken, auth.user?.id, refreshFriendList, refreshFriendRequests, subscribe, subscribeOpen]);

    // A mutation's HTTP result is independent of websocket delivery. Keep a targeted REST fallback
    // for the initiating tab, but never report an already-committed mutation as failed just because its refresh fails.
    async function refreshAfterMutation(requestToken: string, sessionRevision: number, refresh: () => Promise<void>)
    {
        if (accessTokenRef.current !== requestToken || sessionRevisionRef.current !== sessionRevision)
            return;
        await refresh().catch(error =>
        {
            console.warn("Failed to refresh friends after mutation", error);
        });
    }

	async function addFriend( target: FriendRequestTarget )
	{
        const requestToken = auth.accessToken;
        const sessionRevision = sessionRevisionRef.current;

        if (!canUseFriends || !requestToken || accessTokenRef.current !== requestToken)
            return;
        const request = await sendFriendRequest(target, requestToken);
        // Sending a reverse request automatically accepts the existing one.
        await refreshAfterMutation(
            requestToken,
            sessionRevision,
            request.status === "accepted" ? refreshFriends : refreshFriendRequests
        );
	}

	async function removeFriend( friendID: string )
	{
        const requestToken = auth.accessToken;
        const sessionRevision = sessionRevisionRef.current;
        const friendshipID = knownFriendshipsRef.current.get(friendID);

		if (!canUseFriends || !requestToken || accessTokenRef.current !== requestToken)
			return;

		await removeFriendRequest(Number(friendID), requestToken);

		if (accessTokenRef.current !== requestToken || sessionRevisionRef.current !== sessionRevision)
			return;

        // Don't overwrite a newer snapshot (the friend could have been re-added while the DELETE response was in flight)
        if (knownFriendshipsRef.current.get(friendID) === friendshipID)
        {
            setFriends(prev => {
                if (prev[friendID] === undefined)
                    return prev;
                const newFriends = { ...prev };
                delete newFriends[friendID];
                return newFriends;
            });

            setActiveFriendID(prev => prev === friendID ? undefined : prev);
            setSelectedFriendID(prev => prev === friendID ? undefined : prev);

            if (knownFriendshipsRef.current.delete(friendID))
                removeChatHistoryEntry(friendID);
        }

        await refreshAfterMutation(requestToken, sessionRevision, refreshFriends);
	}

	async function acceptRequest( requestId: number )
	{
		const requestToken = auth.accessToken;
		const sessionRevision = sessionRevisionRef.current;

		if (!canUseFriends || !requestToken || accessTokenRef.current !== requestToken)
			return;

		await acceptFriendRequest(requestId, requestToken);
		await refreshAfterMutation(requestToken, sessionRevision, refreshFriends);
	}

	async function rejectRequest( requestId: number )
	{
		const requestToken = auth.accessToken;
		const sessionRevision = sessionRevisionRef.current;

		if (!canUseFriends || !requestToken || accessTokenRef.current !== requestToken)
			return;

		await rejectFriendRequest(requestId, requestToken);
		await refreshAfterMutation(requestToken, sessionRevision, refreshFriendRequests);
	}

	async function cancelRequest( requestId: number )
	{
		const requestToken = auth.accessToken;
		const sessionRevision = sessionRevisionRef.current;

		if (!canUseFriends || !requestToken || accessTokenRef.current !== requestToken)
			return;

		await cancelFriendRequest(requestId, requestToken);
		await refreshAfterMutation(requestToken, sessionRevision, refreshFriendRequests);
	}

	return (
		<FriendsContext.Provider
			value=
			{{
				friends,
				incomingRequests,
				outgoingRequests,
				selectedFriendID,
				activeFriendID,
				setSelectedFriendID,
				setActiveFriendID,
				resetFriends,
				refreshFriends,
				addFriend,
				removeFriend,
				acceptRequest,
				rejectRequest,
				cancelRequest,
			}}>
			{children}
		</FriendsContext.Provider>
	);
}

// import and use useFriends() anywhere you want to reference or change Friends values.
export function useFriends()
{
	const context = useContext(FriendsContext);
	if ( !context )
		throw new Error("useFriends() must be used within a FriendsProvider");
	return context;
}
