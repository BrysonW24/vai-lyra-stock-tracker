// @vitest-environment jsdom
/** /support as support.html draws it: the bar, the head, one gradient, three cards, rows that open in place. */
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
/** The browser's session as the client card reads it: none unless a test signs in. `accounts` is false on Solo. */
const browser = vi.hoisted(() => ({ accounts: true, session: null as null | { user: { id: string } } }));
vi.mock('@/lib/supabase/client', () => ({
  isSupabaseConfigured: () => browser.accounts,
  createSupabaseBrowserClient: () => (browser.accounts ? { auth: { getSession: async () => ({ data: { session: browser.session } }) } } : null),
}));

import SupportPage from '@/app/support/page';

afterEach(() => {
  cleanup();
  browser.accounts = true;
  browser.session = null;
});

const icons = (root: Element) => Array.from(root.querySelectorAll('svg')).map((svg) => [...svg.classList].find((name) => name.startsWith('lucide-') && name !== 'lucide'));
const lines = (details: Element) => Array.from(details.querySelectorAll('p > span')).map((line) => line.textContent);
const row = (container: HTMLElement, name: string) =>
  Array.from(container.querySelectorAll('details')).find((d) => d.querySelector('summary > span')?.firstChild?.textContent === name)!;

describe('/support, as support.html draws it', () => {
  it('opens on the plain Lyra bar, Back, the title and its line, and no date', () => {
    const { container } = render(<SupportPage />);
    const bar = container.querySelector('header')!;
    expect(bar.textContent).toBe('Lyra');
    // The bar's "Lyra" is ink, not the gradient wordmark: the screen keeps its one gradient.
    expect(container.querySelectorAll('[class*="lyra-brand-gradient"]')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Back' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Support');
    // "We aim to": a firm reply time is not ours to promise (ruling 21 Dec).
    expect(screen.getByText('We aim to reply within two business days')).toBeTruthy();
    expect(screen.queryByText(/^We reply within/)).toBeNull();
    expect(container.textContent).not.toContain('Last updated');
  });

  it('has one gradient button, Email support, that opens the reader\'s own mail', () => {
    render(<SupportPage />);
    const email = screen.getByRole('link', { name: 'Email support' });
    expect(email.getAttribute('href')).toBe('mailto:support@vivacityai.com.au');
    expect(email.className).toContain('lyra-brand-gradient');
    expect(icons(email)).toEqual(['lucide-mail']);
    // The address shows under it at every width, to read or copy (ruling 21 Dec).
    const address = screen.getByText('support@vivacityai.com.au', { selector: 'p' });
    expect(address.className).not.toMatch(/(^|\s)hidden(\s|$)/);
    expect(address.className).not.toContain('sm:block');
  });

  it('draws Tell us with its four rows and icons', () => {
    render(<SupportPage />);
    const card = screen.getByRole('region', { name: 'Tell us' });
    expect(within(card).getByRole('heading', { level: 2 }).textContent).toBe('Tell us');
    expect(within(card).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'What you were doing', 'The ticker or screen', 'Your device', 'A screenshot, if you have one',
    ]);
    expect(icons(card)).toEqual(['lucide-clock', 'lucide-search', 'lucide-cpu', 'lucide-plus']);
  });

  it('opens each question in place on a right arrow that turns down, one sentence to a line', () => {
    const { container } = render(<SupportPage />);
    const card = screen.getByRole('region', { name: 'Common questions' });
    const summaries = Array.from(card.querySelectorAll('summary'));
    expect(summaries.map((summary) => summary.textContent)).toEqual([
      'Do I need an account?', 'Where do the scores come from?', 'Is market data live?', 'Is this financial advice?', 'I forgot my PIN.',
    ]);
    for (const summary of summaries) {
      // 52px at every width, with no touch class to lower it (ruling 21 Dec).
      expect(summary.className).toContain('min-h-[52px]');
      expect(summary.className).not.toContain('pointer:coarse');
      expect(summary.className).toContain('text-[16px]');
      const arrow = summary.querySelector('svg')!;
      expect(icons(summary)).toEqual(['lucide-chevron-right']);
      expect(arrow.getAttribute('class')).toContain('group-open/open:rotate-90');
    }
    // The render's own words for the scores, cut to short lines.
    expect(lines(row(container, 'Where do the scores come from?'))).toEqual([
      'Code works out every number from published prices and volume.',
      'The AI only words the result.',
      'It never changes a score.',
    ]);
    expect(lines(row(container, 'Is this financial advice?'))).toEqual([
      'No. Lyra is informational research software.',
      'It does not take your personal circumstances into account, does not recommend trades, does not place orders, and is not connected to any brokerage.',
    ]);
  });

  it('ends on one card: Delete your data, then the three legal pages in sentence case', () => {
    render(<SupportPage />);
    const card = screen.getByRole('region', { name: 'Your data and the legal pages' });
    expect(card.querySelector('h2')).toBeNull();
    const links = Array.from(card.querySelectorAll(':scope > ul > li > a'));
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['Delete your dataSign in first', '/auth/login'],
      ['Privacy policy', '/privacy'],
      ['Terms of service', '/terms'],
      ['Disclaimer', '/disclaimer'],
    ]);
    for (const link of links) {
      expect(link.className).toContain('min-h-[52px]');
      expect(link.className).not.toContain('pointer:coarse');
      expect(link.className).toContain('text-[16px]');
      expect(icons(link)).toEqual(['lucide-chevron-right']);
    }
  });

  describe('Delete your data, switched by session as support.html draws it (ruling 21 Dec)', () => {
    const notice = () => screen.queryByText('Signed out?')?.closest('[role="status"]') ?? null;
    const noticeLines = (box: Element) => Array.from(box.querySelectorAll(':scope > span')).map((line) => line.textContent?.replace(/\u00a0/g, ' '));

    it('signed out: Sign in first, then the "Signed out?" notice with every word of the old deletion card', async () => {
      render(<SupportPage />);
      const card = screen.getByRole('region', { name: 'Your data and the legal pages' });
      await waitFor(() => expect(notice()).not.toBeNull());
      expect(within(card).getByRole('link', { name: /^Delete your data/ }).getAttribute('href')).toBe('/auth/login');
      const box = notice()!;
      expect(card.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(noticeLines(box)).toEqual([
        'Signed out?',
        'Signed in, you can delete it yourself in Account, Data and privacy.',
        'If you have an account, email us from your registered address and we will delete it and confirm when it is done.',
        'If you have not created an account, your data is saved on your device.',
        'Removing the app removes it.',
        'Some of it is sent to our server while you use the app, such as a ticker to price it.',
        'The privacy policy says what is sent and when.',
        'support@vivacityai.com.au',
      ]);
      expect(Array.from(box.querySelectorAll('a')).map((a) => a.getAttribute('href'))).toEqual(['mailto:support@vivacityai.com.au']);
    });

    it('signed in: the row goes to Account, Data and privacy, where the delete is, and the notice goes', async () => {
      browser.session = { user: { id: 'reader' } };
      render(<SupportPage />);
      const card = screen.getByRole('region', { name: 'Your data and the legal pages' });
      await waitFor(() => expect(within(card).getByRole('link', { name: /^Delete your data/ }).getAttribute('href')).toBe('/account/data'));
      expect(within(card).getByRole('link', { name: /^Delete your data/ }).textContent).toBe('Delete your dataAccount, Data and privacy');
      expect(notice()).toBeNull();
    });

    it('is built signed out, so asking for deletion needs no sign in and no script (Apple reviews this page)', () => {
      const html = renderToStaticMarkup(<SupportPage />).replace(/\u00a0|&nbsp;|&#160;/g, ' ');
      expect(html).toContain('Sign in first');
      expect(html).toContain('Signed out?');
      expect(html).toContain('from your registered address and we will delete it and confirm when it is done.');
      expect(html).toContain('href="mailto:support@vivacityai.com.au"');
      expect(html).not.toContain('href="/account/data"');
    });

    it('on Solo, built with no accounts: the row goes to Data and privacy, never to a sign in it does not have', async () => {
      browser.accounts = false;
      const { container } = render(<SupportPage />);
      const card = screen.getByRole('region', { name: 'Your data and the legal pages' });
      const row = within(card).getByRole('link', { name: /^Delete your data/ });
      expect([row.textContent, row.getAttribute('href')]).toEqual(['Delete your dataAccount, Data and privacy', '/account/data']);
      // Its lines speak of an account and an email from its address, which Solo has none of.
      expect(notice()).toBeNull();
      expect(container.querySelector('a[href^="/auth"]')).toBeNull();
    });

    it('on Solo the built HTML is already right, before any script', () => {
      browser.accounts = false;
      const html = renderToStaticMarkup(<SupportPage />);
      expect(html).toContain('href="/account/data"');
      expect(html).not.toContain('Sign in first');
      expect(html).not.toContain('Signed out?');
      expect(html).not.toContain('href="/auth/login"');
    });
  });
});
