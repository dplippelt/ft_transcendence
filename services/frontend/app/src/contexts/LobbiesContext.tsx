import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
} from "react";

import type { ReactNode } from "react";

import {
    getLobbies,
    getLobby as getLobbyRequest,
    createLobby as createLobbyRequest,
    joinLobby as joinLobbyRequest,
    switchLobby as switchLobbyRequest,
    leaveLobby as leaveLobbyRequest,
    closeLobby as closeLobbyRequest,
    inviteToLobby as inviteToLobbyRequest,
    lobbyStartGame as lobbyStartGameRequest,
    getLobbyGame as getLobbyGameRequest,
    getLobbyMessages as getLobbyMessagesRequest,
    sendLobbyMessage as sendLobbyMessageRequest,
} from "../api/lobbyApi";

import type { ILobbyGame, ILobbyResponse, ILobbyMessageResponse } from "../api/lobbyApi";
import type { PublicUser } from "../api/friendsApi";
import { useAuth } from "./AuthContext";
import { useWebSocket } from "./WebSocketContext";
import useLatestRef from "../hooks/useLatestRef";

export interface LobbyData extends ILobbyResponse
{
    chatHistory: ILobbyMessageResponse[];
}

export interface LobbyInvite
{
    lobby_id: number;
    invitation_id: string;
    lobby_name: string;
    inviter: PublicUser;
}

export interface StartedMultiGame
{
    lobbyId: LobbyID;
    gameSessionId: string;
}

// Keep in sync with the backend MAX_MEMBERS for lobby availability.
const MAX_LOBBY_MEMBERS = 2;

type LobbyID = string;
type Lobbies = Record<LobbyID, LobbyData>;
// Empty lobby object has 3 meanings. LobbyListStatus distinguish between them
// "ready" doesn't mean the user has joined a lobby, it means we have successfully obtained lobby info
type LobbyListStatus = "loading" | "ready" | "error";

interface ILobbiesContext
{
    lobbies: Lobbies;
    currentLobby: LobbyData | undefined;
    lobbyListStatus: LobbyListStatus;
    lobbyInvites: LobbyInvite[];
    lobbySwitchPending: boolean;
    setLobbySwitchPending: (pending: boolean) => void;
    resetLobbies: () => void;
    refreshLobbies: () => Promise<void>;
    loadLobby: (lobbyID: LobbyID) => Promise<LobbyData>;
    createLobby: (lobbyName: string) => Promise<LobbyData>;
    inviteFriend: (lobbyID: LobbyID, friendID: number) => Promise<boolean>;
    dismissLobbyInvite: (lobbyID: LobbyID | number) => void;
    joinLobby: (lobbyID: LobbyID) => Promise<LobbyData>;
    switchToInvitedLobby: (lobbyID: LobbyID, invitationID: string, confirmed?: boolean) => Promise<LobbyData>;
    leaveLobby: (lobbyID: LobbyID) => Promise<void>;
    closeLobby: (lobbyID: LobbyID) => Promise<void>;
    lobbyStartGame: (lobbyID: LobbyID, opsMask: number) => Promise<ILobbyGame>;
    lobbyResumeGame: (lobbyID: LobbyID) => Promise<void>;
    getChatHistory: (lobbyID: LobbyID) => ILobbyMessageResponse[] | undefined;
    loadLobbyMessages: (lobbyID: LobbyID) => Promise<void>;
    sendLobbyChatMessage: (lobbyID: LobbyID, content: string) => Promise<void>;
    startedMultiGame: StartedMultiGame | null;
    clearStartedMultiGame: () => void;
}

const LobbiesContext = createContext<ILobbiesContext | null>(null);

function toLobbyData(lobby: ILobbyResponse, existing?: LobbyData): LobbyData
{
    return { ...lobby, chatHistory: existing?.chatHistory ?? [] };
}

