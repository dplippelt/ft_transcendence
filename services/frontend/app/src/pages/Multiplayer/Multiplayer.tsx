import { useNavigate } from "react-router-dom";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { MenuTitle } from "../../components/PageTitle";
import SideBar from "../../components/SideBar";
import { GameType, PopupType, RoutePath } from "../../utils/utils";
import { MenuButtons } from "../../components/ButtonContainers";
import { MenuButton } from "../../components/Buttons";
import styles from "./Multiplayer.module.scss";
import { useState } from "react";
import Popup from "../../components/Popup";
import CreateLobbyPopup from "./CreateLobbyPopup";
import OperatorSelectionPopup from "../../components/OperatorSelectionPopup";
import useBack from "../../hooks/useBack";
import useGameStartRestriction from "../../hooks/useGameStartRestriction";
import { useError } from "../../contexts/ErrorContext";
import { ErrorType } from "../../utils/errors";
import ErrorPopup from "../../components/ErrorPopup";

interface IButtons
{
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

function Buttons( { setPopupType } : IButtons )
{
	const navigate = useNavigate();
	const goBack = useBack();
	const { setError } = useError();
	const { getOfflineGameRestriction, refreshLobbies } = useGameStartRestriction();

	function handleLocalCoop()
	{
		const restriction = getOfflineGameRestriction();
		if (restriction !== ErrorType.none)
		{
			setError(restriction);
			if (restriction === ErrorType.gameStartLobbyUnavailable)
				void refreshLobbies().catch(() => {});
			return;
		}
		setError(ErrorType.none);
		setPopupType(PopupType.operatorSelection);
	}

	return (
		<MenuButtons extraStyling={styles.buttonsOffset}>
			<MenuButton label="Create game" onClick={() => setPopupType(PopupType.createLobby) } />
			<MenuButton label="Browse games" onClick={ () => navigate(RoutePath.mpBrowser) } />
			<MenuButton label="Local co-op" onClick={handleLocalCoop} />
			<MenuButton label="Back" onClick={ () => goBack(RoutePath.mainMenu) } />
		</MenuButtons>
	);
}

export default function Multiplayer()
{
	const { error } = useError();
	const [ popupType, setPopupType ] = useState<PopupType>(PopupType.none);

	return (
		<>
			<Background />
			<Page>
				<MenuTitle title="Multiplayer" />
				<Buttons setPopupType={setPopupType} />
				<SideBar />
				{ error !== ErrorType.none && <Popup><ErrorPopup /></Popup> }
				{ popupType === PopupType.createLobby && <Popup> <CreateLobbyPopup setPopupType={setPopupType} /> </Popup> }
				{ popupType === PopupType.operatorSelection && <Popup> <OperatorSelectionPopup setPopupType={setPopupType} gameType={GameType.LocalCoop} /> </Popup> }
			</Page>
		</>
	);
}
