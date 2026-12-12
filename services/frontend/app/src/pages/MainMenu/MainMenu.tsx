import { useNavigate } from "react-router-dom";
import styles from "./MainMenu.module.scss"
import { AppTitle } from "../../components/PageTitle";
import { MenuButtons } from "../../components/ButtonContainers";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { useAuth } from "../../contexts/AuthContext";
import { useFriends } from "../../contexts/FriendsContext";
import { MenuButton } from "../../components/Buttons";
import { GameType, PopupType, RoutePath } from "../../utils/utils";
import SideBar from "../../components/SideBar";
import useSessionCleanup from "../../hooks/useSessionCleanup";
import { useError } from "../../contexts/ErrorContext";
import { ErrorType } from "../../utils/errors";
import Popup from "../../components/Popup";
import ErrorPopup from "../../components/ErrorPopup";
import React, { useState } from "react";
import OperatorSelectionPopup from "../../components/OperatorSelectionPopup";
import useGameStartRestriction from "../../hooks/useGameStartRestriction";

interface IButtons
{
	setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
}

function Buttons( { setPopupType } : IButtons )
{
	const navigate = useNavigate();
    const { logout } = useAuth();
    const { incomingRequests } = useFriends();
	const sessionCleanup = useSessionCleanup();
	const { setError } = useError();
	const { getSinglePlayerRestriction, refreshLobbies } = useGameStartRestriction();

	function handleLogout()
	{
		logout();
		sessionCleanup();
		navigate(RoutePath.landingPage);
	}

	function handleNewGame()
	{
		const restriction = getSinglePlayerRestriction();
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
		<MenuButtons>
			<MenuButton label="New game" onClick={handleNewGame} />
			<MenuButton label="Multiplayer" onClick={ () => navigate(RoutePath.multiplayer) } />
			<MenuButton label={incomingRequests.length ? `Friends (${incomingRequests.length})` : "Friends"} onClick={ () => navigate(RoutePath.friends) } />
			<MenuButton label="Profile" onClick={ () => navigate(RoutePath.profile) } />
			<MenuButton label="How to play" onClick={ () => navigate(RoutePath.howToPlay) } />
			<MenuButton label="Settings" onClick={ () => navigate(RoutePath.settings) } />
			<MenuButton label="Logout" onClick={ handleLogout } />
		</MenuButtons>
	)
}

export default function MainMenu()
{
	const { error } = useError();
	const [ popupType, setPopupType ] = useState<PopupType>(PopupType.none);

	return (
		<>
			<Background/>
			<Page extraStyling={styles.mainMenuPage}>
				<AppTitle />
				<Buttons setPopupType={setPopupType} />
				<SideBar />

				{
					error !== ErrorType.none &&
					<Popup>
						<ErrorPopup />
					</Popup>
				}

				{
					popupType === PopupType.operatorSelection &&
					<Popup>
						<OperatorSelectionPopup setPopupType={setPopupType} gameType={GameType.SinglePlayer} />
					</Popup>
				}
			</Page>
		</>
	)
}
