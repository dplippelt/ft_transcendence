import { useNavigate } from "react-router-dom";
import Background from "../Background";
import { MenuTitle } from "../PageTitle";
import { MenuButtons } from "../ButtonContainers";
import styles from "./GameOver.module.scss";
import { GameState, RoutePath } from "../../utils/utils";
import { MenuButton } from "../Buttons";
import SideBar from "../SideBar";
import useBackToLobby from "../../hooks/useBackToLobby";

interface ISubText
{
	subText: string;
}

interface IButtons
{
	loggedIn: boolean;
    isOnline: boolean;
	gameResult: GameState;
	onReplay: () => void;
}

interface IGameOver
{
	loggedIn: boolean;
    isOnline: boolean;
	gameResult: GameState;
	onReplay: () => void;
}

function SubText( { subText } : ISubText )
{
	return <div className={styles.subText}>{subText}</div>;
}

function Buttons( { loggedIn, isOnline, gameResult, onReplay } :IButtons )
{
	const navigate = useNavigate();
    const backToLobby = useBackToLobby();

	const againText = gameResult === GameState.won ? "Play again" : "Try again";
    const buttonText = isOnline ? "Back to lobby" : "Exit game";

	function startNewGame() { onReplay(); }
	function exitGame()
    {
        if (isOnline)
        {
            backToLobby();
            return;
        }
        navigate( loggedIn ? RoutePath.mainMenu : RoutePath.landingPage );
    }

	return (
		<MenuButtons>
			{ !isOnline && <MenuButton label={againText} onClick={startNewGame} /> }
			<MenuButton label={buttonText} onClick={exitGame} />
		</MenuButtons>
	);
}

export default function GameOver( { loggedIn, isOnline, gameResult, onReplay } : IGameOver )
{
	const title = gameResult === GameState.won ? "Well done!" : "Game over!";
	const subText = gameResult === GameState.won ? "You Won!" : "You Lost...";

	return (
		<>
			<Background />
			<div className={styles.gameOver}>
				<MenuTitle title={title} />
				<SubText subText={subText} />
				<Buttons loggedIn={loggedIn} isOnline={isOnline} gameResult={gameResult} onReplay={onReplay} />
			</div>
			{ loggedIn && <SideBar /> }
		</>
	);
}
