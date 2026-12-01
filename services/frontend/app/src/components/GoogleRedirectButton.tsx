import { useRef, useState } from "react";
import { useAuth } from "../contexts/AuthContext";
import type { GoogleRedirectPurpose } from "../api/authApi";
import { ErrorType, mapAuthApiError } from "../utils/errors";
import { MossButton } from "./Buttons";

interface Props
{
    purpose: GoogleRedirectPurpose;
    onError: (error: ErrorType) => void;
    disabled?: boolean;
}

export default function GoogleRedirectButton({ purpose, onError, disabled }: Props)
{
    const { startGoogleRedirect } = useAuth();
    const [busy, setBusy] = useState(false);
    const pending = useRef(false);

    async function start()
    {
        if (pending.current || disabled)
            return;

        pending.current = true;
        setBusy(true);
        onError(ErrorType.none);
        try
        {
            await startGoogleRedirect(purpose);
        }
        catch (error)
        {
            pending.current = false;
            setBusy(false);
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
