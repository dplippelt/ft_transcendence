import { PopupButtons } from "../../components/ButtonContainers";
import { MossButton } from "../../components/Buttons";
import Popup from "../../components/Popup";
import styles from "./InputWarningPopup.module.scss";

export default function InputWarningPopup( { onDismiss } : { onDismiss: () => void } )
{
	return (
		<Popup>
			<div className={styles.inputWarning}>
				This game requires a keyboard and may not be supported on this device.
			</div>
			<PopupButtons>
				<MossButton label="Continue anyway" onClick={onDismiss} />
			</PopupButtons>
		</Popup>
	)
}
