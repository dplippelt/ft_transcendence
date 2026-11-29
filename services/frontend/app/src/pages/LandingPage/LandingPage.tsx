import { useNavigate } from "react-router-dom";
import { useState } from "react";
import styles from "./LandingPage.module.scss"
import { AppTitle } from "../../components/PageTitle";
import { MenuButtons } from "../../components/ButtonContainers";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { MenuButton } from "../../components/Buttons";
import { buildRoute, DEFAULT_OPS_MASK, GameType, getPathToGame, RouteParamKey, RouteParamValue, RoutePath } from "../../utils/utils";
import useHasKeyboard from "../../hooks/useHasKeyboard";
import InputWarningPopup from "./InputWarningPopup";

const INPUT_WARNING_DISMISSED_KEY = "inputWarningDismissed";

function isInputWarningDismissed() : boolean
{
	return sessionStorage.getItem(INPUT_WARNING_DISMISSED_KEY) === "true";
}

function GameDescription()
{
	return (
		<div className={styles.gameDescription}>Short game description, similar to short Steam game descriptions on store pages.</div>
	)
}

function Buttons()
{
	const navigate = useNavigate();

	function handleNewGame()
	{
		const ops = parseInt(DEFAULT_OPS_MASK, 2);
		navigate(getPathToGame(ops, GameType.SinglePlayer));
	}

	return (
		<MenuButtons>
			<MenuButton label="Start game" onClick={handleNewGame} />
			<MenuButton label="Login" onClick={ () => navigate(buildRoute(RoutePath.auth, { [RouteParamKey.mode]: RouteParamValue.login })) } />
			<MenuButton label="How to play" onClick={ () => {} } />
		</MenuButtons>
	)
}

export default function LandingPage()
{
	const hasKeyboard = useHasKeyboard();
	const [warningDismissed, setWarningDismissed] = useState<boolean>(isInputWarningDismissed);

	function handleDismissWarning()
	{
		setWarningDismissed(true);
		sessionStorage.setItem(INPUT_WARNING_DISMISSED_KEY, "true");
	}

	return (
		<>
			<Background />
			<Page>
				<AppTitle />
				<GameDescription />
				<Buttons />
				{ !hasKeyboard && !warningDismissed && <InputWarningPopup onDismiss={handleDismissWarning} /> }
			</Page>
		</>

	)
}
