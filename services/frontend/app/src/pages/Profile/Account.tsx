import { useState } from "react";
import type React from "react";

import styles from "./Account.module.scss";
import sharedStyles from "./Profile.module.scss";

import Popup from "../../components/Popup";
import EditPopup from "./EditPopup";
import GoogleLinkButton from "./GoogleLinkButton";

import { EditButton, MossButton } from "../../components/Buttons";
import { PopupType, AvatarSize, } from "../../utils/utils";

import AvatarImg from "../../components/Avatar";
import { useCurrentUser } from "../../contexts/AuthContext";
import noAvatar from "../../assets/no_avatar.png";
import TwoFactorPopup from "./TwoFactorPopup";
import DeleteAccountPopup from "./DeleteAccountPopup";

interface IAccountInfo
{
    setPopupType: React.Dispatch< React.SetStateAction<PopupType>>;
}

interface IAccountPopup
{
    popupType: PopupType;
    setPopupType: React.Dispatch< React.SetStateAction<PopupType>>;
}


function Avatar({ setPopupType }: IAccountInfo)
{
    const user = useCurrentUser();

    return (
        <>
            <div className={sharedStyles.profileLabel}>
                Avatar:
            </div>

            <AvatarImg
                src={user.avatar_url ?? noAvatar}
                fallbackSrc={noAvatar}
                alt="User avatar"
                size={AvatarSize.medium}
            />

            <EditButton
                popupType={PopupType.editAvatar}
                setPopupType={setPopupType}
            />
        </>
    );
}


function Username({ setPopupType }: IAccountInfo)
{
    const user = useCurrentUser();

    return (
        <>
            <div className={sharedStyles.profileLabel}> Username:</div>
            <div className={sharedStyles.textInfo}> {user.username ?? "Not set"} </div>
            <EditButton
                popupType={PopupType.editUsername}
                setPopupType={setPopupType}
            />
        </>
    );
}


function DisplayName({ setPopupType }: IAccountInfo)
{
    const user = useCurrentUser();

    return (
        <>
            <div className={sharedStyles.profileLabel}>
                Display name:
            </div>

            <div className={sharedStyles.textInfo}>
                {user.display_name ?? "Not set"}
            </div>

            <EditButton
                popupType={PopupType.editDisplayName}
                setPopupType={setPopupType}
            />
        </>
    );
}


function Password({ setPopupType }: IAccountInfo)
{
    const user = useCurrentUser();
    const hasPassword = user.linked_providers.includes("password");

    return (
        <>
            <div className={sharedStyles.profileLabel}>
                Password:
            </div>

            <div className={sharedStyles.textInfo}>
                {hasPassword ? "••••••••" : "Not set"}
            </div>

            <EditButton
                popupType={PopupType.editPassword}
                setPopupType={setPopupType}
            />
        </>
    );
}


function GoogleAccount()
{
    const user = useCurrentUser();
    const isGoogleLinked = user.linked_providers.includes("google");

    return (
        <>
            <div className={sharedStyles.profileLabel}>
                Google account:
            </div>

            <div className={sharedStyles.textInfo}>
                {isGoogleLinked ? "Linked" : "Not linked"}
            </div>

            <GoogleLinkButton />
        </>
    );
}

function TwoFactorAuthentication({ setPopupType }: IAccountInfo)
{
    const user = useCurrentUser();

    return (
        <>
            <div className={sharedStyles.profileLabel}>
                Two-factor authentication:
            </div>
            <div className={sharedStyles.textInfo}>
                {user.two_factor_enabled ? "Enabled" : "Disabled"}
            </div>
            <EditButton
                popupType={PopupType.twoFactor}
                setPopupType={setPopupType}
            />
        </>
    );
}

function DeleteAccount({ setPopupType }: IAccountInfo)
{
    return (
        <>
            <div className={sharedStyles.profileLabel}>
                Delete account:
            </div>
            <MossButton label="Delete" onClick={() => setPopupType(PopupType.deleteAccount)} />
        </>
    );
}

function AccountPopup({ popupType, setPopupType }: IAccountPopup)
{
    if ( popupType === PopupType.none )
        return null;

    switch ( popupType )
    {
        case PopupType.twoFactor:
            return <Popup><TwoFactorPopup setPopupType={setPopupType} /></Popup>;
        case PopupType.deleteAccount:
            return <Popup><DeleteAccountPopup setPopupType={setPopupType} /></Popup>;
        case PopupType.editAvatar:
        case PopupType.editUsername:
        case PopupType.editDisplayName:
        case PopupType.editPassword:
            return <Popup><EditPopup popupType={popupType} setPopupType={setPopupType} /></Popup>;
        default:
            return null
    }
}

export default function Account()
{
    const [popupType, setPopupType] = useState<PopupType>(PopupType.none);

    return (
        <div className={styles.accountInfo}>
            <Avatar setPopupType={setPopupType} />
            <Username setPopupType={setPopupType} />
            <DisplayName setPopupType={setPopupType} />
            <Password setPopupType={setPopupType} />
            <TwoFactorAuthentication setPopupType={setPopupType} />
            <GoogleAccount />
            <DeleteAccount setPopupType={setPopupType} />
            <AccountPopup popupType={popupType} setPopupType={setPopupType} />
        </div>
    );
}
