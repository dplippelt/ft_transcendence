import { createContext } from "react";

// A live check, rather than a second copy of the Phaser instance state.
export const ActiveGameContext = createContext<() => boolean>(() => false);
