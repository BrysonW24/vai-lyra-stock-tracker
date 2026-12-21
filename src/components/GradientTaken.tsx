'use client';

import { createContext, useContext, type ReactNode } from 'react';

/** The setup row or Connect Telegram holds Home's one gradient button (`src/lib/home-gradient.ts`). */
const HomeGradientContext = createContext(false);

/**
 * Home never shows two gradient buttons. The setup row or Connect Telegram holds it first (`taken`);
 * with neither, an open goal editor's Save holds it. Ask Lyra is a row and never holds one. Outside
 * Home there is no provider: nothing is taken and each button keeps its own.
 */
export function HomeGradientProvider({ taken, children }: { taken: boolean; children: ReactNode }) {
  return <HomeGradientContext.Provider value={taken}>{children}</HomeGradientContext.Provider>;
}

/** For the goal editor's Save: the setup row or Connect Telegram already holds the gradient. */
export function useGradientTaken(): boolean {
  return useContext(HomeGradientContext);
}
