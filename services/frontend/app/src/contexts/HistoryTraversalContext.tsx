import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigationType } from "react-router-dom";

const HistoryTraversalContext = createContext(false);

// A fresh document load also has navigation type POP. Remember its entry
// until we leave it, so refreshing or opening a direct link keeps working.
export function HistoryTraversalProvider({ children }: { children: ReactNode })
{
    const { key } = useLocation();
    const navigationType = useNavigationType();
    const [initialKey, setInitialKey] = useState<string | null>(key);

    useEffect(() =>
    {
        if (initialKey !== null && key !== initialKey)
            setInitialKey(null);
    }, [key, initialKey]);

    return (
        <HistoryTraversalContext.Provider value={navigationType === "POP" && key !== initialKey}>
            {children}
        </HistoryTraversalContext.Provider>
    );
}

export function useHistoryTraversal()
{
    return useContext(HistoryTraversalContext);
}
