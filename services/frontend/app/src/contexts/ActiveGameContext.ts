import { createContext } from "react";
import type { GameType } from "../utils/utils";

// Without a type, callers (e.g. Google redirect) still check for any game.
export const ActiveGameContext = createContext<(gameType?: GameType) => boolean>(() => false);
