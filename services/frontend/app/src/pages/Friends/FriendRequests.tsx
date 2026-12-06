import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useFriends, type IFriendRequestData } from "../../contexts/FriendsContext";
import { Check, X, ChevronDown, ChevronUp } from "lucide-react";
import Avatar from "../../components/Avatar";
import ErrorText from "../../components/ErrorText";
import { ErrorType, mapFriendsApiError } from "../../utils/errors";
import { AvatarSize, PopupType, RoutePath } from "../../utils/utils";
import styles from "./FriendRequests.module.scss";

interface IFriendRequestRow
{
	request: IFriendRequestData;
	incoming: boolean;
}

function FriendRequestRow( { request, incoming } : IFriendRequestRow )
{
	const { acceptRequest, rejectRequest, cancelRequest, refreshFriends } = useFriends();
	const navigate = useNavigate();
	const [isSubmitting, setIsSubmitting] = useState(false);
	const [error, setError] = useState<ErrorType>(ErrorType.none);

	async function handleAction( action: (requestId: number) => Promise<void> )
	{
		if ( isSubmitting )
			return;

		setIsSubmitting(true);
		setError(ErrorType.none);

		try
		{
			await action(request.requestId);
		}
		catch (err)
		{
			const mapped = mapFriendsApiError(err);
			setError(mapped);

			// Another tab may have handled the request while we were acting.
			if ( mapped === ErrorType.friendRequestNotFound || mapped === ErrorType.friendRequestNotPending )
				await refreshFriends().catch(() => {});
		}
		finally
		{
			setIsSubmitting(false);
		}
	}

	return (
		<div className={styles.request}>
			<button className={styles.player} type="button" onClick={() => navigate(`${RoutePath.profile}/${request.username}`)}>
				<Avatar src={request.avatar} alt={`${request.username}'s avatar`} size={AvatarSize.smaller} />
				<span>{request.username}</span>
			</button>
			<div className={styles.actions}>
				{ incoming
					? <>
						<button className={styles.acceptButton} type="button" aria-label={`Accept request from ${request.username}`} title="Accept" disabled={isSubmitting} onClick={() => void handleAction(acceptRequest)}>
							<Check size={20} aria-hidden="true" />
						</button>
						<button className={styles.rejectButton} type="button" aria-label={`Reject request from ${request.username}`} title="Reject" disabled={isSubmitting} onClick={() => void handleAction(rejectRequest)}>
							<X size={20} aria-hidden="true" />
						</button>
					</>
					: <>
						<span className={styles.pending}>Pending</span>
						<button className={styles.cancelButton} type="button" aria-label={`Cancel request to ${request.username}`} disabled={isSubmitting} onClick={() => void handleAction(cancelRequest)}>Cancel</button>
					</>
				}
			</div>
			{ error !== ErrorType.none && <div className={styles.error}><ErrorText error={error} /></div> }
		</div>
	);
}

interface IFriendRequests
{
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

export default function FriendRequests( { setPopupType } : IFriendRequests )
{
	const { incomingRequests, outgoingRequests } = useFriends();
	const [showSentRequests, setShowSentRequests] = useState(false);

	return (
		<div className={styles.requestPopup} role="dialog" aria-labelledby="friend-requests-title">
			<div className={styles.header}>
				<h2 id="friend-requests-title">Friend Requests</h2>
				<button className={styles.closeButton} type="button" aria-label="Close friend requests" title="Close" onClick={() => setPopupType(PopupType.none)}>
					<X size={20} aria-hidden="true" />
				</button>
			</div>
			<div className={styles.requests}>
				{ incomingRequests.length === 0 && <p className={styles.empty}>No new friend requests.</p> }
				{ incomingRequests.map(request => <FriendRequestRow key={request.requestId} request={request} incoming />) }

				<div className={styles.sentSection}>
					<button className={styles.sentToggle} type="button" aria-expanded={showSentRequests} aria-controls="sent-friend-requests" onClick={() => setShowSentRequests(previous => !previous)}>
						Sent requests ({outgoingRequests.length})
						{ showSentRequests ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" /> }
					</button>
					<div id="sent-friend-requests" hidden={!showSentRequests}>
						{ outgoingRequests.length === 0 && <p className={styles.empty}>No sent requests.</p> }
						{ outgoingRequests.map(request => <FriendRequestRow key={request.requestId} request={request} incoming={false} />) }
					</div>
				</div>
			</div>
		</div>
	);
}
