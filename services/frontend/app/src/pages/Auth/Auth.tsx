import { Link, Navigate, useSearchParams, useNavigate, useLocation } from "react-router-dom";
import { useState } from "react";
import { MenuTitle } from "../../components/PageTitle";
import styles from "./Auth.module.scss";
import Background from "../../components/Background";
import Page from "../../components/Page";
import { useAuth } from "../../contexts/AuthContext";
import ErrorText from "../../components/ErrorText";
import { buildRoute, RouteParamKey, RouteParamValue, RoutePath } from "../../utils/utils";
import { ErrorType, mapAuthApiError } from "../../utils/errors";
import { MossButton, TextButton } from "../../components/Buttons";
import { PasswordInput, TextInput } from "../../components/TextInput";
import { emailError, usernameError, passwordError, twoFactorCodeError } from "../../utils/inputValidation";
import GoogleRedirectButton from "../../components/GoogleRedirectButton";

function LegalNotice({ prefix }: { prefix: string })
{
    return (
        <p className={styles.legalNotice}>
            {prefix} you agree to our <Link className={styles.legalLink} to={RoutePath.terms}>Terms of Service</Link> and
            acknowledge our <Link className={styles.legalLink} to={RoutePath.privacy}>Privacy Policy</Link>.
        </p>
    );
}

interface TwoFactorRequiredProps
{
    onTwoFactorRequired: (challengeToken: string) => void;
}

function LoginForm({ onTwoFactorRequired }: TwoFactorRequiredProps)
{
	const [email, setEmail] = useState<string>("");
	const [password, setPassword] = useState<string>("");
    const [error, setError] = useState<ErrorType>(ErrorType.none);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [googleBusy, setGoogleBusy] = useState(false);

    const navigate = useNavigate();
    const { login } = useAuth();

    async function checkLogin( event: React.FormEvent<HTMLFormElement> )
    {
        event.preventDefault();

        if (isSubmitting || googleBusy)
            return;

        setError(ErrorType.none);

        const trimmedEmail = email.trim();
        const emailValidation = emailError(trimmedEmail);

        if (emailValidation !== ErrorType.none)
            return setError(emailValidation);

        const passwordValidation = passwordError(password);
        if (passwordValidation !== ErrorType.none)
            return setError(passwordValidation);

        setIsSubmitting(true);

        try
        {
            const result =await login(
            {
                email: trimmedEmail,
                password,
                });

            if (result.requiresTwoFactor)
            {
                onTwoFactorRequired(result.challengeToken);
                return;
            }

            navigate(RoutePath.mainMenu);
        }
        catch (err)
        {
            setError(mapAuthApiError(err));
        }
        finally
        {
            setIsSubmitting(false);
        }
    }

    return (
        <form
            className={styles.window}
            onSubmit={checkLogin}
            noValidate
        >
            {error !== ErrorType.none &&
                <ErrorText error={error}/>
            }

            <TextInput
                type="email"
                label="Email:"
                placeholder="Enter email"
                setter={setEmail}
                id="email"
                autoComplete="username"
            />

            <PasswordInput
                label="Password:"
                placeholder="Enter password"
                isNewPassword={false}
                setter={setPassword}
                id="password"
            />

            <MossButton
                label="Login"
                type="submit"
                disabled={isSubmitting || googleBusy}
            />
            <GoogleRedirectButton purpose="login" onError={setError} disabled={isSubmitting} onBusyChange={setGoogleBusy}/>
            <LegalNotice prefix="Continuing with Google may create an account. By doing so,"/>

            <TextButton
                label="Don't have an account? Sign-up"
                disabled={isSubmitting || googleBusy}
                onClick={() =>
                    navigate(buildRoute(RoutePath.auth, { [RouteParamKey.mode]: RouteParamValue.signup }))
                }
            />
        </form>
    );
}

interface TwoFactorFormProps
{
    challengeToken: string;
    onBack: () => void;
    replaceOnSuccess?: boolean;
    beforeSession?: () => void;
}

