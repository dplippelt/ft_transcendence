import { useState } from "react";
import { PopupButtons } from "./ButtonContainers";
import { MossButton } from "./Buttons";
import Popup from "./Popup";
import useHasKeyboard from "../hooks/useHasKeyboard";
import styles from "./KeyboardWarning.module.scss";

const WARNING_DISMISSED_KEY = "keyboardWarningDismissed";

function isKeyboardWarningDismissed() : boolean
{
	try {
		return sessionStorage.getItem(WARNING_DISMISSED_KEY) === "true";
	}
	catch {
		return false;
	}
}

export default function KeyboardWarning()
{
	const hasKeyboard = useHasKeyboard();
	const [dismissed, setDismissed] = useState<boolean>(isKeyboardWarningDismissed);

	function handleDismiss()
	{
		setDismissed(true);
		try {
			sessionStorage.setItem(WARNING_DISMISSED_KEY, "true");
		}
		catch {
			/* storage unavailable; dismissal lasts only until reload */
		}
	}

	if ( hasKeyboard || dismissed )
		return null;

	return (
		<Popup backdropStyling={styles.backdrop}>
			<div className={styles.keyboardWarning}>
				This game requires a keyboard and may not be supported on this device.
			</div>
			<PopupButtons>
				<MossButton label="Continue anyway" onClick={handleDismiss} />
			</PopupButtons>
		</Popup>
	);
}