// REST responses and live events may arrive in either order. Merge by the
// database ID so no message is lost or shown twice.
function mergeLobbyMessages(
    existing: ILobbyMessageResponse[],
    incoming: ILobbyMessageResponse[],
): ILobbyMessageResponse[]
{
    const byID = new Map(existing.map(message => [message.id, message]));
    for (const message of incoming)
        byID.set(message.id, message);

    return Array.from(byID.values()).sort((a, b) => a.id - b.id);
}

function isLobbyMessage(value: unknown): value is ILobbyMessageResponse
{
    if (typeof value !== "object" || value === null)
        return false;

    const message = value as Partial<ILobbyMessageResponse>;
    return (
        typeof message.id === "number" &&
        typeof message.lobby_id === "number" &&
        typeof message.content === "string" &&
        typeof message.created_at === "string" &&
        typeof message.sender === "object" &&
        message.sender !== null &&
        typeof message.sender.id === "number"
    );
}

function isLobbyResponse(value: unknown): value is ILobbyResponse
{
    if (typeof value !== "object" || value === null)
        return false;

    const lobby = value as Partial<ILobbyResponse>;
    return (
        typeof lobby.id === "number" &&
        typeof lobby.name === "string" &&
        typeof lobby.created_at === "string" &&
        Array.isArray(lobby.members)
    );
}

// Reconcile an API snapshot without discarding lobby changes that arrived
// via WebSocket or successful local actions while the request was in flight.
function mergeLobbySnapshot(
    lobbyList: ILobbyResponse[],
    previous: Lobbies,
    revisions: Record<LobbyID, number>,
    requestStartedAt: number,
): Lobbies
{
    const next: Lobbies = {};

    for (const lobby of lobbyList)
    {
        const lobbyID = String(lobby.id);
        next[lobbyID] = toLobbyData(lobby, previous[lobbyID]);
    }

    for (const [lobbyID, revision] of Object.entries(revisions))
    {
        if (revision <= requestStartedAt)
            continue;

        if (previous[lobbyID])
            next[lobbyID] = previous[lobbyID]; // Updated/created while loading.
        else
            delete next[lobbyID]; // Closed while loading; don't resurrect it.
    }

    return next;
}

// Mirrors the backend: the remaining member becomes the host,
// and the lobby is only deleted (null) when nobody is left
function removeMember(lobby: LobbyData, userID: number): LobbyData | null
{
    const leaving = lobby.members.find(member => member.user.id === userID);
    const remaining = lobby.members.filter(member => member.user.id !== userID);
    if (remaining.length === 0)
        return null;
    if (leaving?.role === "host")
        remaining[0] = { ...remaining[0], role: "host" };
    return { ...lobby, members: remaining };
}