export function TwoFactorForm({ challengeToken, onBack, replaceOnSuccess = false, beforeSession }: TwoFactorFormProps)
{
    const [verificationCode, setVerificationCode] = useState<string>("");
    const [useRecoveryCode, setUseRecoveryCode] = useState<boolean>(false);
    const [error, setError] = useState<ErrorType>(ErrorType.none);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

    const navigate = useNavigate();
    const { loginWithTwoFactor, loginWithRecoveryCode } = useAuth();

    async function handleSubmit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();

        if (isSubmitting)
            return;

        setError(ErrorType.none);

        const code = verificationCode.trim();
        const codeValidation = twoFactorCodeError(code, useRecoveryCode);
        if (codeValidation !== ErrorType.none)
        {
            setError(codeValidation);
            return;
        }

        setIsSubmitting(true);

        try
        {
            if (useRecoveryCode)
                await loginWithRecoveryCode(challengeToken, code, beforeSession);
            else
                await loginWithTwoFactor(challengeToken, code, beforeSession);

            navigate(RoutePath.mainMenu, { replace: replaceOnSuccess });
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

    function toggleRecoveryCode()
    {
        if (isSubmitting)
            return;

        setError(ErrorType.none);
        setVerificationCode("");
        setUseRecoveryCode(current => !current);
    }

    function handleBack()
    {
        if (isSubmitting)
            return;

        onBack();
    }

    return (
        <form
            className={styles.window}
            onSubmit={handleSubmit}
            noValidate
        >
            {error !== ErrorType.none && <ErrorText error={error} />}

            <p>
                {useRecoveryCode
                    ? "Enter your recovery code:"
                    : "Enter the verification code from your authenticator app:"}
            </p>

            <TextInput
                key={useRecoveryCode ? "recovery" : "totp"}
                label={useRecoveryCode ? "Recovery Code:" : "Authentication Code:"}
                placeholder={useRecoveryCode ? "Enter recovery code" : "Enter authentication code"}
                setter={setVerificationCode}
                id={useRecoveryCode ? "recoveryCode" : "twoFactorCode"}
                autoComplete={useRecoveryCode ? "off" : "one-time-code"}
                maxLength={useRecoveryCode ? 64 : 6}
            />

            <MossButton
                label={isSubmitting ? "Verifying..." : "Continue"}
                type="submit"
                disabled={isSubmitting}
            />

            <TextButton
                label={useRecoveryCode ? "Use authentication code" : "Use recovery code"}
                onClick={toggleRecoveryCode}
            />

            <TextButton
                label="Back"
                onClick={handleBack}
            />
        </form>
    );
}

function SignupForm({ onTwoFactorRequired }: TwoFactorRequiredProps)
{
    const [email, setEmail] = useState<string>("");
    const [username, setUsername] = useState<string>("");
    const [password, setPassword] = useState<string>("");
    const [confirmPassword, setConfirmPassword] = useState<string>("");
    const [error, setError] = useState<ErrorType>(ErrorType.none);
    const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
    const [googleBusy, setGoogleBusy] = useState(false);

    const navigate = useNavigate();
    const { register } = useAuth();

    async function signupCheck(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (isSubmitting || googleBusy)
            return;
        setError(ErrorType.none);

        const trimmedEmail = email.trim();
        const emailValidation = emailError(trimmedEmail);

        if (emailValidation !== ErrorType.none)
            return setError(emailValidation);

        const trimmedUsername = username.trim();
        const usernameValidation = usernameError(trimmedUsername);

        if (usernameValidation !== ErrorType.none)
            return setError(usernameValidation);

        const passwordValidation = passwordError(password, true);
        if (passwordValidation !== ErrorType.none)
            return setError(passwordValidation);

        if (password !== confirmPassword)
            return setError(ErrorType.passwordsDontMatch);

        setIsSubmitting(true);

        try
        {
            const result = await register(
            {
                email: trimmedEmail,
                username: trimmedUsername,
                password,
            });

            if (result.requiresTwoFactor)
            {
                onTwoFactorRequired(result.challengeToken);
                return;
            }

            navigate(RoutePath.mainMenu);
        }
        catch (err)
        {
            setError(mapAuthApiError(err));
        }
        finally
        {
            setIsSubmitting(false);
        }
	}

	return (
        <form
            className={styles.window}
            onSubmit={signupCheck}
            noValidate
        >
			{error !== ErrorType.none &&
				<ErrorText error={error}/>
			}

            <TextInput
                type="email"
				label="Email:"
				placeholder="Enter email"
				setter={setEmail}
				id="newEmail"
                autoComplete="email"
			/>

            <TextInput
				label="Username:"
				placeholder="Enter new username"
				setter={setUsername}
				id="newUsername"
                autoComplete="username"
			/>

			<PasswordInput
				label="Password:"
				placeholder="Enter new password"
				isNewPassword={true}
				setter={setPassword}
				id="newPassword"
			/>

			<PasswordInput
				label="Confirm password:"
				placeholder="Confirm new password"
				isNewPassword={true}
				setter={setConfirmPassword}
				id="confirmPassword"
			/>

			<MossButton
				label="Sign-up"
                type="submit"
                disabled={isSubmitting || googleBusy}
			/>

			<GoogleRedirectButton purpose="login" onError={setError} disabled={isSubmitting} onBusyChange={setGoogleBusy}/>
			<LegalNotice prefix="By creating an account,"/>

			<TextButton
				label="Already have an account? Login"
                disabled={isSubmitting || googleBusy}
				onClick={() =>
					navigate(buildRoute(RoutePath.auth, { [RouteParamKey.mode]: RouteParamValue.login }))
				}
			/>
		</form>
	);
}

function Login({ onTwoFactorRequired }: TwoFactorRequiredProps)
{
    const location = useLocation();
    return (
        <>
            <Background/>
            <Page>
                <MenuTitle title="Login" />
                {/* Display the reason for arriving at the login page. */}
                {location.state?.sessionExpired === true &&
                    <p role="status">
                        Your session has expired. Please log in again.
                    </p>
                }
                <LoginForm onTwoFactorRequired={onTwoFactorRequired}/>
            </Page>
        </>
    );
}

function Signup({ onTwoFactorRequired }: TwoFactorRequiredProps)
{
	return (
		<>
			<Background/>
			<Page>
				<MenuTitle title="Sign-up"/>
				<SignupForm onTwoFactorRequired={onTwoFactorRequired}/>
			</Page>
		</>
	);
}

export default function Auth()
{
    const [searchParams] = useSearchParams();
    const [challengeToken, setChallengeToken] = useState<string | null>(null);

    const mode = searchParams.get(RouteParamKey.mode);

    if (challengeToken)
    {
        return (
            <>
            <Background />
            <Page>
                <MenuTitle title="Two-factor authentication"/>
                <TwoFactorForm
                    challengeToken={challengeToken}
                    onBack={() => setChallengeToken(null)}
                />
            </Page>
            </>
        );
    }
    switch (mode)
    {
        case RouteParamValue.login:
            return <Login onTwoFactorRequired={setChallengeToken}/>
        case RouteParamValue.signup:
            return <Signup onTwoFactorRequired={setChallengeToken}/>
        default:
            return <Navigate to={buildRoute(RoutePath.auth, { [RouteParamKey.mode]: RouteParamValue.login })} replace />;
    }
}
