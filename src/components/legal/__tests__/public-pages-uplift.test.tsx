// @vitest-environment jsdom
/**
 * The public pages on the kit (UI uplift, 17 Dec): the system card opens on its checks and its rules,
 * the legal pages share one frame with an "On this page" list, and Support keeps every word with its
 * questions opening one at a time. Behaviour only: what a reader sees and can reach.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));

afterEach(() => {
  cleanup();
  vi.doUnmock('@/lib/ai/system-card');
  vi.resetModules();
});

const headingsOf = (container: HTMLElement) => Array.from(container.querySelectorAll('section > h2')).map((h) => h.textContent);

describe('/transparency', () => {
  it('opens on the checks and the may and never lists, with one page heading', async () => {
    const { default: TransparencyPage } = await import('@/app/transparency/page');
    const { container } = render(<TransparencyPage />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(["How Lyra's AI works"]);
    const checks = screen.getByRole('region', { name: 'Checks, run as this page opened' });
    expect(within(checks).getByText('Safety')).toBeTruthy();
    expect(within(checks).getByText('Quality')).toBeTruthy();
    expect(within(checks).getByText('All six measures')).toBeTruthy();
    // The technical names stay visible as a second line.
    expect(within(checks).getByText('Retrieval recall@3')).toBeTruthy();
    const may = screen.getByRole('region', { name: 'The AI may' });
    const never = screen.getByRole('region', { name: 'The AI never' });
    expect(may.querySelectorAll('li').length).toBeGreaterThan(0);
    expect(never.querySelectorAll('li').length).toBeGreaterThan(0);
    // Nothing on this page is a closed box above the fold: the checks and rules are open, not in <details>.
    expect(checks.closest('details')).toBeNull();
    expect(container.textContent).not.toMatch(/\u2014/);
  });

  it('shows a failing check as failing, with a notice at the top, never a pass', async () => {
    vi.doMock('@/lib/ai/system-card', async (importOriginal) => {
      const real = await importOriginal<typeof import('@/lib/ai/system-card')>();
      return {
        ...real,
        buildAiSystemCard: () => {
          const card = real.buildAiSystemCard();
          return { ...card, evaluations: { ...card.evaluations, safetyGate: { total: 10, passed: 9, ok: false } } };
        },
      };
    });
    const { default: TransparencyPage } = await import('@/app/transparency/page');
    render(<TransparencyPage />);
    // The notice may join its last two words with a non-breaking space.
    expect(screen.getByRole('alert').textContent).toMatch(/The\s+safety\s+check\s+is\s+failing\./);
    const checks = screen.getByRole('region', { name: 'Checks, run as this page opened' });
    const safetyRow = within(checks).getByText('Safety').closest('li') as HTMLElement;
    expect(within(safetyRow).getByText('Failing')).toBeTruthy();
    expect(within(safetyRow).queryByText('Passing')).toBeNull();
    expect(within(safetyRow).getByText('9 of 10')).toBeTruthy();
  });
});

describe('the legal frame', () => {
  it('Terms lists its real headings under "On this page", each jumping to its section', async () => {
    const { default: TermsPage } = await import('@/app/terms/page');
    const { container } = render(<TermsPage />);
    const contents = screen.getByRole('navigation', { name: 'On this page' });
    const links = within(contents).getAllByRole('link');
    expect(links.map((a) => a.textContent)).toEqual(['Not financial advice', 'About the data', 'Acceptable use', 'Availability', 'Liability', 'Changes', 'Contact']);
    expect(links.map((a) => a.textContent)).toEqual(headingsOf(container));
    for (const link of links) {
      const target = container.querySelector(link.getAttribute('href') as string);
      expect(target?.querySelector('h2')?.textContent).toBe(link.textContent);
    }
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Terms of Service');
  });

  it('Disclaimer keeps its headings and words, and the foot card reaches the other three pages', async () => {
    const { default: DisclaimerPage } = await import('@/app/disclaimer/page');
    const { container } = render(<DisclaimerPage />);
    expect(headingsOf(container)).toEqual(['What Lyra is', 'What Lyra is not', 'Your responsibility', 'No warranty, no liability', 'Questions']);
    expect(container.textContent).toContain('Lyra never tells you to buy or sell. The decision, and the risk, are always yours.');
    const others = screen.getByRole('navigation', { name: 'Other pages' });
    expect(within(others).getAllByRole('link').map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Privacy Policy', '/privacy'],
      ['Terms of Service', '/terms'],
      ['Support', '/support'],
    ]);
  });

  it('as legal-page.html draws it: "On this page" is the card\'s own title, and both cards have 52px rows with 16px names', async () => {
    const { default: PrivacyPage } = await import('@/app/privacy/page');
    const { container } = render(<PrivacyPage />);
    // The render's real headings, in its order.
    expect(headingsOf(container)).toEqual([
      'What we collect',
      'What we do not collect',
      'How your data is stored and protected',
      'How we use it',
      'Lyra on Telegram (the invite-only circle)',
      'Your rights',
      'Changes & contact',
    ]);
    const contents = screen.getByRole('navigation', { name: 'On this page' });
    const title = within(contents).getByRole('heading', { level: 2 });
    expect(title.textContent).toBe('On this page');
    expect(title.className).toContain('text-body');
    expect(title.className).not.toContain('uppercase');
    const others = screen.getByRole('navigation', { name: 'Other pages' });
    const rows = [...within(contents).getAllByRole('link'), ...within(others).getAllByRole('link')];
    expect(rows).toHaveLength(10);
    for (const row of rows) {
      expect(row.className, row.textContent ?? '').toContain('min-h-[52px]');
      expect(row.className, row.textContent ?? '').toContain('text-[16px]');
    }
  });
});

describe('/support', () => {
  it('keeps the report list, the questions and the deletion words, with the questions opening one at a time', async () => {
    const { default: SupportPage } = await import('@/app/support/page');
    const { container } = render(<SupportPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Support');
    expect(screen.getByText('We aim to reply within two business days.')).toBeTruthy();
    const report = screen.getByRole('region', { name: 'Reporting a problem' });
    expect(within(report).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'What you were doing when it happened',
      'The ticker or screen involved, if relevant',
      'Your device and OS version',
      'A screenshot, if you have one',
    ]);
    const questions = Array.from(container.querySelectorAll('details'));
    expect(questions).toHaveLength(5);
    // One shared name makes them an exclusive group: opening one closes the others.
    expect(new Set(questions.map((d) => d.getAttribute('name')))).toEqual(new Set(['support-question']));
    expect(container.textContent).toContain('from your registered address and we will delete it and confirm when it is done.');
    const others = screen.getByRole('navigation', { name: 'Other pages' });
    expect(within(others).getAllByRole('link').map((a) => a.textContent)).toEqual(['Privacy Policy', 'Terms of Service', 'Disclaimer']);
  });

  it('answers "Do I need an account?" with everything an account adds, not syncing alone', async () => {
    const { default: SupportPage } = await import('@/app/support/page');
    const { container } = render(<SupportPage />);
    const question = Array.from(container.querySelectorAll('details')).find((d) => d.querySelector('summary')?.textContent === 'Do I need an account?');
    expect(question).toBeTruthy();
    const lines = Array.from(question!.querySelectorAll('p > span')).map((line) => line.textContent);
    // The screens that need an account say so: alerts (Watchlist, Portfolio), Telegram (Solo's
    // account offer) and the trading profile (How you trade). The answer names each one.
    expect(lines).toEqual([
      'No. Lyra runs without one.',
      'Creating an account adds alerts on your names, Telegram, your trading profile and syncing across devices.',
    ]);
    expect(question!.textContent).not.toMatch(/\bonly\b/);
  });
});
