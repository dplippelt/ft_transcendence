import { useState } from "react";
import type React from "react";
import { useNavigate } from "react-router-dom";

import { PopupType, RoutePath } from "../../utils/utils";
import { ErrorType, mapAuthApiError } from "../../utils/errors";
import { PopupButtons } from "../../components/ButtonContainers";
import ErrorText from "../../components/ErrorText";
import { MossButton } from "../../components/Buttons";
import { useAuth } from "../../contexts/AuthContext";
import useSessionCleanup from "../../hooks/useSessionCleanup";
import styles from "./DeleteAccountPopup.module.scss";

interface IDeleteAccountPopup
{
    setPopupType: React.Dispatch< React.SetStateAction<PopupType>>;
}

export default function DeleteAccountPopup({ setPopupType }: IDeleteAccountPopup)
{
    const [error, setError] = useState<ErrorType>(ErrorType.none);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const { deleteAccount } = useAuth();
    const sessionCleanup = useSessionCleanup();
    const navigate = useNavigate();

    async function handleDelete()
    {
        if (isSubmitting)
            return;

        setError(ErrorType.none);
        setIsSubmitting(true);

        try
        {
            await deleteAccount();
            sessionCleanup();
            navigate(RoutePath.landingPage);
        }
        catch (error)
        {
            setError(mapAuthApiError(error));
            setIsSubmitting(false);
        }
    }

    return (
        <>
            <div className={styles.title}>Delete account?</div>

            <div className={styles.warning}>
                This cannot be undone. Your account, profile, friends and messages will be permanently deleted,
                and you will be logged out.
            </div>

            { error !== ErrorType.none && <ErrorText error={error}/> }

            <PopupButtons>
                <MossButton
                    label="Delete account"
                    onClick={() => void handleDelete()}
                    disabled={isSubmitting}
                />

                <MossButton
                    label="Back"
                    onClick={() => setPopupType(PopupType.none)}
                    disabled={isSubmitting}
                />
            </PopupButtons>
        </>
    );
}
