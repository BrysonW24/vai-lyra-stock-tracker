'use client';

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

interface HomeGradient {
  /** The setup row or Connect Telegram holds Home's one gradient button (`src/lib/home-gradient.ts`). */
  taken: boolean;
  /** The goal editor is open, so its Save holds the gradient when nothing above does. */
  goalEditing: boolean;
  setGoalEditing: (open: boolean) => void;
  /** The setup row is open on "Add what you own". */
  setSetupHolds: (holds: boolean) => void;
}

const HomeGradientContext = createContext<HomeGradient>({ taken: false, goalEditing: false, setGoalEditing: () => {}, setSetupHolds: () => {} });

/**
 * Home never shows two gradient buttons. The setup row or Connect Telegram holds it first (`taken`);
 * with neither, an open goal editor's Save holds it and "Add your own key" goes quiet (Lyra-comms,
 * 21 Dec). Outside Home there is no provider: nothing is taken and each button keeps its own.
 */
export function HomeGradientProvider({ taken, children }: { taken: boolean; children: ReactNode }) {
  const [goalEditing, setGoalEditing] = useState(false);
  const [setupHolds, setSetupHolds] = useState(false);
  const value = useMemo(() => ({ taken: taken || setupHolds, goalEditing, setGoalEditing, setSetupHolds }), [taken, setupHolds, goalEditing]);
  return <HomeGradientContext.Provider value={value}>{children}</HomeGradientContext.Provider>;
}

/** For the goal editor's Save: the setup row or Connect Telegram already holds the gradient. */
export function useGradientTaken(): boolean {
  return useContext(HomeGradientContext).taken;
}

/** For "Add your own key": the setup row, Connect Telegram or an open goal editor holds it. */
export function useKeyGradientTaken(): boolean {
  const { taken, goalEditing } = useContext(HomeGradientContext);
  return taken || goalEditing;
}

/** The goal editor says while it is open, and stops saying so when it closes or leaves Home. */
export function useGoalEditorOpen(open: boolean): void {
  const { setGoalEditing } = useContext(HomeGradientContext);
  useEffect(() => {
    setGoalEditing(open);
    return () => setGoalEditing(false);
  }, [open, setGoalEditing]);
}

/** The setup row says while it ends in the gradient button, and stops saying so when it is put away. */
export function useSetupHoldsGradient(holds: boolean): void {
  const { setSetupHolds } = useContext(HomeGradientContext);
  useEffect(() => {
    setSetupHolds(holds);
    return () => setSetupHolds(false);
  }, [holds, setSetupHolds]);
}
