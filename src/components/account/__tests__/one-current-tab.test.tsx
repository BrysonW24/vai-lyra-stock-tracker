// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AccountScreens } from '@/components/account/AccountScreens';
import { SettingsTabs } from '@/components/account/SettingsTabs';

let pathname = '/account/schedule';
vi.mock('next/navigation', () => ({ usePathname: () => pathname }));

afterEach(cleanup);

describe('settings tabs', () => {
  it.each(['/account/schedule', '/account/notifications'])('marks one current link on %s', (path) => {
    pathname = path;
    const { container } = render(
      <>
        <SettingsTabs />
        <AccountScreens />
      </>,
    );
    const current = [...container.querySelectorAll('[aria-current="page"]')].map((link) => link.getAttribute('href'));
    expect(current).toEqual([path]);
  });
});