export default function LobbiesProvider({ children }: { children: ReactNode })
{
    const { auth } = useAuth();
    const canUseLobbies = auth.status === "authenticated" && !!auth.accessToken && !!auth.user?.username;
    const accessTokenRef = useLatestRef(auth.accessToken);
    const { subscribe, subscribeOpen } = useWebSocket();
    const [lobbies, setLobbies] = useState<Lobbies>({});
    const [lobbyInvites, setLobbyInvites] = useState<LobbyInvite[]>([]);
    const [startedMultiGame, setStartedMultiGame] = useState<StartedMultiGame | null>(null);
    // True while an accepted invitation is switching lobbies, until the new
    // lobby has been navigated to. The old lobby's membership update can
    // arrive before the switch response, so the Lobby page must not redirect.
    const [lobbySwitchPending, setLobbySwitchPending] = useState<boolean>(false);
    // Included token and id to ensure lobby info belongs to specific user instead of global loading status
    const [lobbySnapshot, setLobbySnapshot] = useState<{
        token: string;
        userID: number | undefined;
        status: "ready" | "error";
    } | null>(null);
    // Never use a snapshot belonging to a different authentication session.
    const lobbyListStatus: LobbyListStatus = canUseLobbies && lobbySnapshot &&
        lobbySnapshot.token === auth.accessToken && lobbySnapshot.userID === auth.user?.id
        ? lobbySnapshot.status : "loading";
    // whenever lobbies changes, currentLobby is derived again during rendering instead of using useState
    const currentLobby = canUseLobbies ? Object.values(lobbies).find(lobby =>
        lobby.members.some(member => member.user.id === auth.user?.id)
    ) : undefined;
    const lobbyVersionRef = useRef(0);
    const lastLobbySwitchVersionRef = useRef(0);
    const lobbyRevisionsRef = useRef<Record<LobbyID, number>>({});
    const sessionRef = useRef(0);
    const inviteVersionRef = useRef(0);
    // Last received invite version for each lobby. A fresh invite should not be
    // removed by an older lobby-list snapshot that was already in flight.
    const inviteRevisionsRef = useRef<Record<LobbyID, number>>({});
    const nextRefreshIDRef = useRef(0);
    const lastAppliedRefreshIDRef = useRef(0);
    const lobbiesRef = useLatestRef(lobbies);
    // A late REST response or live message must not restore erased data.
    const deletedUserIDsRef = useRef(new Set<number>());
    const latestHistoryRequestRef = useRef<Record<LobbyID, number>>({});

    const markLobbyChanged = useCallback((lobbyID: LobbyID) =>
    {
        lobbyRevisionsRef.current[lobbyID] = ++lobbyVersionRef.current;
    }, []);

    const resetLobbies = useCallback(() =>
    {
        // Invalidate pending API responses from the previous session.
        sessionRef.current += 1;
        lobbyVersionRef.current = 0;
        lastLobbySwitchVersionRef.current = 0;
        lobbyRevisionsRef.current = {};
        inviteVersionRef.current = 0;
        inviteRevisionsRef.current = {};
        deletedUserIDsRef.current.clear();
        latestHistoryRequestRef.current = {};
        setLobbies({});
        setLobbySnapshot(null);
        setLobbyInvites([]);
        setStartedMultiGame(null);
        setLobbySwitchPending(false);
    }, []);

    const refreshLobbies = useCallback(async () =>
    {
        const accessToken = auth.accessToken;
        if (!canUseLobbies || !accessToken)
            return;

        const session = sessionRef.current;
        const startedAt = lobbyVersionRef.current;
        const inviteVersionAtStart = inviteVersionRef.current;
        const refreshID = ++nextRefreshIDRef.current;
        const isCurrentRefresh = () => session === sessionRef.current &&
            accessTokenRef.current === accessToken &&
            startedAt >= lastLobbySwitchVersionRef.current &&
            refreshID >= lastAppliedRefreshIDRef.current;
        let lobbyList: ILobbyResponse[];
        try
        {
            lobbyList = await getLobbies(accessToken);
        }
        catch (error)
        {
            if (isCurrentRefresh())
            {
                lastAppliedRefreshIDRef.current = refreshID;
                setLobbySnapshot({ token: accessToken, userID: auth.user?.id, status: "error" });
            }
            throw error;
        }
        if (!isCurrentRefresh())
            return;

        lastAppliedRefreshIDRef.current = refreshID;
        setLobbySnapshot({ token: accessToken, userID: auth.user?.id, status: "ready" });
        // Remove stale invites present when the request started, but preserve
        // invites received or refreshed while the snapshot was in flight.
        // Invitations whose inviter has left are also invalid on the server.
        const joinableLobbies = new Map(
            lobbyList
                .filter(lobby =>
                    lobby.members.length < MAX_LOBBY_MEMBERS &&
                    !lobby.members.some(member => member.user.id === auth.user?.id)
                )
                .map(lobby => [lobby.id, lobby])
        );
        setLobbyInvites(previous =>
        {
            if (!isCurrentRefresh())
                return previous;

            return previous.filter(invite =>
                !deletedUserIDsRef.current.has(invite.inviter.id) && (
                    (inviteRevisionsRef.current[String(invite.lobby_id)] ?? 0) > inviteVersionAtStart ||
                    joinableLobbies.get(invite.lobby_id)?.members.some(member => member.user.id === invite.inviter.id)
                )
            );
        });
        setLobbies(previous =>
        {
            if (!isCurrentRefresh())
                return previous;

            return mergeLobbySnapshot(
                lobbyList,
                previous,
                lobbyRevisionsRef.current,
                startedAt,
            );
        });
    }, [canUseLobbies, auth.accessToken, auth.user?.id, accessTokenRef]);

    const loadLobby = useCallback(async (lobbyID: LobbyID): Promise<LobbyData> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        const startedAt = lobbyVersionRef.current;
        const lobby = await getLobbyRequest(Number(lobbyID), accessToken);
        const lobbyData = toLobbyData(lobby);

        if (session === sessionRef.current &&
            startedAt >= lastLobbySwitchVersionRef.current &&
            (lobbyRevisionsRef.current[lobbyID] ?? 0) <= startedAt)
        {
            markLobbyChanged(lobbyID);
            setLobbies(previous => ({
                ...previous,
                [lobbyID]: toLobbyData(lobby, previous[lobbyID]),
            }));
        }

        return lobbyData;
    }, [auth.accessToken, markLobbyChanged]);

    const createLobby = useCallback(async (lobbyName: string): Promise<LobbyData> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        const lobby = await createLobbyRequest(lobbyName, accessToken);
        const lobbyID = String(lobby.id);
        const lobbyData = toLobbyData(lobby);

        if (session === sessionRef.current)
        {
            markLobbyChanged(lobbyID);
            setLobbies(previous => session === sessionRef.current ? ({
                ...previous,
                [lobbyID]: toLobbyData(lobby, previous[lobbyID]),
            }) : previous);
        }
        return lobbyData;
    }, [auth.accessToken, markLobbyChanged]);

    const inviteFriend = useCallback(async (lobbyID: LobbyID, friendID: number): Promise<boolean> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const result = await inviteToLobbyRequest(Number(lobbyID), friendID, accessToken);
        return result.delivered;
    }, [auth.accessToken]);

    const dismissLobbyInvite = useCallback((lobbyID: LobbyID | number) =>
    {
        setLobbyInvites(previous =>
            previous.filter(invite => String(invite.lobby_id) !== String(lobbyID))
        );
    }, []);

    const joinLobby = useCallback(async (lobbyID: LobbyID): Promise<LobbyData> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        const lobby = await joinLobbyRequest(Number(lobbyID), accessToken);
        const lobbyData = toLobbyData(lobby);

        if (session === sessionRef.current)
        {
            markLobbyChanged(lobbyID);
            setLobbies(previous => session === sessionRef.current ? ({
                ...previous,
                [lobbyID]: toLobbyData(lobby, previous[lobbyID]),
            }) : previous);
            dismissLobbyInvite(lobbyID);
        }
        return lobbyData;
    }, [auth.accessToken, markLobbyChanged, dismissLobbyInvite]);

    const switchToInvitedLobby = useCallback(async (lobbyID: LobbyID, invitationID: string, confirmed = false): Promise<LobbyData> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        // All validation and membership changes happen in one backend
        // transaction. Do not leave/close the old lobby in the browser.
        const lobby = await switchLobbyRequest(Number(lobbyID), invitationID, confirmed, accessToken);
        const lobbyData = toLobbyData(lobby);

        if (session === sessionRef.current)
        {
            const currentUserID = auth.user?.id;
            markLobbyChanged(lobbyID);
            // The old lobby may be unknown until the updater runs. Invalidate
            // older requests instead of mutating its revision in the updater.
            lastLobbySwitchVersionRef.current = lobbyVersionRef.current;
            // Reconcile our cached old lobby immediately. The refresh below
            // also covers old memberships unknown to this tab.
            setLobbies(previous =>
            {
                if (session !== sessionRef.current)
                    return previous;

                const next = { ...previous };
                for (const [oldID, oldLobby] of Object.entries(previous))
                {
                    if (oldID === lobbyID || currentUserID === undefined)
                        continue;

                    const member = oldLobby.members.find(item => item.user.id === currentUserID);
                    if (!member)
                        continue;

                    const updatedLobby = removeMember(oldLobby, currentUserID);
                    if (updatedLobby === null)
                        delete next[oldID];
                    else
                        next[oldID] = updatedLobby;
                }

                next[lobbyID] = toLobbyData(lobby, previous[lobbyID]);
                return next;
            });
            dismissLobbyInvite(lobbyID);
            void refreshLobbies().catch(() => {});
        }
        return lobbyData;
    }, [auth.accessToken, auth.user?.id, markLobbyChanged, dismissLobbyInvite, refreshLobbies]);

    const leaveLobby = useCallback(async (lobbyID: LobbyID): Promise<void> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        await leaveLobbyRequest(Number(lobbyID), accessToken);

        if (session !== sessionRef.current)
            return;

        // The mutation succeeded even if the subsequent browser refresh fails.
        const currentUserID = auth.user?.id;
        markLobbyChanged(lobbyID);
        setLobbies(previous =>
        {
            const lobby = previous[lobbyID];
            if (session !== sessionRef.current || !lobby || currentUserID === undefined)
                return previous;

            const updatedLobby = removeMember(lobby, currentUserID);
            const next = { ...previous };
            if (updatedLobby === null)
                delete next[lobbyID];
            else
                next[lobbyID] = updatedLobby;
            return next;
        });
        void refreshLobbies().catch(() => {});
    }, [auth.accessToken, auth.user, refreshLobbies, markLobbyChanged]);

    const closeLobby = useCallback(async (lobbyID: LobbyID): Promise<void> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        await closeLobbyRequest(Number(lobbyID), accessToken);
        if (session !== sessionRef.current)
            return;

        markLobbyChanged(lobbyID);
        setLobbies(previous =>
        {
            if (session !== sessionRef.current || !previous[lobbyID])
                return previous;
            const next = { ...previous };
            delete next[lobbyID];
            return next;
        });
        dismissLobbyInvite(lobbyID);
    }, [auth.accessToken, markLobbyChanged, dismissLobbyInvite]);

    const lobbyStartGame = useCallback(async (lobbyId: LobbyID, opsMask: number): Promise<ILobbyGame> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        return await lobbyStartGameRequest(Number(lobbyId), opsMask, accessToken);

    }, [auth.accessToken]);

    const lobbyResumeGame = useCallback(async (lobbyId: LobbyID): Promise<void> =>
    {
        const accessToken = auth.accessToken;
        if (!accessToken)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        const startedAt = lobbyVersionRef.current;
        const lobbyGame = await getLobbyGameRequest(Number(lobbyId), accessToken);

        const isStillMember = lobbiesRef.current[lobbyId]?.members.some(
            member => member.user.id === auth.user?.id
        ) ?? false;

        if (session !== sessionRef.current ||
            startedAt < lastLobbySwitchVersionRef.current ||
            !isStillMember)
            return;
        setStartedMultiGame({
            lobbyId: lobbyId,
            gameSessionId: lobbyGame.game_session_id,
        });

    },[auth.accessToken, auth.user?.id, lobbiesRef]);

    const getChatHistory = useCallback((lobbyID: LobbyID): ILobbyMessageResponse[] | undefined =>
    {
        return lobbies[lobbyID]?.chatHistory;
    }, [lobbies]);

    const addLobbyMessage = useCallback((message: ILobbyMessageResponse, session: number, token: string) =>
    {
        if (session !== sessionRef.current || accessTokenRef.current !== token)
            return;

        const lobbyID = String(message.lobby_id);
        setLobbies(previous =>
        {
            const lobby = previous[lobbyID];
            if (session !== sessionRef.current || accessTokenRef.current !== token ||
                deletedUserIDsRef.current.has(message.sender.id) ||
                !lobby || !lobby.members.some(member => member.user.id === auth.user?.id))
                return previous;

            return {
                ...previous,
                [lobbyID]: {
                    ...lobby,
                    chatHistory: mergeLobbyMessages(lobby.chatHistory, [message]),
                },
            };
        });
    }, [auth.user?.id, accessTokenRef]);

    const loadLobbyMessages = useCallback(async (lobbyID: LobbyID): Promise<void> =>
    {
        const token = auth.accessToken;
        if (!token)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        const requestID = (latestHistoryRequestRef.current[lobbyID] ?? 0) + 1;
        latestHistoryRequestRef.current[lobbyID] = requestID;
        const existingIDs = new Set(lobbiesRef.current[lobbyID]?.chatHistory.map(message => message.id));
        const messages = await getLobbyMessagesRequest(Number(lobbyID), token);

        if (session !== sessionRef.current || accessTokenRef.current !== token)
            return;

        setLobbies(previous =>
        {
            const lobby = previous[lobbyID];
            if (session !== sessionRef.current || accessTokenRef.current !== token ||
                latestHistoryRequestRef.current[lobbyID] !== requestID ||
                !lobby || !lobby.members.some(member => member.user.id === auth.user?.id))
                return previous;

            // The server returns a bounded history snapshot. Replace old cached
            // messages (including deleted senders missed during disconnect),
            // but preserve messages received while this request was in flight.
            // Older cached messages outside the server history limit may
            // therefore disappear after a refresh.
            const liveMessages = lobby.chatHistory.filter(message => !existingIDs.has(message.id));
            const survivingMessages = mergeLobbyMessages(messages, liveMessages)
                .filter(message => !deletedUserIDsRef.current.has(message.sender.id));
            return {
                ...previous,
                [lobbyID]: {
                    ...lobby,
                    chatHistory: survivingMessages,
                },
            };
        });
    }, [auth.accessToken, auth.user?.id, accessTokenRef, lobbiesRef]);

    const sendLobbyChatMessage = useCallback(async (lobbyID: LobbyID, content: string): Promise<void> =>
    {
        const token = auth.accessToken;
        if (!token)
            throw new Error("No authenticated session");

        const session = sessionRef.current;
        const message = await sendLobbyMessageRequest(Number(lobbyID), content, token);
        addLobbyMessage(message, session, token);
    }, [auth.accessToken, addLobbyMessage]);

    const clearStartedMultiGame = useCallback(() => setStartedMultiGame(null), []);

    useEffect(() =>
    {
        if (canUseLobbies)
            void refreshLobbies().catch(() => {});

        if (auth.status === "unauthenticated")
            resetLobbies();
    }, [canUseLobbies, auth.status, refreshLobbies, resetLobbies]);

    useEffect(() =>
    {
        if (!canUseLobbies)
            return;

        const unsubscribeOpen = subscribeOpen(() =>
        {
            // Recover lobby changes missed during a disconnection.
            void refreshLobbies().catch(() => {});
        });

        const unsubscribeLobbyUpdated = subscribe("lobby_updated", message =>
        {
            if (!isLobbyResponse(message.lobby))
                return;

            const lobby = message.lobby;
            const lobbyID = String(lobby.id);
            markLobbyChanged(lobbyID);
            setLobbies(previous => ({
                ...previous,
                [lobbyID]: toLobbyData(lobby, previous[lobbyID]),
            }));

            // The invite is no longer actionable if the lobby is full
            // or the current user has already joined (possibly elsewhere).
            if (
                lobby.members.length >= MAX_LOBBY_MEMBERS ||
                lobby.members.some(member => member.user.id === auth.user?.id)
            )
                dismissLobbyInvite(lobbyID);
        });

        const unsubscribeLobbyClosed = subscribe("lobby_closed", message =>
        {
            if (typeof message.lobby_id !== "number")
                return;

            const lobbyID = String(message.lobby_id);
            markLobbyChanged(lobbyID);
            setLobbies(previous =>
            {
                if (!previous[lobbyID])
                    return previous;
                const next = { ...previous };
                delete next[lobbyID];
                return next;
            });
            dismissLobbyInvite(lobbyID);
        });

        const unsubscribeLobbyInvite = subscribe("lobby_invite", message =>
        {
            if (
                typeof message.lobby_id !== "number" ||
                typeof message.invitation_id !== "string" ||
                typeof message.lobby_name !== "string" ||
                typeof message.inviter !== "object" ||
                message.inviter === null
            )
                return;

            const invite: LobbyInvite = {
                lobby_id: message.lobby_id,
                invitation_id: message.invitation_id,
                lobby_name: message.lobby_name,
                inviter: message.inviter as PublicUser,
            };

            if (typeof invite.inviter.id !== "number" || deletedUserIDsRef.current.has(invite.inviter.id))
                return;

            inviteRevisionsRef.current[String(invite.lobby_id)] = ++inviteVersionRef.current;
            setLobbyInvites(previous => [
                ...previous.filter(existing => existing.lobby_id !== invite.lobby_id),
                invite,
            ]);
        });

        const unsubscribeAccountDeleted = subscribe("account_deleted", message =>
        {
            if (typeof message.user_id !== "number")
                return;

            const userID = message.user_id;
            deletedUserIDsRef.current.add(userID);
            setLobbyInvites(previous => previous.filter(invite => invite.inviter.id !== userID));
            setLobbies(previous =>
            {
                const next = { ...previous };
                for (const [lobbyID, lobby] of Object.entries(previous))
                {
                    const chatHistory = lobby.chatHistory.filter(entry => entry.sender.id !== userID);
                    if (chatHistory.length !== lobby.chatHistory.length)
                        next[lobbyID] = { ...lobby, chatHistory };
                }
                return next;
            });
        });

        const unsubscribeLobbyMessage = subscribe("lobby_message", message =>
        {
            if (!isLobbyMessage(message))
                return;

            const token = auth.accessToken;
            if (token)
                addLobbyMessage(message, sessionRef.current, token);
        });

        const unsubscribeLobbyStart = subscribe("lobby_start", message =>
        {
            if (
              typeof message.lobby_id !== "number" ||
              typeof message.game !== "object" ||
              message.game === null
            )
                return;

            const lobbyGame = message.game as ILobbyGame;
            if (typeof lobbyGame.game_session_id !== "string")
                return;

            setStartedMultiGame({
                lobbyId: String(message.lobby_id),
                gameSessionId: lobbyGame.game_session_id,
            });
        });

        return () =>
        {
            unsubscribeOpen();
            unsubscribeLobbyUpdated();
            unsubscribeLobbyClosed();
            unsubscribeLobbyInvite();
            unsubscribeAccountDeleted();
            unsubscribeLobbyMessage();
            unsubscribeLobbyStart();
        };
    }, [canUseLobbies, auth.accessToken, auth.user?.id, refreshLobbies, markLobbyChanged, dismissLobbyInvite, addLobbyMessage, subscribe, subscribeOpen]);

    const value = useMemo(() => ({
        lobbies,
        currentLobby,
        lobbyListStatus,
        lobbyInvites,
        lobbySwitchPending,
        startedMultiGame,
        resetLobbies,
        refreshLobbies,
        loadLobby,
        createLobby,
        closeLobby,
        joinLobby,
        switchToInvitedLobby,
        leaveLobby,
        lobbyStartGame,
        lobbyResumeGame,
        inviteFriend,
        dismissLobbyInvite,
        getChatHistory,
        loadLobbyMessages,
        sendLobbyChatMessage,
        clearStartedMultiGame,
        setLobbySwitchPending,
    }), [
        lobbies,
        currentLobby,
        lobbyListStatus,
        lobbyInvites,
        lobbySwitchPending,
        startedMultiGame,
        resetLobbies,
        refreshLobbies,
        loadLobby,
        createLobby,
        closeLobby,
        joinLobby,
        switchToInvitedLobby,
        leaveLobby,
        lobbyStartGame,
        lobbyResumeGame,
        inviteFriend,
        dismissLobbyInvite,
        getChatHistory,
        loadLobbyMessages,
        sendLobbyChatMessage,
        clearStartedMultiGame,
        setLobbySwitchPending,
    ]);

    return (
        <LobbiesContext.Provider value={value}>
            {children}
        </LobbiesContext.Provider>
    );
}

export function useLobbies()
{
    const context = useContext(LobbiesContext);
    if (!context)
        throw new Error("useLobbies() must be used within a LobbiesProvider");
    return context;
}
