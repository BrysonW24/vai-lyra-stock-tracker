// @vitest-environment jsdom
/**
 * The public pages on the kit (UI uplift, 17 Dec): the system card opens on its checks and its rules,
 * the legal pages share one frame with the full text folded by its headings, and Support keeps every word with its
 * questions opening one at a time. Behaviour only: what a reader sees and can reach.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('next/link', () => ({ default: ({ href, children, ...props }: { href: string; children: ReactNode }) => <a href={href} {...props}>{children}</a> }));
// Support's Back goes to the last page, else /welcome (PageHeader backFallback), so it reads the router.
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/navigation')>()),
  useRouter: () => ({ back: vi.fn(), forward: vi.fn(), push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.doUnmock('@/lib/ai/system-card');
  vi.resetModules();
});

const headingsOf = (container: HTMLElement) => Array.from(container.querySelectorAll('details > summary h2')).map((h) => h.textContent);

describe('/transparency', () => {
  it('opens on the checks and the may and never lists, with one page heading', async () => {
    const { default: TransparencyPage } = await import('@/app/transparency/page');
    const { container } = render(<TransparencyPage />);
    expect(screen.getAllByRole('heading', { level: 1 }).map((h) => h.textContent)).toEqual(["How Lyra's AI works"]);
    const checks = screen.getByRole('region', { name: 'Checks, run as this page opened' });
    expect(within(checks).getByText('Safety')).toBeTruthy();
    expect(within(checks).getByText('Quality')).toBeTruthy();
    expect(within(checks).getByText('All six measures')).toBeTruthy();
    // The technical names are one tap deeper, in the full text (transparency.html, 20 Dec).
    const full = container.querySelector('pre')?.textContent ?? '';
    for (const name of ['recall@3', 'MRR', 'precision-guard', 'OOS AUC']) expect(full).toContain(name);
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
    expect(screen.getByRole('alert').textContent).toMatch(/A\s+safety\s+check\s+is\s+failing\./);
    const checks = screen.getByRole('region', { name: 'Checks, run as this page opened' });
    const safetyRow = within(checks).getByText('Safety').closest('li') as HTMLElement;
    expect(within(safetyRow).getByText('Failing')).toBeTruthy();
    expect(within(safetyRow).queryByText('Passing')).toBeNull();
    // The count is in the full text, never a pass.
    expect(document.querySelector('pre')?.textContent).toContain('Safety gate: 9/10 FAIL');
  });
});

describe('the legal frame', () => {
  /** The folds of the page, in order. */
  const folds = (container: HTMLElement) => Array.from(container.querySelectorAll('details'));

  it('Terms folds its full text under its real headings, each one closed until it is pressed', async () => {
    const { default: TermsPage } = await import('@/app/terms/page');
    const { container } = render(<TermsPage />);
    const text = screen.getByRole('region', { name: 'The full text' });
    expect(headingsOf(container)).toEqual(['Not financial advice', 'About the data', 'Acceptable use', 'Availability', 'Liability', 'Changes', 'Contact']);
    expect(folds(container)).toHaveLength(7);
    for (const fold of folds(container)) {
      expect(text.contains(fold)).toBe(true);
      expect(fold.open, fold.id).toBe(false);
      // The heading is the thing to press, and the words are in the page whether it is open or not.
      expect(fold.querySelector('summary h2')).not.toBeNull();
      expect((fold.textContent ?? '').length).toBeGreaterThan((fold.querySelector('summary')?.textContent ?? '').length);
    }
    // The old list of the same headings above the text is gone: the folds do its job.
    expect(screen.queryByRole('navigation', { name: 'On this page' })).toBeNull();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Terms of Service');
  });

  it('each fold keeps the anchor its heading always had, so an old link still names it', async () => {
    const { default: PrivacyPage } = await import('@/app/privacy/page');
    const { container } = render(<PrivacyPage />);
    expect(folds(container).map((fold) => fold.id)).toEqual([
      'what-we-collect',
      'what-we-do-not-collect',
      'how-your-data-is-stored-and-protected',
      'how-we-use-it',
      'lyra-on-telegram-the-invite-only-circle',
      'your-rights',
      'changes-contact',
    ]);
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

  it('as legal-page-v3.html draws it: "The full text" is the card\'s own title, and every row is 52px with a 16px name', async () => {
    const { default: PrivacyPage } = await import('@/app/privacy/page');
    const { container } = render(<PrivacyPage />);
    // The page's real headings, in its order.
    expect(headingsOf(container)).toEqual([
      'What we collect',
      'What we do not collect',
      'How your data is stored and protected',
      'How we use it',
      'Lyra on Telegram (the invite-only circle)',
      'Your rights',
      'Changes & contact',
    ]);
    const title = within(screen.getByRole('region', { name: 'The full text' })).getAllByRole('heading', { level: 2 })[0];
    expect(title.textContent).toBe('The full text');
    expect(title.className).toContain('text-body');
    expect(title.className).not.toContain('uppercase');
    const others = screen.getByRole('navigation', { name: 'Other pages' });
    const rows = [...Array.from(container.querySelectorAll('summary')), ...within(others).getAllByRole('link')];
    expect(rows).toHaveLength(10);
    for (const row of rows) {
      expect(row.className, row.textContent ?? '').toContain('min-h-[52px]');
      expect(row.className, row.textContent ?? '').toContain('text-[16px]');
    }
  });
});

