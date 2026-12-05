import { useEffect, useState } from "react";

// Browsers can't detect a keyboard directly, so a fine, hover-capable pointer
// (mouse/trackpad) is used as a proxy for "has a keyboard".
const QUERY = "(any-pointer: fine) and (any-hover: hover)";

export default function useHasKeyboard() : boolean
{
	const [hasKeyboard, setHasKeyboard] = useState<boolean>(window.matchMedia(QUERY).matches);

	useEffect(() =>
	{
		const mediaQuery = window.matchMedia(QUERY);
		const eventHandler = (e: MediaQueryListEvent) => setHasKeyboard(e.matches);
		mediaQuery.addEventListener("change", eventHandler);
		return () => mediaQuery.removeEventListener("change", eventHandler);
	}, []);

	return hasKeyboard;
}
