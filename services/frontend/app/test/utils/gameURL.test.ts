import { describe, expect, it } from "vitest";
import {
    DEFAULT_OPS_MASK,
    GameType,
    getPathFromGameURL,
    getPathToGame,
    getPathToOnlineGame,
    parseGameURL,
    RouteParamKey,
} from "../../src/utils/utils";

function params(path: string)
{
    return new URLSearchParams(path.split("?")[1]);
}

describe("game URLs", () => {
    it("leaves the operators out of online game URLs", () => {
        const query = params(getPathToOnlineGame("123"));
        expect(query.has(RouteParamKey.ops)).toBe(false);
        expect(query.get(RouteParamKey.type)).toBe(GameType.OnlineCoop);
        expect(query.get(RouteParamKey.session)).toBe("123");
    });

    it("keeps the operators in offline game URLs", () => {
        const query = params(getPathToGame(parseInt("00111", 2), GameType.LocalCoop));
        expect(query.get(RouteParamKey.ops)).toBe("00111");
        expect(query.get(RouteParamKey.type)).toBe(GameType.LocalCoop);
        expect(query.has(RouteParamKey.session)).toBe(false);
    });

    it("parses online games without operators and ignores any in the URL", () => {
        expect(parseGameURL(null, GameType.OnlineCoop, "123"))
            .toEqual({ opsMask: null, gameType: GameType.OnlineCoop, sessionId: "123" });
        expect(parseGameURL("11111", GameType.OnlineCoop, "123")?.opsMask).toBeNull();
        expect(parseGameURL(null, GameType.OnlineCoop, null)).toBeNull();
    });

    it("still requires valid operators for offline games", () => {
        expect(parseGameURL(null, GameType.SinglePlayer, null)).toBeNull();
        expect(parseGameURL("00000", GameType.SinglePlayer, null)).toBeNull();
        expect(parseGameURL(DEFAULT_OPS_MASK, GameType.SinglePlayer, "123"))
            .toEqual({ opsMask: DEFAULT_OPS_MASK, gameType: GameType.SinglePlayer, sessionId: null });
    });

    it("rebuilds the path a parsed URL came from", () => {
        const online = getPathToOnlineGame("123");
        const offline = getPathToGame(parseInt(DEFAULT_OPS_MASK, 2), GameType.SinglePlayer);
        expect(getPathFromGameURL(parseGameURL(null, GameType.OnlineCoop, "123")!)).toBe(online);
        expect(getPathFromGameURL(parseGameURL(DEFAULT_OPS_MASK, GameType.SinglePlayer, null)!)).toBe(offline);
    });
});
