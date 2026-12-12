import React, { useEffect, useRef, useState } from "react";
import { generatePath, Navigate, useNavigate, useParams } from "react-router-dom";
import { getUserProfile, getUserProfileByUsername } from "../../api/usersApi";
import type { PublicUser } from "../../api/friendsApi";
import { ApiError } from "../../api/http";
import { useAuth, useCurrentUser } from "../../contexts/AuthContext";
import { useFriends } from "../../contexts/FriendsContext";
import { useWebSocket } from "../../contexts/WebSocketContext";
import { AvatarSize, PopupType, RoutePath } from "../../utils/utils";
import Avatar from "../../components/Avatar";
import Background from "../../components/Background";
import { BottomButtons } from "../../components/ButtonContainers";
import { AddFriendButton, BackButton, RemoveFriendButton } from "../../components/Buttons";
import Page from "../../components/Page";
import { MenuTitle } from "../../components/PageTitle";
import noAvatar from "../../assets/no_avatar.png";
import sharedStyle from "./Profile.module.scss";
import styles from "./PublicProfile.module.scss";
import SideBar from "../../components/SideBar";
import Popup from "../../components/Popup";
import ConfirmAddFriendPopup from "../Friends/ConfirmAddFriendPopup";
import RemoveFriendPopup from "../Friends/RemoveFriendPopup";

interface IProfileResult
{
    username: string;
    viewerID: number;
    user?: PublicUser;
    error?: string;
}

