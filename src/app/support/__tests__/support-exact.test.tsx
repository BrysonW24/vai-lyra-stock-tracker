// @vitest-environment jsdom
/** /support as support.html draws it: the bar, the head, one gradient, three cards, rows that open in place. */
import { cleanup, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a>,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

import SupportPage from '@/app/support/page';

afterEach(cleanup);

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
    const { container } = render(<SupportPage />);
    const card = screen.getByRole('region', { name: 'Your data and the legal pages' });
    expect(card.querySelector('h2')).toBeNull();
    const del = row(container, 'Delete your data');
    expect(card.contains(del)).toBe(true);
    expect(del.getAttribute('name')).toBeNull();
    // The page's own name, as Account lists it and its tab says it.
    expect(del.querySelector('summary')!.textContent).toBe('Delete your dataAccount, Data and privacy');
    for (const link of Array.from(card.querySelectorAll(':scope > ul > li > a'))) {
      expect(link.className).toContain('min-h-[52px]');
      expect(link.className).not.toContain('pointer:coarse');
      expect(link.className).toContain('text-[16px]');
      expect(icons(link)).toEqual(['lucide-chevron-right']);
    }
  });

  it('keeps every word of the old deletion card under Delete your data, with the in-app delete first', () => {
    const { container } = render(<SupportPage />);
    const del = row(container, 'Delete your data');
    expect(lines(del)).toEqual([
      'Signed in, you can delete it yourself in Account, Data and privacy.',
      'If you have an account, email support@vivacityai.com.au from your registered address and we will delete it and confirm when it is done.',
      'If you have not created an account, your data is saved on your device.',
      'Removing the app removes it.',
      'Some of it is sent to our server while you use the app, such as a ticker to price it.',
      'The privacy policy says what is sent and when.',
    ]);
    expect(Array.from(del.querySelectorAll('p a')).map((a) => a.getAttribute('href'))).toEqual([
      '/account/data', 'mailto:support@vivacityai.com.au', '/privacy',
    ]);
  });
});
