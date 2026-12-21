// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { TELEGRAM_OFFER_KEY, TelegramOffer } from '@/components/simple/TelegramOffer';
import type { AlertStatusWord } from '@/lib/alert-status';

vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe('Get Lyra on Telegram on Home', () => {
  it('offers the existing connect page with the primary button', () => {
    render(<TelegramOffer connected={false} />);
    const connect = screen.getByRole('link', { name: 'Connect Telegram' });
    expect(connect.getAttribute('href')).toBe('/account/notifications');
    expect(connect.className).toContain('lyra-brand-gradient');
    expect(screen.getByText('Free.')).toBeTruthy();
    expect(screen.getByText('Two taps in Telegram.')).toBeTruthy();
  });

  it('shows the Updates example and can defer the gradient to another primary action', () => {
    render(<TelegramOffer connected={false} preview={<p>Example message</p>} primary={false} />);
    expect(screen.getByText('Example message')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Connect Telegram' }).className).not.toMatch(/gradient/);
  });

  it('offers no connection before the channel is known', () => {
    render(<TelegramOffer connected={null} />);
    expect(screen.queryByRole('link', { name: 'Connect Telegram' })).toBeNull();
  });

  it('the X hides it, and it stays hidden on this device', () => {
    const { unmount } = render(<TelegramOffer connected={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Close: Get Lyra on Telegram' }));
    expect(screen.queryByText('Get Lyra on Telegram')).toBeNull();
    expect(window.localStorage.getItem(TELEGRAM_OFFER_KEY)).toBe('1');
    unmount();
    render(<TelegramOffer connected={false} />);
    expect(screen.queryByText('Get Lyra on Telegram')).toBeNull();
  });

  it('shows only confirmed preferences on Home and links to Manage without promising a send time', () => {
    render(<TelegramOffer connected summary={{ instant: true, daily: true, weekly: false, muted: true }} />);
    const card = screen.getByRole('region', { name: 'Telegram is on' });
    expect(screen.getByText('Messages are muted')).toBeTruthy();
    // home.html's rows, in its order: the name, one line on what or when, and the value.
    const rows = within(card).getAllByRole('listitem');
    const parts = (row: HTMLElement) => [...row.firstElementChild!.children, row.lastElementChild!].map((part) => part.textContent);
    expect(rows.slice(0, 3).map(parts)).toEqual([
      ['Alerts on your names', 'Your levels and holdings', 'On'],
      ['Daily summary', 'Tuesday to Saturday mornings', 'On'],
      ['Weekly review', 'Saturday morning', 'Off'],
    ]);
    expect(rows.slice(3).map((row) => row.textContent)).toEqual(['Manage']);
    expect(screen.getByRole('link', { name: 'Manage' }).getAttribute('href')).toBe('/account/notifications');
    expect(screen.queryByText('Connect Telegram')).toBeNull();
    expect(screen.queryByText(/Next summary/)).toBeNull();
    // No clock time anywhere on the card: the send moves with daylight saving.
    expect(card.textContent).not.toMatch(/\d\s*(am|pm)|\d:\d\d/i);
  });

  it("gives the header's word for the alerts, without saying Alerts twice", () => {
    const summary = { instant: true, daily: true, weekly: true, muted: false };
    const value = (alerts?: AlertStatusWord) => {
      const { container, unmount } = render(<TelegramOffer connected summary={{ ...summary, alerts }} />);
      const text = container.querySelector('li')!.lastElementChild!.textContent;
      unmount();
      return text;
    };
    expect([value('Alerts on'), value('Alerts off'), value('Briefs only'), value('Not set'), value()]).toEqual(['On', 'Off', 'Briefs only', 'Not set', 'On']);
  });

  it('hides the offer for a reader already connected', () => {
    render(<TelegramOffer connected />);
    expect(screen.queryByText('Get Lyra on Telegram')).toBeNull();
  });
});
