import { BrowserRouter, Routes, Route } from "react-router-dom"
import { useCallback, useRef } from "react";
import { HistoryTraversalProvider } from "./contexts/HistoryTraversalContext";
import { ActiveGameContext } from "./contexts/ActiveGameContext";
import LandingPage from "./pages/LandingPage/LandingPage"
import MainMenu from "./pages/MainMenu/MainMenu"
import Settings from "./pages/Settings/Settings"
import PhaserGame from "./pages/PhaserGame/PhaserGame"
import ProfilePage from "./pages/Profile/ProfilePage"
import PublicProfile from "./pages/Profile/PublicProfile"
import Auth from "./pages/Auth/Auth"
import GoogleRedirectCallback from "./pages/Auth/GoogleRedirectCallback";
import Friends from "./pages/Friends/Friends"
import { RegistryKey, RouteParam, RoutePath, type GameType } from "./utils/utils"
import Multiplayer from "./pages/Multiplayer/Multiplayer"
import Lobby from "./pages/Multiplayer/Lobby"
import LobbiesBrowser from "./pages/Multiplayer/LobbiesBrowser"
import PageNotFound from "./pages/PageNotFound/PageNotFound"
import ProtectedRoute from "./components/ProtectedRoute";
import LobbyInviteNotifications from "./components/LobbyInviteNotifications";
import RequireUsernameRoute from "./components/RequireUsernameRoute";
import CompleteProfile from "./pages/Profile/CompleteProfile";
import MultiGameLauncher from "./components/MultiGameLauncher"
import HowToPlay from "./pages/HowToPlay/HowToPlay"
import PrivacyPolicy from "./pages/Legal/PrivacyPolicy";
import TermsOfService from "./pages/Legal/TermsOfService";
import KeyboardWarning from "./components/KeyboardWarning";
import SessionExpirationHandler from "./components/SessionExpirationHandler";

export default function App()
{
  const gameRef = useRef<Phaser.Game | null>(null);
  const hasActiveGame = useCallback((gameType?: GameType) =>
  {
    const game = gameRef.current;
    return game !== null && (gameType === undefined || game.registry.get(RegistryKey.gameURL)?.gameType === gameType);
  }, []);

  // Event emitted from the PhaserGame component
  const currentScene = (scene: Phaser.Scene) => {
    console.log(`current loaded scene: ${scene.scene.key}`);
  }

  return (
    <ActiveGameContext.Provider value={hasActiveGame}>
    <BrowserRouter>
      <HistoryTraversalProvider>
      <PhaserGame currentActiveScene={currentScene} gameRef={gameRef} />
      <Routes>
        <Route path={RoutePath.landingPage} element={ <LandingPage/> } />
        <Route path={RoutePath.auth} element={<Auth />} />
        <Route path={RoutePath.googleCallback} element={<GoogleRedirectCallback />} />
        <Route path={RoutePath.game} element={null} />
        <Route path={RoutePath.howToPlay} element={ <HowToPlay/> } />
        <Route path={RoutePath.howToPlay + RouteParam.howToPlaySection} element={ <HowToPlay/> } />
        <Route path={RoutePath.privacy} element={<PrivacyPolicy />} />
        <Route path={RoutePath.terms} element={<TermsOfService />} />
        <Route element={<ProtectedRoute />}>
            <Route path={RoutePath.completeProfile} element={<CompleteProfile />} />
            <Route element={<RequireUsernameRoute />}>
                <Route path={RoutePath.mainMenu} element={ <MainMenu/> } />
                <Route path={RoutePath.multiplayer} element={ <Multiplayer/> } />
                <Route path={RoutePath.mpLobby + RouteParam.lobbyID} element={ <Lobby/> } />
                <Route path={RoutePath.mpBrowser} element={ <LobbiesBrowser/> } />
                <Route path={RoutePath.friends} element={ <Friends/> } />
                <Route path={RoutePath.profile} element={ <ProfilePage/> } />
                <Route path={RoutePath.playerProfile} element={ <PublicProfile/> } />
                <Route path={RoutePath.settings} element={ <Settings/> } />
            </Route>
        </Route>
        <Route path="*" element={ <PageNotFound /> } />
      </Routes>
      <LobbyInviteNotifications />
      <MultiGameLauncher />
      <KeyboardWarning />
      <SessionExpirationHandler />
      </HistoryTraversalProvider>
    </BrowserRouter>
    </ActiveGameContext.Provider>
  )
}
