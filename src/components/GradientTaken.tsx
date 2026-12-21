'use client';

import { createContext, useContext } from 'react';

/**
 * True inside Home when another part of the page already holds its one gradient button
 * (`src/lib/home-gradient.ts`). A widget that offers its own turns quiet. Outside Home it is false.
 */
export const GradientTaken = createContext(false);

export function useGradientTaken(): boolean {
  return useContext(GradientTaken);
}
