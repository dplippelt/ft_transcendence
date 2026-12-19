import { useNavigate } from "react-router-dom";
import { GameType, getPathToGame, PopupType } from "../utils/utils";
import { useState } from "react";
import { ErrorType } from "../utils/errors";
import ErrorText from "./ErrorText";
import { PopupButtons } from "./ButtonContainers";
import { MossButton } from "./Buttons";
import styles from "./OperatorSelectionPopup.module.scss";
import { useOperators } from "../contexts/OperatorContext";
import OperatorSettings from "./OperatorSettings";
import useGameStartRestriction from "../hooks/useGameStartRestriction";

interface IOperatorSelectionPopup
{
	gameType: GameType;
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
	// Starts the game instead of navigating to it (online co-op: the server
	// creates the session and both players are sent to it).
	onStart?: ( ops: number ) => void;
	// The start request is in flight: Start is disabled, Cancel still closes the popup.
	pending?: boolean;
}

export default function OperatorSelectionPopup( { gameType, setPopupType, onStart, pending=false } : IOperatorSelectionPopup )
{
	const navigate = useNavigate();
	const { operators, saveOperators } = useOperators();
	const { getOfflineGameRestriction, refreshLobbies } = useGameStartRestriction();

	const [ops, setOps] = useState<number>(operators);
	const [error, setError] = useState<ErrorType>(ErrorType.none);

	function handleStart()
	{
		if (pending)
			return;

		if (!onStart)
		{
			const restriction = getOfflineGameRestriction();
			if (restriction !== ErrorType.none)
			{
				setError(restriction);
				if (restriction === ErrorType.gameStartLobbyUnavailable)
					void refreshLobbies().catch(() => {});
				return;
			}
		}

		if ( !ops )
		{
			setError(ErrorType.noOperatorsSelected);
			return;
		}
		setError(ErrorType.none);
		saveOperators(ops);

		if (onStart)
		{
			onStart(ops);
			return;
		}
		if (gameType === GameType.OnlineCoop)
			return;
		setPopupType(PopupType.none);
		navigate(getPathToGame(ops, gameType));
	}

	function handleCancel()
	{
		setPopupType(PopupType.none);
	}

	return (
		<>
			{ error !== ErrorType.none && <ErrorText error={error} /> }
			<div className={styles.query}>Select operators to include in game</div>
			<OperatorSettings setOps={setOps} extraStyling={styles.checkbox} />
			<PopupButtons>
				<MossButton label="Cancel" onClick={handleCancel} />
				<MossButton label="Start" onClick={handleStart} disabled={pending} />
			</PopupButtons>
		</>
	)
}

