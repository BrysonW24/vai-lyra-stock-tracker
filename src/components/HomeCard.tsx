'use client';

import { createContext, useContext } from 'react';

/** Whether a card is on the reader's own Home, and the one press that puts it there. */
export interface HomeCards {
  isOn: (id: string) => boolean;
  show: (id: string) => void;
}

/** Null anywhere but Home: a card drawn on another page has no layout to be added to. */
const HomeCardsContext = createContext<HomeCards | null>(null);
export const HomeCardsProvider = HomeCardsContext.Provider;

export function useHomeCards(): HomeCards | null {
  return useContext(HomeCardsContext);
}
