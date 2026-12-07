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
    <nav aria-label="Your account" className="flex gap-1.5 overflow-x-auto">
      {ACCOUNT_SCREENS.map(({ href, label }) => (
        <Link
          key={href}
          href={href}
          aria-current={pathname === href ? 'page' : undefined}
          className={`inline-flex min-h-[32px] shrink-0 items-center whitespace-nowrap rounded-cell border px-3 text-[12px] font-semibold ${
            pathname === href ? 'border-accent-border bg-accent-tint text-accent' : 'border-line text-ink-2 hover:text-ink-title'
          }`}
        >
          {label}
        </Link>
      ))}
    </nav>
  );
}
