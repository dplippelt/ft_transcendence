import { apiRequest } from "./http";
import type { PublicUser } from "./friendsApi";

export type LobbyRole = "host" | "guest";

// Keep in sync with LobbyMessageCreate.content in the backend.
export const LOBBY_MESSAGE_MAX_LENGTH = 2000;

export interface ILobbyMemberResponse
{
	user: PublicUser;
	role: LobbyRole;
	joined_at: string;
}

export interface ILobbyResponse
{
	id: number;
	name: string;
	created_at: string;
	members: ILobbyMemberResponse[];
    in_game: boolean;
}

export interface ILobbyMessageResponse
{
	id: number;
	lobby_id: number;
	sender: PublicUser;
	content: string;
	created_at: string;
}

export interface ILobbyInviteResponse
{
	delivered: boolean;
}

export interface ILobbyGame
{
    game_session_id: string;
}

export function getLobbies(accessToken: string,): Promise<ILobbyResponse[]>
{
    return apiRequest<ILobbyResponse[]>("/lobbies", {}, accessToken);
}

export function getLobby(lobbyId: number, accessToken: string): Promise<ILobbyResponse>
{
    return apiRequest<ILobbyResponse>(`/lobbies/${lobbyId}`, {}, accessToken);
}

export function createLobby(name: string, accessToken: string): Promise<ILobbyResponse>
{
    return apiRequest<ILobbyResponse>("/lobbies",
        {
            method: "POST",
            body: JSON.stringify({ name }),
        },
        accessToken);
}

export function joinLobby(lobbyId: number, accessToken: string): Promise<ILobbyResponse>
{
    return apiRequest<ILobbyResponse>(`/lobbies/${lobbyId}/join`,
        {
            method: "POST"
        },
        accessToken);
}

// Only invitation acceptance calls this endpoint. Ordinary lobby joins must
// continue enforcing the one-lobby-per-player restriction.
export function switchLobby(lobbyId: number, invitationId: string, confirmed: boolean, accessToken: string): Promise<ILobbyResponse>
{
    return apiRequest<ILobbyResponse>(`/lobbies/${lobbyId}/switch`,
        {
            method: "POST",
            body: JSON.stringify({ invitation_id: invitationId, confirmed }),
        },
        accessToken);
}

export function leaveLobby(lobbyId: number, accessToken: string): Promise<void>
{
    return apiRequest<void>(`/lobbies/${lobbyId}/leave`,
        {
            method: "POST"
        },
        accessToken);
}

export function closeLobby(lobbyId: number, accessToken: string): Promise<void>
{
    return apiRequest<void>(`/lobbies/${lobbyId}`,
        {
            method: "DELETE"
        },
        accessToken);
}

export function getLobbyMessages(lobbyId: number, accessToken: string): Promise<ILobbyMessageResponse[]>
{
    return apiRequest<ILobbyMessageResponse[]>(`/lobbies/${lobbyId}/messages`, {}, accessToken);
}

export function sendLobbyMessage(lobbyId: number, content: string, accessToken: string): Promise<ILobbyMessageResponse>
{
    return apiRequest<ILobbyMessageResponse>(`/lobbies/${lobbyId}/messages`,
        {
            method: "POST",
            body: JSON.stringify({ content }),
        },
        accessToken);
}

export function inviteToLobby(lobbyId: number, friendId: number, accessToken: string): Promise<ILobbyInviteResponse>
{
    return apiRequest<ILobbyInviteResponse>(`/lobbies/${lobbyId}/invite`,
        {
            method: "POST",
            body: JSON.stringify({ friend_id: friendId }),
        },
        accessToken);
}

export function lobbyStartGame(lobbyId: number, opsMask: number, accessToken: string): Promise<ILobbyGame>
{
    return apiRequest<ILobbyGame>(`/lobbies/${lobbyId}/start`, 
        {
            method: "POST",
            body: JSON.stringify({ ops_mask: opsMask }),
        },
        accessToken);
}

export function getLobbyGame(lobbyId: number, accessToken: string): Promise<ILobbyGame>
{
    return apiRequest<ILobbyGame>(`/lobbies/${lobbyId}/game`,
        {},
        accessToken);
}
