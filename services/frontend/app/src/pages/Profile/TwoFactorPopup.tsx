import { useState } from "react";
import { twoFactorCodeError } from "../../utils/inputValidation";
import QRCode from "react-qr-code";
import type React from "react";
import styles from "./TwoFactorPopup.module.scss";

import { PasswordInput, TextInput } from "../../components/TextInput";
import { MossButton, TextButton, } from "../../components/Buttons";
import { PopupButtons } from "../../components/ButtonContainers";
import ErrorText from "../../components/ErrorText";
import GoogleRedirectButton from "../../components/GoogleRedirectButton";

import {
    useAuth,
    useCurrentUser,
} from "../../contexts/AuthContext";

import type {
    TwoFactorSetupRequest,
} from "../../api/authApi";

import {
    ErrorType,
    mapAuthApiError,
} from "../../utils/errors";

import { PopupType } from "../../utils/utils";

interface TwoFactorPopupProps
{
    setPopupType: React.Dispatch<React.SetStateAction<PopupType>>;
    initialProvisioningUri?: string;
}

type SetupStep =
    | "reauthenticate"
    | "confirm"
    | "recovery";

export default function TwoFactorPopup({ setPopupType, initialProvisioningUri = "" }: TwoFactorPopupProps)
{
    const user = useCurrentUser();
    const {
        setupTwoFactor,
        confirmTwoFactor,
        disableTwoFactor,
        regenerateTwoFactorRecoveryCodes,
    } = useAuth();
    const [step, setStep]  = useState<SetupStep>(initialProvisioningUri ? "confirm" : "reauthenticate");
    const [currentPassword, setCurrentPassword] = useState<string>("");
    const [verificationCode, setVerificationCode] = useState<string>("");
    const [provisioningUri, setProvisioningUri] = useState<string>(initialProvisioningUri);
    const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
    const [error, setError] = useState<ErrorType>(ErrorType.none);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [googleBusy, setGoogleBusy] = useState(false);
    const [showManualKey, setShowManualKey] = useState<boolean>(false);
    const [secretCopied, setSecretCopied] = useState<boolean>(false);
    const [recoveryCodesRegenerated, setRecoveryCodesRegenerated] = useState<boolean>(false);
    const hasPassword = user.linked_providers.includes("password");
    const hasGoogle = user.linked_providers.includes("google");
    const [copied, setCopied] = useState<boolean>(false);
    const [recoveryCodesSaved, setRecoveryCodesSaved] = useState<boolean>(false);

    async function copyRecoveryCodes()
    {
        try
        {
            await navigator.clipboard.writeText(recoveryCodes.join("\n"),);
            setCopied(true);
            setRecoveryCodesSaved(true);
        }
        catch
        {
            setCopied(false);
            setError(ErrorType.clipboardCopyFailed);
        }
    }

    async function copySetupKey(secret: string)
    {
        try
        {
            await navigator.clipboard.writeText(secret);
            setSecretCopied(true);
        }
        catch
        {
            setSecretCopied(false);
            setError(ErrorType.clipboardCopyFailed);
        }
    }

    async function beginSetup(data: TwoFactorSetupRequest,)
    {
        if (isSubmitting || googleBusy)
            return;

        setError(ErrorType.none);
        setIsSubmitting(true);

        try
        {
            const response = await setupTwoFactor(data);

            setProvisioningUri(response.provisioning_uri,);

            setStep("confirm");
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

    async function handlePasswordSetup()
    {
        if (!currentPassword)
        {
            setError(ErrorType.currentPasswordRequired);
            return;
        }

        await beginSetup({ current_password: currentPassword, });
    }

    async function handleConfirm()
    {
        if (isSubmitting)
            return;

        const code = verificationCode.trim();

        setError(ErrorType.none);

        const validation = twoFactorCodeError(code);
        if (validation !== ErrorType.none)
        {
            setError(validation);
            return;
        }

        setIsSubmitting(true);

        try
        {
            const codes = await confirmTwoFactor(code);

            setRecoveryCodes(codes);
            setCopied(false);
            setRecoveryCodesSaved(false);
            setRecoveryCodesRegenerated(false);
            setStep("recovery");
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

    async function handleDisable()
    {
        if (isSubmitting)
            return;
        const code = verificationCode.trim();

        setError(ErrorType.none);
        
        const validation = twoFactorCodeError(code);
        if (validation !== ErrorType.none)
        {
            setError(validation);
            return;
        }

        setIsSubmitting(true);

        try
        {
            await disableTwoFactor(code);
            setPopupType(PopupType.none);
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

    async function handleRegenerateRecoveryCodes()
    {
        if (isSubmitting)
            return;

        const code = verificationCode.trim();

        setError(ErrorType.none);

        const validation = twoFactorCodeError(code);
        if (validation !== ErrorType.none)
        {
            setError(validation);
            return;
        }
        
        setIsSubmitting(true);

        try
        {
            const codes = await regenerateTwoFactorRecoveryCodes(code);
            setRecoveryCodes(codes);
            setCopied(false);
            setRecoveryCodesSaved(false);
            setRecoveryCodesRegenerated(true);
            setStep("recovery");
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

    function getSecret(): string
    {
        if (!provisioningUri)
            return "";

        try
        {
            return (
                new URL(provisioningUri)
                    .searchParams
                    .get("secret")
                ?? ""
            );
        }
        catch
        {
            return "";
        }
    }

    if (step === "recovery")
    {
        return (
            <>
                {error !== ErrorType.none && <ErrorText error={error}/>}

                <p>
                    {recoveryCodesRegenerated
                        ? "New recovery codes generated."
                        : "Two-factor authentication is now enabled."
                    }
                </p>
    
                <p>
                    {recoveryCodesRegenerated
                        ?
                        (
                            "Your previous recovery codes are now invalid. " +
                            "Save these new codes somewhere safe."
                        )
                        :
                        (
                            "Save these recovery codes somewhere safe. " +
                            "Each code can only be used once."
                        )
                    }
                </p>
    
                <div>
                    {recoveryCodes.map(code =>
                        <div key={code}>
                            <code>{code}</code>
                        </div>
                    )}
                </div>
    
                <label>
                    <input
                        type="checkbox"
                        checked={recoveryCodesSaved}
                        onChange={event =>
                            setRecoveryCodesSaved(event.target.checked)
                        }
                    />
                    I have saved these recovery codes.
                </label>

                <PopupButtons>
                    <MossButton
                        label={copied ? "Copied!" : "Copy all"}
                        onClick={() => void copyRecoveryCodes()}
                    />
    
                    <MossButton
                        label="Done"
                        onClick={() => setPopupType(PopupType.none)}
                        disabled={!recoveryCodesSaved}
                    />
                </PopupButtons>
            </>
        );
    }

    if (user.two_factor_enabled)
    {
        return (
            <>
                {error !== ErrorType.none && <ErrorText error={error}/>}
    
                <p>
                    Two-factor authentication is enabled.
                </p>
    
                <p>
                    Enter your current authenticator code
                    to manage two-factor authentication.
                </p>
    
                <form
                    onSubmit={event =>
                    {
                        event.preventDefault();
                        void handleRegenerateRecoveryCodes();
                    }}
                >
                    <TextInput
                        label="Authentication code:"
                        placeholder="Enter authentication code"
                        setter={setVerificationCode}
                        id="twoFactorManageCode"
                        autoComplete="one-time-code"
                        maxLength={6}
                    />
    
                    <PopupButtons>
                        <MossButton
                            label={
                                isSubmitting
                                    ? "Processing..."
                                    : "Regenerate recovery codes"
                            }
                            type="submit"
                            disabled={isSubmitting}
                        />
    
                        <MossButton
                            label="Disable 2FA"
                            type="button"
                            onClick={() =>
                                void handleDisable()
                            }
                            disabled={isSubmitting}
                        />
    
                        <MossButton
                            label="Back"
                            type="button"
                            onClick={() =>
                                setPopupType(PopupType.none)
                            }
                            disabled={isSubmitting}
                        />
                    </PopupButtons>
                </form>
            </>
        );
    }

    if (step === "reauthenticate")
    {
        return (
            <form
                noValidate
                onSubmit={event =>
                {
                    event.preventDefault();
                    if (hasPassword)
                        void handlePasswordSetup();
                }}
            >
                {hasPassword &&
                    <input
                        type="text"
                        name="username"
                        autoComplete="username"
                        value={user.username ?? ""}
                        readOnly
                        hidden
                    />
                }
                {error !== ErrorType.none && <ErrorText error={error}/>}
    
                <p>
                    Confirm your identity before enabling
                    two-factor authentication.
                </p>
    
                {hasPassword &&
                    <PasswordInput
                        label="Current password:"
                        placeholder="Enter current password"
                        isNewPassword={false}
                        setter={setCurrentPassword}
                        id="twoFactorCurrentPassword"
                    />
                }
    
                {hasPassword && hasGoogle &&
                    <p>Or continue with Google:</p>
                }
    
                {hasGoogle &&
                    <GoogleRedirectButton
                        purpose="setup"
                        onError={setError}
                        disabled={isSubmitting}
                        onBusyChange={setGoogleBusy}
                    />
                }
    
                <PopupButtons>
                    {hasPassword &&
                        <MossButton
                            label={
                                isSubmitting
                                    ? "Checking..."
                                    : "Continue"
                            }
                            type="submit"
                            disabled={isSubmitting || googleBusy}
                        />
                    }
    
                    <MossButton
                        label="Back"
                        onClick={() => setPopupType(PopupType.none)}
                        disabled={isSubmitting || googleBusy}
                    />
                </PopupButtons>
            </form>
        );
    }

    if (step === "confirm")
    {
        const secret = getSecret();

        return (
            <form
                onSubmit={event =>
                {
                    event.preventDefault();
                    void handleConfirm();
                }}
            >
                {error !== ErrorType.none && <ErrorText error={error}/>}

                <div className={styles.twoFactorSetup}>
                <p className={styles.twoFactorInstruction}>
                    Scan this QR code with your
                    authenticator app.
                </p>

                <div className={styles.qrCode}>
                    <QRCode
                        value={provisioningUri}
                        size={180}
                    />
                </div>

                <TextButton
                    label={
                        showManualKey
                            ? "Hide setup key"
                            : "Can't scan? Show setup key"
                    }
                    onClick={() =>
                        setShowManualKey(current => !current)
                    }
                />

                {showManualKey &&
                    <div className={styles.manualSetup}>
                        <p>
                            Manual setup key:
                        </p>

                        <code className={styles.setupKey}>
                            {secret}
                        </code>

                        <TextButton
                            label={
                                secretCopied
                                    ? "Copied!"
                                    : "Copy setup key"
                            }
                            onClick={() =>
                                void copySetupKey(secret)
                            }
                        />
                    </div>
                }

                <TextInput
                    label="Authentication code:"
                    placeholder="Enter 6-digit code"
                    setter={setVerificationCode}
                    id="twoFactorSetupCode"
                    autoComplete="one-time-code"
                    maxLength={6}
                />
            </div>

            <PopupButtons>
                <MossButton
                    label={
                        isSubmitting
                            ? "Verifying..."
                            : "Enable 2FA"
                    }
                    type="submit"
                    disabled={isSubmitting}
                />

                <MossButton
                    label="Cancel"
                    type="button"
                    onClick={() =>
                        setPopupType(PopupType.none)
                    }
                    disabled={isSubmitting}
                />
            </PopupButtons>
        </form>
    );
    }

    return null;
}
