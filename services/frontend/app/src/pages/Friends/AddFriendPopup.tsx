import React, { useState } from "react";
import ErrorText from "../../components/ErrorText";
import { ErrorType, mapFriendsApiError } from "../../utils/errors";
import { TextInput } from "../../components/TextInput";
import { PopupButtons } from "../../components/ButtonContainers";
import { MossButton } from "../../components/Buttons";
import { PopupType } from "../../utils/utils";
import { usernameError } from "../../utils/inputValidation";
import { useFriends } from "../../contexts/FriendsContext";
import { useCurrentUser } from "../../contexts/AuthContext";

interface IAddFriendPopup
{
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

export default function AddFriendPopup( { setPopupType } : IAddFriendPopup )
{
	const [error, setError] = useState<ErrorType>(ErrorType.none);
	const [username, setUsername] = useState<string>("");
	const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
	const user = useCurrentUser();
	const { addFriend } = useFriends();

	async function usernameCheck()
	{
		if ( isSubmitting )
			return;

		const trimmedUsername = username.trim();
		const validation = usernameError(trimmedUsername);
		if ( validation !== ErrorType.none )
			return setError(validation);

		if ( user.username && trimmedUsername.toLowerCase() === user.username.toLowerCase() )
			return setError(ErrorType.cannotAddSelf);

		setError(ErrorType.none);
		setIsSubmitting(true);

		try
		{
			await addFriend({ username: trimmedUsername });
			setPopupType(PopupType.none);
		}
		catch (err)
		{
			setError(mapFriendsApiError(err));
		}
		finally
		{
			setIsSubmitting(false);
		}
	}

	return (
		<>
			{ error !== ErrorType.none && <ErrorText error={error}/> }
			<TextInput label="Add new friend:" placeholder="Friend's username" setter={setUsername} id="newUsername" autoComplete="off" />
			<PopupButtons>
				<MossButton label={isSubmitting ? "Adding..." : "Add"} onClick={ usernameCheck } disabled={isSubmitting} />
				<MossButton label="Cancel" onClick={ () => setPopupType(PopupType.none) } />
			</PopupButtons>
		</>
	)
}