interface IFriendShip
{
  friendID: string;
  getFriendshipStatus: () => string;
  setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

interface ResolvedUser
{
  username: string;
  id: number;
  currentUserID: number;
}

function Friendship( { friendID, getFriendshipStatus, setPopupType } : IFriendShip )
{
  const { setSelectedFriendID } = useFriends();
  const friendshipStatus = getFriendshipStatus();

  function handleRemoveFriend()
  {
    setSelectedFriendID(friendID);
    setPopupType(PopupType.removeFriend);
  }

  return (
    <div className={styles.friendship}>
      <div className={sharedStyle.textInfo}>{friendshipStatus}</div>
      { friendshipStatus === "Friends" && <RemoveFriendButton onClick={handleRemoveFriend} /> }
      { friendshipStatus === "Not friends" && <AddFriendButton onClick={ () => setPopupType(PopupType.addFriend) } /> }
    </div>
  );
}

export default function PublicProfile()
{
    const navigate = useNavigate();
    const { username = "" } = useParams();
    const { auth } = useAuth();
    const currentUser = useCurrentUser();
    const { friends, incomingRequests, outgoingRequests } = useFriends();
    const { subscribe, subscribeOpen } = useWebSocket();
    const [result, setResult] = useState<IProfileResult | null>(null);
    const [popupType, setPopupType] = useState<PopupType>(PopupType.none);
    // The last username -> ID resolution. Outlives the effect so following a rename (which changes
    // the URL and re-runs the effect) keeps using the known ID instead of looking the new name up again.
    const resolvedUserRef = useRef<ResolvedUser | null>(null);

    const validUsername = Boolean(username && /^[a-zA-Z0-9_.-]{3,50}$/.test(username));

    useEffect(() =>
    {
        if ( !validUsername || username.toLowerCase() === currentUser.username?.toLowerCase() || !auth.accessToken )
            return;

        const accessToken = auth.accessToken;
        let revision = 0;
        const resolved = resolvedUserRef.current;
        const alreadyResolved = resolved !== null
            && resolved.currentUserID === currentUser.id
            && resolved.username.toLowerCase() === username.toLowerCase();
        let userID: number | null = alreadyResolved ? resolved.id : null;

        function refreshProfile()
        {
            const requestRevision = ++revision;

            ( userID === null ? getUserProfileByUsername(username, accessToken) : getUserProfile(userID, accessToken) )
                .then(user =>
                {
                    if ( requestRevision !== revision )
                        return;
                    userID = user.id;
                    resolvedUserRef.current = { username: user.username ?? username, id: user.id, currentUserID: currentUser.id };
                    if ( user.username && user.username.toLowerCase() !== username.toLowerCase() )
                        navigate(generatePath(RoutePath.playerProfile, { username: user.username }), { replace: true });
                    setResult({ username: user.username ?? username, viewerID: currentUser.id, user });
                })
                .catch(err =>
                {
                    if ( requestRevision !== revision )
                        return;
                    resolvedUserRef.current = null;
                    setResult({
                        username: username,
                        viewerID: currentUser.id,
                        error: err instanceof ApiError && err.status === 404 ? "Player not found" : "Unable to load player profile",
                    });
                });
        }

        const unsubscribeProfile = subscribe("public_profile_changed", message =>
        {
            if ( message.user_id === userID )
                refreshProfile();
        });
        const unsubscribeOpen = subscribeOpen(refreshProfile);
        if ( !alreadyResolved )
            refreshProfile();

        return () =>
        {
            // Invalidate pending responses on navigation or session changes.
            revision++;
            unsubscribeProfile();
            unsubscribeOpen();
        };
    }, [validUsername, username, currentUser.id, currentUser.username, auth.accessToken, subscribe, subscribeOpen, navigate]);

    if ( validUsername && username.toLowerCase() === currentUser.username?.toLowerCase() )
        return <Navigate to={RoutePath.profile} replace />;

    const profileResult = validUsername && result?.username.toLowerCase() === username.toLowerCase() && result.viewerID === currentUser.id ? result : null;
    const user = profileResult?.user;

    function getFriendshipStatus(): string
    {
        if ( !user )
            return "Not friends";
        if ( friends[String(user.id)] )
            return "Friends";
        if ( incomingRequests.some(request => request.userID === String(user.id)) )
            return "Incoming friend request";
        if ( outgoingRequests.some(request => request.userID === String(user.id)) )
            return "Friend request pending";
        return "Not friends";
    }

    return (
        <>
            <Background />
            <Page>
                <MenuTitle title="Player Profile" />
                <div className={styles.profileWindow}>
                    { !validUsername ? <div>Invalid username</div>
                    : profileResult?.error ? <div role="alert">{profileResult.error}</div>
                    : !user ? <div>Loading profile...</div>
                    :
                        <div className={styles.profileInfo}>
                            <div className={sharedStyle.profileLabel}>Avatar:</div>
                            <Avatar src={user.avatar_url ?? noAvatar} fallbackSrc={noAvatar} alt={`${user.username ?? "Player"}'s avatar`} size={AvatarSize.medium} />
                            <div className={sharedStyle.profileLabel}>Username:</div>
                            <div className={sharedStyle.textInfo}>{user.username ?? "Not set"}</div>
                            <div className={sharedStyle.profileLabel}>Display name:</div>
                            <div className={sharedStyle.textInfo}>{user.display_name ?? "Not set"}</div>
                            <div className={sharedStyle.profileLabel}>Friendship:</div>
                            <Friendship friendID={String(user.id)} getFriendshipStatus={getFriendshipStatus} setPopupType={setPopupType} />
                            { friends[String(user.id)] && <>
                                <div className={sharedStyle.profileLabel}>Status:</div>
                                <div className={sharedStyle.textInfo}>{friends[String(user.id)].isOnline ? "Online" : "Offline"}</div>
                              </> }
                            { popupType === PopupType.addFriend && <Popup> <ConfirmAddFriendPopup userID={user.id} username={user.username ?? username} setPopupType={setPopupType} /> </Popup> }
                            { popupType === PopupType.removeFriend && <Popup> <RemoveFriendPopup setPopupType={setPopupType} /> </Popup> }
                        </div>
                    }
                </div>
                <BottomButtons>
                    <BackButton fallback={RoutePath.friends} />
                </BottomButtons>
                <SideBar />
            </Page>
        </>
    );
}
