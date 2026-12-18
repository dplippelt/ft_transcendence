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
    // The URL username this result was fetched for. Differs from username only during a rename,
    // until the router has caught up with the redirect to the new name (then it's reset to username).
    requestedUsername: string;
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

interface IProfileDetails
{
  user: PublicUser;
  fallbackUsername: string;
}

interface IProfileContent
{
  validUsername: boolean;
  profileResult: IProfileResult | null;
  username: string;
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

function ProfileDetails( { user, fallbackUsername } : IProfileDetails )
{
  const { friends, incomingRequests, outgoingRequests } = useFriends();
  const [popupType, setPopupType] = useState<PopupType>(PopupType.none);
  const friend = friends[String(user.id)];

  function getFriendshipStatus(): string
  {
    if ( friend )
      return "Friends";
    if ( incomingRequests.some(request => request.userID === String(user.id)) )
      return "Incoming friend request";
    if ( outgoingRequests.some(request => request.userID === String(user.id)) )
      return "Friend request pending";
    return "Not friends";
  }

  return (
    <div className={styles.profileInfo}>
      <div className={sharedStyle.profileLabel}>Avatar:</div>
      <Avatar src={user.avatar_url ?? noAvatar} fallbackSrc={noAvatar} alt={`${user.username ?? "Player"}'s avatar`} size={AvatarSize.medium} />
      <div className={sharedStyle.profileLabel}>Username:</div>
      <div className={sharedStyle.textInfo}>{user.username ?? "Not set"}</div>
      <div className={sharedStyle.profileLabel}>Display name:</div>
      <div className={sharedStyle.textInfo}>{user.display_name ?? "Not set"}</div>
      <div className={sharedStyle.profileLabel}>Friendship:</div>
      <Friendship friendID={String(user.id)} getFriendshipStatus={getFriendshipStatus} setPopupType={setPopupType} />
      { friend && <>
          <div className={sharedStyle.profileLabel}>Status:</div>
          <div className={sharedStyle.textInfo}>{friend.isOnline ? "Online" : "Offline"}</div>
        </> }
      { popupType === PopupType.addFriend && <Popup> <ConfirmAddFriendPopup userID={user.id} username={user.username ?? fallbackUsername} setPopupType={setPopupType} /> </Popup> }
      { popupType === PopupType.removeFriend && <Popup> <RemoveFriendPopup setPopupType={setPopupType} /> </Popup> }
    </div>
  );
}

function ProfileContent( { validUsername, profileResult, username } : IProfileContent )
{
  const user = profileResult?.user;

  if ( !validUsername )
    return <div>Invalid username</div>;
  if ( profileResult?.error )
    return <div role="alert">{profileResult.error}</div>;
  if ( !user )
    return <div>Loading profile...</div>;
  return <ProfileDetails key={user.id} user={user} fallbackUsername={username} />;
}

export default function PublicProfile()
{
    const navigate = useNavigate();
    const { username = "" } = useParams();
    const { auth } = useAuth();
    const currentUser = useCurrentUser();
    const { subscribe, subscribeOpen } = useWebSocket();
    const [result, setResult] = useState<IProfileResult | null>(null);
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
        const deletedUserIDs = new Set<number>();

        function showDeletedProfile()
        {
            revision++;
            resolvedUserRef.current = null;
            setResult({ username, requestedUsername: username, viewerID: currentUser.id, error: "Player not found" });
        }

        function refreshProfile()
        {
            if (userID !== null && deletedUserIDs.has(userID))
                return;

            const requestRevision = ++revision;

            ( userID === null ? getUserProfileByUsername(username, accessToken) : getUserProfile(userID, accessToken) )
                .then(user =>
                {
                    if ( requestRevision !== revision )
                        return;
                    userID = user.id;
                    if (deletedUserIDs.has(userID))
                    {
                        showDeletedProfile();
                        return;
                    }
                    resolvedUserRef.current = { username: user.username ?? username, id: user.id, currentUserID: currentUser.id };
                    if ( user.username && user.username !== username )
                        navigate(generatePath(RoutePath.playerProfile, { username: user.username }), { replace: true });
                    setResult({ username: user.username ?? username, requestedUsername: username, viewerID: currentUser.id, user });
                })
                .catch(err =>
                {
                    if ( requestRevision !== revision )
                        return;
                    resolvedUserRef.current = null;
                    setResult({
                        username: username,
                        requestedUsername: username,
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
        const unsubscribeAccountDeleted = subscribe("account_deleted", message =>
        {
            if (typeof message.user_id !== "number")
                return;

            deletedUserIDs.add(message.user_id);
            if (message.user_id === userID)
                showDeletedProfile();
        });
        const unsubscribeOpen = subscribeOpen(refreshProfile);
        if ( !alreadyResolved )
            refreshProfile();

        return () =>
        {
            // Invalidate pending responses on navigation or session changes.
            revision++;
            unsubscribeProfile();
            unsubscribeAccountDeleted();
            unsubscribeOpen();
        };
    }, [validUsername, username, currentUser.id, currentUser.username, auth.accessToken, subscribe, subscribeOpen, navigate]);

    if ( validUsername && username.toLowerCase() === currentUser.username?.toLowerCase() )
        return <Navigate to={RoutePath.profile} replace />;

    const matchesURL = ( name: string ) => name.toLowerCase() === username.toLowerCase();

    // The router has caught up with a rename redirect: stop accepting the old name, so that it
    // can't show this user's profile (or keep their popup) if the old name is visited again
    if ( result && result.requestedUsername !== result.username && matchesURL(result.username) )
        setResult({ ...result, requestedUsername: result.username });

    const resultMatchesPage = validUsername
                                && result
                                && ( matchesURL(result.username) || matchesURL(result.requestedUsername) )
                                && result.viewerID === currentUser.id;

    const profileResult = resultMatchesPage ? result : null;

    return (
        <>
            <Background />
            <Page>
                <MenuTitle title="Player Profile" />
                <div className={styles.profileWindow}>
                    <ProfileContent
                      validUsername={validUsername}
                      profileResult={profileResult}
                      username={username}
                    />
                </div>
                <BottomButtons>
                    <BackButton fallback={RoutePath.friends} />
                </BottomButtons>
                <SideBar />
            </Page>
        </>
    );
}