describe('/support', () => {
  it('keeps the report list, the questions and the delete row, with the questions opening one at a time', async () => {
    const { default: SupportPage } = await import('@/app/support/page');
    const { container } = render(<SupportPage />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Support');
    expect(screen.getByText('We aim to reply within two business days')).toBeTruthy();
    // support-v3.html's "Tell us": the report list in its short words.
    const report = screen.getByRole('region', { name: 'Tell us' });
    expect(within(report).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'What you were doing',
      'The ticker or screen',
      'Your device',
      'A screenshot, if you have one',
    ]);
    // One shared name makes the questions an exclusive group: opening one closes the others.
    const questions = Array.from(container.querySelectorAll('details[name="support-question"]'));
    expect(questions.map((d) => d.querySelector('summary')?.textContent)).toEqual([
      'Do I need an account?',
      'Where do the scores come from?',
      'Is market data live?',
      'Is this financial advice?',
      'I forgot my PIN.',
    ]);
    // These tests run as Solo, built with no accounts: the row goes to its own delete, with no sign in.
    // The deletion words for an account are checked in support-exact.test.tsx.
    const last = screen.getByRole('region', { name: 'Your data and the legal pages' });
    expect(Array.from(last.querySelectorAll(':scope > ul > li > a')).map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Delete your dataAccount, Data and privacy', '/account/data'],
      ['Privacy policy', '/privacy'],
      ['Terms of service', '/terms'],
      ['Disclaimer', '/disclaimer'],
    ]);
  });

  it('answers "Do I need an account?" with everything an account adds, not syncing alone', async () => {
    const { default: SupportPage } = await import('@/app/support/page');
    const { container } = render(<SupportPage />);
    const question = Array.from(container.querySelectorAll('details')).find((d) => d.querySelector('summary')?.textContent === 'Do I need an account?');
    expect(question).toBeTruthy();
    const lines = Array.from(question!.querySelectorAll('summary + div > span')).map((line) => line.textContent);
    // The screens that need an account say so: alerts (Watchlist, Portfolio), Telegram (Solo's
    // account offer) and the trading profile (How you trade). The answer names each one.
    expect(lines).toEqual([
      'No. Lyra runs without one.',
      'Creating an account adds alerts on your names, Telegram, your trading profile and syncing across devices.',
    ]);
    expect(question!.textContent).not.toMatch(/\bonly\b/);
  });
});

describe('the bar on the legal pages', () => {
  it.each([
    ['privacy', '@/app/privacy/page'],
    ['terms', '@/app/terms/page'],
    ['disclaimer', '@/app/disclaimer/page'],
  ])('/%s carries the bar every page outside the app has: the mark and the name, a link Home', async (_name, path) => {
    const { default: Page } = (await import(/* @vite-ignore */ path)) as { default: () => ReactNode };
    render(<Page />);
    const home = screen.getByRole('link', { name: 'Lyra home' });
    expect(home.getAttribute('href')).toBe('/');
    expect(within(home).getByText('Lyra')).toBeTruthy();
    // One name in the bar, not a second wordmark beside the title.
    expect(within(screen.getByRole('banner')).getAllByText('Lyra')).toHaveLength(1);
  });

  it('the Disclaimer tab names the app once', async () => {
    const { metadata } = await import('@/app/disclaimer/page');
    // The layout's template adds " · Lyra".
    expect(metadata.title).toBe('Disclaimer');
  });
});
