import React, { createContext, useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { ErrorType } from "../utils/errors";
import { useAuth } from "./AuthContext";

interface IErrorContext
{
	error: ErrorType;
	setError: React.Dispatch<React.SetStateAction<ErrorType>>;
	resetError: () => void;
}

const defaultError: ErrorType = ErrorType.none

const ErrorContext = createContext<IErrorContext | null>(null);

export default function ErrorProvider( { children } : {children: ReactNode} )
{
	const { auth } = useAuth();
	const session = useMemo(() => ({
		status: auth.status,
		token: auth.accessToken,
		userId: auth.user?.id,
	}), [auth.status, auth.accessToken, auth.user?.id]);
	const [errorState, setErrorState] = useState<{ session: typeof session; value: ErrorType } | null>(null);
	const error = errorState?.session === session ? errorState.value : defaultError;
	const activeSessionRef = useRef<typeof session | null>(session);

	useLayoutEffect(() =>
	{
		activeSessionRef.current = session;
		return () => { activeSessionRef.current = null; };
	}, [session]);

	// An async handler from a previous session must not reopen an error popup.
	const setError = useCallback<React.Dispatch<React.SetStateAction<ErrorType>>>(nextError =>
	{
		if (activeSessionRef.current === session)
			setErrorState(previous => ({
				session,
				value: typeof nextError === "function"
					? nextError(previous?.session === session ? previous.value : defaultError)
					: nextError,
			}));
	}, [session]);

	const resetError = useCallback(() =>
	{
		setErrorState(null);
	}, []);

	return (
		<ErrorContext.Provider
			value=
			{{
				error,
				setError,
				resetError
			}}>
			{children}
		</ErrorContext.Provider>
	);
}

// import and use useError() anywhere you want to reference or change settings values.
export function useError()
{
	const context = useContext(ErrorContext);
	if ( !context )
		throw new Error("useError() must be used within a ErrorProvider");
	return context;
}
