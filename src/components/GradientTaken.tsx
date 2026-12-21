'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

// Only the browser knows whether a guest has added anything on this device.
const HomeGradientContext = createContext({ taken: false, setSetupHolds: (_holds: boolean) => {} });

/** Setup or Connect Telegram takes priority over Save in the goal editor. Ask is always a plain row. */
export function HomeGradientProvider({ taken, children }: { taken: boolean; children: ReactNode }) {
  const [setupHolds, setSetupHolds] = useState(false);
  const value = useMemo(() => ({ taken: taken || setupHolds, setSetupHolds }), [taken, setupHolds]);
  return <HomeGradientContext.Provider value={value}>{children}</HomeGradientContext.Provider>;
}

export function useGradientTaken(): boolean {
  return useContext(HomeGradientContext).taken;
}

/** Release the gradient when the reader finishes setup or the row leaves Home. */
export function useSetupHoldsGradient(holds: boolean): void {
  const { setSetupHolds } = useContext(HomeGradientContext);
  useEffect(() => {
    setSetupHolds(holds);
    return () => setSetupHolds(false);
  }, [holds, setSetupHolds]);
}
