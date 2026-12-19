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
	onStart?: ( ops: number ) => Promise<void>;
}

export default function OperatorSelectionPopup( { gameType, setPopupType, onStart } : IOperatorSelectionPopup )
{
	const navigate = useNavigate();
	const { operators, saveOperators } = useOperators();
	const { getOfflineGameRestriction, refreshLobbies } = useGameStartRestriction();

	const [ops, setOps] = useState<number>(operators);
	const [error, setError] = useState<ErrorType>(ErrorType.none);
	const [pending, setPending] = useState<boolean>(false);

	async function startOnline( start: ( ops: number ) => Promise<void> )
	{
		setPending(true);
		try
		{
			await start(ops);
		}
		finally
		{
			setPending(false);
		}
	}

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
			void startOnline(onStart);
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

