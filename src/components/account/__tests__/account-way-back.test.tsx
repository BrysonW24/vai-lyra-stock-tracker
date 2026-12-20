// @vitest-environment jsdom
/**
 * The way back to the Account list is part of each page's own head, drawn as the renders do: a back
 * arrow on the title's row, not a separate "Account" pill above it. Each page has one link to /account.
 */
import type { ReactElement } from 'react';
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { AccountHub } from '@/components/account/AccountHub';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AccountSettings } from '@/components/AccountSettings';
import HowItWorksPage from '@/app/account/how-it-works/page';
import { AdvancedSettings } from '../AdvancedSettings';
import { AppearanceSettings } from '../AppearanceSettings';
import { ChangesView } from '../ChangesView';
import { KnowsView } from '../KnowsView';
import { MessageCentre } from '../MessageCentre';
import { SchedulePicker } from '../SchedulePicker';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ usePathname: () => '/account/x', useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock('@/components/HowLyraWorks', () => ({ HowLyraWorks: () => <p>How Lyra works</p> }));

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const screens: [string, () => ReactElement][] = [
  ['/account/profile', () => <AccountSettings section="profile" />],
  ['/account/ai', () => <AccountSettings section="ai" />],
  ['/account/notifications', () => <AccountSettings section="notifications" />],
  ['/account/data', () => <AccountSettings section="data" />],
  ['/account/schedule', () => <SchedulePicker />],
  ['/account/knows', () => <KnowsView />],
  ['/account/changes', () => <ChangesView />],
  ['/account/messages', () => <MessageCentre />],
  ['/account/appearance', () => <AppearanceSettings viewMode="simple" shortNav={false} />],
  ['/account/advanced', () => <AdvancedSettings />],
  ['/account/how-it-works', () => <HowItWorksPage />],
];

describe('the way back', () => {
  it.each(screens)('is one back arrow on the title row of %s, and no Account pill', (_path, page) => {
    render(page());
    const back = screen.getAllByRole('link').filter((link) => link.getAttribute('href') === '/account');
    expect(back).toHaveLength(1);
    expect(back[0].getAttribute('aria-label')).toBe('Back');
    expect(back[0].parentElement?.querySelector('h1')).toBeTruthy();
    expect(screen.queryByText('Account', { selector: 'a' })).toBeNull();
  });
});

describe('every page under /account', () => {
  const root = join(process.cwd(), 'src/app/account');
  const folders = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(root, entry.name, 'page.tsx')))
    .map((entry) => `/account/${entry.name}`)
    .sort();

  it('is checked above, so a new page cannot ship without a way back', () => {
    expect(screens.map(([path]) => path).sort()).toEqual(folders);
  });

  it('leaves the Account list itself without a back arrow', () => {
    render(<AccountHub />);
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    expect(screen.getAllByRole('link').some((link) => link.getAttribute('href') === '/account')).toBe(false);
  });
});
