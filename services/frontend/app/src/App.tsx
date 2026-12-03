import { BrowserRouter, Routes, Route } from "react-router-dom"
import { useCallback, useRef } from "react";
import { ActiveGameContext } from "./contexts/ActiveGameContext";
import LandingPage from "./pages/LandingPage/LandingPage"
import MainMenu from "./pages/MainMenu/MainMenu"
import Settings from "./pages/Settings/Settings"
import PhaserGame from "./pages/PhaserGame/PhaserGame"
import Profile from "./pages/Profile/Profile"
import PublicProfile from "./pages/Profile/PublicProfile"
import Auth from "./pages/Auth/Auth"
import GoogleRedirectCallback from "./pages/Auth/GoogleRedirectCallback";
import Friends from "./pages/Friends/Friends"
import { RouteParam, RoutePath } from "./utils/utils"
import Multiplayer from "./pages/Multiplayer/Multiplayer"
import Lobby from "./pages/Multiplayer/Lobby"
import LobbiesBrowser from "./pages/Multiplayer/LobbiesBrowser"
import PageNotFound from "./pages/PageNotFound/PageNotFound"
import ProtectedRoute from "./components/ProtectedRoute";
import LobbyInviteNotifications from "./components/LobbyInviteNotifications";
import RequireUsernameRoute from "./components/RequireUsernameRoute";
import CompleteProfile from "./pages/Profile/CompleteProfile";
import MultiGameLauncher from "./components/MultiGameLauncher"
import KeyboardWarning from "./components/KeyboardWarning";

export default function App()
{
  const gameRef = useRef<Phaser.Game | null>(null);
  const hasActiveGame = useCallback(() => gameRef.current !== null, []);

  // Event emitted from the PhaserGame component
  const currentScene = (scene: Phaser.Scene) => {
    console.log(`current loaded scene: ${scene.scene.key}`);
  }

  return (
    <ActiveGameContext.Provider value={hasActiveGame}>
    <BrowserRouter>
      <PhaserGame currentActiveScene={currentScene} gameRef={gameRef} />
      <Routes>
        <Route path={RoutePath.landingPage} element={ <LandingPage/> } />
        <Route path={RoutePath.auth} element={<Auth />} />
        <Route path="/auth/google/callback" element={<GoogleRedirectCallback />} />
        <Route path={RoutePath.game} element={null} />
        <Route element={<ProtectedRoute />}>
            <Route path={RoutePath.completeProfile} element={<CompleteProfile />} />
            <Route element={<RequireUsernameRoute />}>
                <Route path={RoutePath.mainMenu} element={ <MainMenu/> } />
                <Route path={RoutePath.multiplayer} element={ <Multiplayer/> } />
                <Route path={RoutePath.mpLobby + RouteParam.lobbyID} element={ <Lobby/> } />
                <Route path={RoutePath.mpBrowser} element={ <LobbiesBrowser/> } />
                <Route path={RoutePath.friends} element={ <Friends/> } />
                <Route path={RoutePath.profile} element={ <Profile/> } />
                <Route path={RoutePath.playerProfile} element={ <PublicProfile/> } />
                <Route path={RoutePath.settings} element={ <Settings/> } />
            </Route>
        </Route>
        <Route path="*" element={ <PageNotFound /> } />
      </Routes>
      <LobbyInviteNotifications />
      <MultiGameLauncher />
      <KeyboardWarning />
    </BrowserRouter>
    </ActiveGameContext.Provider>
  )
}
