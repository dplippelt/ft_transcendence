import { apiRequest } from "./http";
import type { PublicUser } from "./friendsApi";

export function getUserProfile(userID: number, accessToken: string): Promise<PublicUser>
{
    return apiRequest<PublicUser>(`/users/${userID}`, {}, accessToken);
}

export function getUserProfileByUsername(username: string, accessToken: string): Promise<PublicUser>
{
    return apiRequest<PublicUser>(`/users/by-username/${encodeURIComponent(username)}`, {}, accessToken);
}

export function deleteAccount(userID: number, accessToken: string): Promise<void>
{
    return apiRequest<void>(`/users/${userID}`, { method: "DELETE" }, accessToken);
}
