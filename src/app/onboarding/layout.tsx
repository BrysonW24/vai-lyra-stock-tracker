import type { ReactNode } from 'react';

/** The setup tab reads "Set up · Lyra", like every other page (audit V4-153). The page itself is a client component. */
export const metadata = { title: 'Set up' };

export default function OnboardingLayout({ children }: { children: ReactNode }) {
  return children;
}
