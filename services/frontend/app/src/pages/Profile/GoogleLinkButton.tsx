import { useState } from "react";
import GoogleRedirectButton from "../../components/GoogleRedirectButton";

import ErrorText from "../../components/ErrorText";
import Popup from "../../components/Popup";
import { PopupButtons } from "../../components/ButtonContainers";
import { MossButton } from "../../components/Buttons";

import { useAuth, useCurrentUser } from "../../contexts/AuthContext";
import { ErrorType, mapAuthApiError } from "../../utils/errors";


export default function GoogleLinkButton()
{
    const user = useCurrentUser();
    const { unlinkGoogle } = useAuth();

    const [error, setError] = useState<ErrorType>(ErrorType.none);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [showUnlinkConfirmation, setShowUnlinkConfirmation]
        = useState<boolean>(false);

    const isGoogleLinked = user.linked_providers.includes("google");
    const hasPassword = user.linked_providers.includes("password");

    function handleCancelUnlink()
    {
        setError(ErrorType.none);
        setShowUnlinkConfirmation(false);
    }

    async function handleUnlink()
    {
        if (isSubmitting || !hasPassword)
            return;

        setError(ErrorType.none);
        setIsSubmitting(true);

        try
        {
            await unlinkGoogle();
            setShowUnlinkConfirmation(false);
        }
        catch (error)
        {
            setError(mapAuthApiError(error));
        }
        finally
        {
            setIsSubmitting(false);
        }
    }

    if (isGoogleLinked)
    {
        return (
            <div>
                {error !== ErrorType.none && !showUnlinkConfirmation &&
                    <ErrorText error={error}/>
                }

                <MossButton
                    label="Unlink Google"
                    onClick={() =>
                    {
                        setError(ErrorType.none);
                        setShowUnlinkConfirmation(true);
                    }}
                    disabled={!hasPassword || isSubmitting}
                    />

                {!hasPassword &&
                    <div>
                        Set a password before unlinking Google.
                    </div>
                }

                {showUnlinkConfirmation &&
                    <Popup>
                        <>
                            {error !== ErrorType.none &&
                                <ErrorText error={error}/>
                            }

                            <p>
                                Unlink Google?
                            </p>

                            <p>
                                You will no longer be able to sign in with Google.
                                You can continue signing in with your password.
                            </p>

                            <PopupButtons>
                                <MossButton
                                    label="Cancel"
                                    onClick={handleCancelUnlink}
                                    disabled={isSubmitting}
                                />

                                <MossButton
                                    label={
                                        isSubmitting
                                            ? "Unlinking..."
                                            : "Unlink"
                                    }
                                    onClick={() => void handleUnlink()}
                                    disabled={isSubmitting}
                                />
                            </PopupButtons>
                        </>
                    </Popup>
                }
            </div>
        );
    }

    if (isSubmitting)
    {
        return (
            <div> Submitting... </div>
        );
    }

    return (
        <div>
            { error !== ErrorType.none && <ErrorText error={error}/> }
            <GoogleRedirectButton
                purpose="link"
                onError={setError}
                disabled={isSubmitting}
            />
        </div>
    );
}
