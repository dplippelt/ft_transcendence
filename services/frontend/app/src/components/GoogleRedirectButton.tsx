import { useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import { ActiveGameContext } from "../contexts/ActiveGameContext";
import type { GoogleRedirectPurpose } from "../api/authApi";
import { ErrorType, mapAuthApiError } from "../utils/errors";
import { MossButton } from "./Buttons";

interface Props
{
    purpose: GoogleRedirectPurpose;
    onError: (error: ErrorType) => void;
    disabled?: boolean;
    onBusyChange?: (busy: boolean) => void;
}

export default function GoogleRedirectButton({ purpose, onError, disabled, onBusyChange }: Props)
{
    const { startGoogleRedirect } = useAuth();
    const hasActiveGame = useContext(ActiveGameContext);
    const [busy, setBusy] = useState(false);
    const pending = useRef<AbortController | null>(null);

    useEffect(() =>
    {
        function reset(event: PageTransitionEvent)
        {
            if (!event.persisted)
                return;

            pending.current?.abort();
            pending.current = null;
            setBusy(false);
            onBusyChange?.(false);
        }

        window.addEventListener("pageshow", reset);
        return () =>
        {
            window.removeEventListener("pageshow", reset);
            if (pending.current)
            {
                pending.current.abort();
                pending.current = null;
                onBusyChange?.(false);
            }
        };
    }, [onBusyChange]);

    async function start()
    {
        if (pending.current || disabled)
            return;

        if (hasActiveGame() && !window.confirm(
            "Continuing with Google leaves the application and may lose your current game progress. Continue?",
        ))
            return;

        const controller = new AbortController();
        pending.current = controller;
        setBusy(true);
        onBusyChange?.(true);
        onError(ErrorType.none);
        try
        {
            await startGoogleRedirect(purpose, controller.signal);
            // Keep the button busy until navigation (or a bfcache restoration).
        }
        catch (error)
        {
            if (controller.signal.aborted)
                return;

            pending.current = null;
            setBusy(false);
            onBusyChange?.(false);
            onError(mapAuthApiError(error));
        }
    }

    return (
        <MossButton
            label={busy ? "Redirecting..." : "Continue with Google"}
            onClick={() => void start()}
            disabled={busy || disabled}
            type="button"
        />
    );
}
