import { Link } from "react-router-dom";
import React, {
	useEffect,
	useMemo,
	useState,
} from "react";

import Background from "../../components/Background";
import Page from "../../components/Page";
import { MenuTitle } from "../../components/PageTitle";
import SideBar from "../../components/SideBar";

import { BottomButtons } from "../../components/ButtonContainers";

import ColumnButton, {
	BackButton,
	JoinButton,
	RefreshButton,
} from "../../components/Buttons";

import {
	RoutePath,
	SortBy,
} from "../../utils/utils";

import styles from "./LobbiesBrowser.module.scss";

import {
	useLobbies,
	type LobbyData,
} from "../../contexts/LobbiesContext";

import { ErrorType, mapLobbyApiError } from "../../utils/errors";
import Popup from "../../components/Popup";
import ErrorPopup from "../../components/ErrorPopup";
import { useError } from "../../contexts/ErrorContext";

type Lobby = [string, LobbyData];

interface ILobbies
{
	lobbiesArr: Lobby[];
}

interface IColumnTitles
{
	sortBy: SortBy;
    setSortBy: React.Dispatch<React.SetStateAction<SortBy>>;
    onRefresh: () => void;
}


function ColumnTitles({ sortBy, setSortBy, onRefresh }: IColumnTitles,)
{
	function onSortByName()
	{
		setSortBy(prev =>
		{
			switch (prev)
			{
				case SortBy.name:
					return SortBy.nameRev;
				case SortBy.nameRev:
					return SortBy.noSort;
				case SortBy.noSort:
					return SortBy.name;
				default:
					return SortBy.name;
			}
		});
	}

	function onSortByPlayers()
	{
		setSortBy(prev =>
		{
			switch (prev)
			{
				case SortBy.players:
					return SortBy.playersRev;
				case SortBy.playersRev:
					return SortBy.noSort;
				case SortBy.noSort:
					return SortBy.players;
				default:
					return SortBy.players;
			}
		});
	}

	function getNameSortBy()
	{
		if (sortBy === SortBy.name || sortBy === SortBy.nameRev)
			return sortBy;
		return SortBy.noSort;
	}

	function getPlayersSortBy()
	{
		if (sortBy === SortBy.players || sortBy === SortBy.playersRev)
			return sortBy;
		return SortBy.noSort;
	}

    return (
        <div className={styles.columnTitles}>
            <ColumnButton
                label="Name"
                onClick={onSortByName}
                sortBy={getNameSortBy()}
            />

            <ColumnButton
                label="Players"
                onClick={onSortByPlayers}
                sortBy={getPlayersSortBy()}
                extraStyling={styles.players}
            />

            <RefreshButton
                onClick={onRefresh}
            />
        </div>
    );
}


function Lobbies({ lobbiesArr }: ILobbies,)
{
	return (
		<div className={styles.lobbies}>
			{
				lobbiesArr.map(
					([lobbyID, lobby]) =>
						<div
							className={styles.lobby}
							key={lobbyID}
						>
							<div className={styles.lobbyDetails}>
								<div className={styles.lobbyName}>
									{lobby.name}
								</div>
								{lobby.members.filter(member => member.role === "host").map(host =>
									<Link
										key={host.user.id}
										to={`${RoutePath.profile}/${host.user.username}`}
										className={styles.hostName}
										title={`View ${host.user.username ?? host.user.display_name ?? "player"}'s profile`}
									>
										Host: {host.user.username ?? host.user.display_name ?? "Unknown"}
									</Link>
								)}
							</div>

							<div className={styles.players}>
								{
									lobby.members.length
								}/2
							</div>

							<JoinButton
								lobbyID={lobbyID}
							/>
						</div>
				)
			}
		</div>
	);
}

interface IBrowserWindow
{
    onRefresh: () => void;
}

function BrowserWindow({ onRefresh }: IBrowserWindow)
{
	const { lobbies } = useLobbies();
	const [sortBy, setSortBy] = useState<SortBy>(SortBy.noSort,);
	const lobbiesArr = useMemo(sortLobbies, [sortBy, lobbies],);

	function sortByLobbyName([, lobbyA]: Lobby, [, lobbyB]: Lobby,)
	{
		return lobbyA.name.localeCompare(lobbyB.name,);
	}

	function sortByLobbyNameRev([, lobbyA]: Lobby, [, lobbyB]: Lobby,)
	{
		return lobbyB.name.localeCompare(lobbyA.name,);
	}

	function sortByPlayers([, lobbyA]: Lobby, [, lobbyB]: Lobby,)
	{
		return (lobbyA.members.length - lobbyB.members.length);
	}

	function sortByPlayersRev([, lobbyA]: Lobby, [, lobbyB]: Lobby,)
	{
		return (lobbyB.members.length - lobbyA.members.length);
	}

	function sortLobbies(): Lobby[]
	{
		const entries = Object.entries(lobbies);

		switch (sortBy)
		{
			case SortBy.name:
				return entries.sort(sortByLobbyName,);
			case SortBy.nameRev:
				return entries.sort(sortByLobbyNameRev,);
			case SortBy.players:
				return entries.sort(sortByPlayers,);
			case SortBy.playersRev:
				return entries.sort(sortByPlayersRev,);
			default:
				return entries;
		}
	}

    return (
        <div className={styles.browserWindow}>
            <ColumnTitles
                sortBy={sortBy}
                setSortBy={setSortBy}
                onRefresh={onRefresh}
            />

            <Lobbies lobbiesArr={lobbiesArr}/>
        </div>
    );
}

function Buttons()
{
	return (
		<BottomButtons>
			<BackButton fallback={RoutePath.multiplayer} />
		</BottomButtons>
	);
}

export default function LobbiesBrowser()
{
    const { error, setError } = useError();
    const { refreshLobbies } = useLobbies();

    const handleRefresh = React.useCallback(async () =>
    {
        try
        {
            await refreshLobbies();
        }
        catch (error)
        {
            console.error("Failed to refresh lobbies:", error);
            setError(mapLobbyApiError(error));
        }
    }, [refreshLobbies, setError]);

    useEffect(() =>
    {
        void handleRefresh();
    }, [handleRefresh]);

    return (
        <>
            <Background/>

            <Page>
                <MenuTitle title="Lobbies Browser" />

                <BrowserWindow onRefresh={() => void handleRefresh()} />

                <Buttons/>
                <SideBar/>

                {
                    error !== ErrorType.none &&
                    <Popup>
                        <ErrorPopup/>
                    </Popup>
                }
            </Page>
        </>
    );
}
