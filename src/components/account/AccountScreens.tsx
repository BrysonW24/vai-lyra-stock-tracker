'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Account screens that sit under the settings tabs. */
export const ACCOUNT_SCREENS = [
  { href: '/account/schedule', label: 'Schedule' },
  { href: '/account/knows', label: 'What Lyra knows' },
  { href: '/account/messages', label: 'Messages' },
] as const;

export function AccountScreens() {
  const pathname = usePathname();
  return (
    <nav aria-label="Your account" className="flex gap-1 overflow-x-auto rounded-cell border border-line bg-chrome p-1">
      {ACCOUNT_SCREENS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? 'page' : undefined}
          // Drawn like the tabs above, so it reads as their second row.
          className={`inline-flex min-h-[44px] flex-1 items-center justify-center whitespace-nowrap rounded-md border px-3 text-[12px] font-semibold ${
            pathname === href ? 'border-accent-border bg-accent-tint text-accent' : 'border-transparent text-ink-3 hover:text-ink-title'
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
