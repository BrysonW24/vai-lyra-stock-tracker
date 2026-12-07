'use client';

import { createContext, useContext, type ReactNode } from 'react';

/** Whether this reader may be told what to do. AppShell asks `directCallsAllowed`; anywhere else it is no. */
const DirectCalls = createContext(false);

export const useDirectCalls = (): boolean => useContext(DirectCalls);

export function DirectCallsProvider({ value, children }: { value: boolean; children: ReactNode }) {
  return <DirectCalls.Provider value={value}>{children}</DirectCalls.Provider>;
}
