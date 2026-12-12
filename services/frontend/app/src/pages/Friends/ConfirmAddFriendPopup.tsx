import React, { useState } from "react";
import { PopupButtons } from "../../components/ButtonContainers";
import { MossButton } from "../../components/Buttons";
import ErrorText from "../../components/ErrorText";
import { useFriends } from "../../contexts/FriendsContext";
import { ErrorType, mapFriendsApiError } from "../../utils/errors";
import { PopupType } from "../../utils/utils";
import styles from "./FriendPopup.module.scss";

interface IConfirmAddFriendPopup
{
	userID: number;
	username: string;
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

// Used where the user is already known (e.g. a public profile), so no username has to be typed.
// The request targets the user ID, so a rename in the meantime can't redirect it to someone else.
export default function ConfirmAddFriendPopup( { userID, username, setPopupType } : IConfirmAddFriendPopup )
{
	const { addFriend } = useFriends();
	const [error, setError] = useState<ErrorType>(ErrorType.none);
	const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

	async function handleAddFriend()
	{
		if ( isSubmitting )
			return;

		setError(ErrorType.none);
		setIsSubmitting(true);

		try
		{
			await addFriend({ user_id: userID });
			setPopupType(PopupType.none);
		}
		catch (err)
		{
			setError(mapFriendsApiError(err));
			setIsSubmitting(false);
		}
	}

	return (
		<>
			{ error !== ErrorType.none && <ErrorText error={error}/> }
			<label className={styles.query}>{`Send ${username} a friend request?`}</label>
			<PopupButtons>
				<MossButton label={isSubmitting ? "Sending..." : "Send"} onClick={handleAddFriend} />
				<MossButton label="Cancel" onClick={ () => setPopupType(PopupType.none) } />
			</PopupButtons>
		</>
	)
}
