// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import PrivacyPage from '../page';

// Back goes to the last Lyra page, else /welcome (PageHeader backFallback), so the page reads the router.
vi.mock('next/navigation', () => ({ useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));

afterEach(cleanup);

describe('the privacy page', () => {
  it('lists the notes a person can write about holdings and trades', () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/your plan for a holding \(reason, price level, review date\) and your reason for a trade/)).toBeTruthy();
  });
});

describe('the privacy page says what the code does (rows 307, 318, 328, 338)', () => {
  const page = () => {
    const { container } = render(<PrivacyPage />);
    return container.textContent ?? '';
  };

  it('row 307: analytics name the kind of page, time on it and two menu buttons, and no share; the alert-link open is disclosed', () => {
    const text = page();
    expect(text).toContain('the kind of page that was opened, such as a stock\'s page but not which stock');
    expect(text).toContain('each time Ask or Explore is opened from the menu');
    expect(text).toContain("Counts never carry a share's name, a page's full address, or what a button or row says");
    expect(text).not.toContain('A page address or label can name a share');
    expect(text).toContain('it receives the address of each page you ask for, which can name a share');
    expect(text).toContain('Error reports (via Sentry): when something breaks');
    expect(text).not.toContain('page views and interaction counts');
    expect(text).toContain('When you open the link in an alert, Lyra notes that you did');
  });

  it('row 318: the held tickers go in batches, and a signal or trade sends its one ticker', () => {
    const text = page();
    expect(text).toContain('sends our server the tickers you hold, up to 30 per request');
    expect(text).toContain('Opening a signal, or a trade in your journal, sends that one ticker the same way');
    expect(text).not.toContain('by ticker only');
  });

  it('row 328: /forget deletes the ratings and written replies with the ended sign-up', () => {
    expect(page()).toContain('deletes the ended sign-up, with any ratings and written replies filed under it');
  });

  it('row 338: a reply is hidden from members, not from the people who run Lyra', () => {
    const text = page();
    expect(text).toContain('other members never see the answer');
    expect(text).toContain('The people who run Lyra can read them, to run the service');
    expect(text).not.toContain('only you see the answer');
  });
});
