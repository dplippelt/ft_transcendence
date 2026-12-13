import { useNavigate } from "react-router-dom";
import styles from "./LandingPage.module.scss"
import { AppTitle } from "../../components/PageTitle";
import { MenuButtons } from "../../components/ButtonContainers";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { MenuButton } from "../../components/Buttons";
import { buildRoute, DEFAULT_OPS_MASK, GameType, getPathToGame, RouteParamKey, RouteParamValue, RoutePath } from "../../utils/utils";

function GameDescription()
{
	return (
		<div className={styles.gameDescription}>
			Fight your way to the bottom of the dungeon in this card-based dungeon crawler, where every attack is an equation.
			Brave the depths alone, or team up with a friend in local or online co-op.
		</div>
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
			<MenuButton label="How to play" onClick={ () => navigate(RoutePath.howToPlay) } />
		</MenuButtons>
	)
}

export default function LandingPage()
{
	return (
		<>
			<Background />
			<Page>
				<AppTitle />
				<GameDescription />
				<Buttons />
			</Page>
		</>
	)
}
