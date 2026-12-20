// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { TELEGRAM_OFFER_KEY, TelegramOffer } from '@/components/simple/TelegramOffer';
import { SetupRowSlot } from '@/components/simple/SetupRowSlot';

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

  it('turns quiet beside a setup row that has a gradient button, and stays the gradient beside one that has none', async () => {
    const gradient = <a href="/portfolio" className="bg-[image:var(--lyra-brand-gradient)]">Add what you own</a>;
    const { rerender } = render(
      <>
        <SetupRowSlot>{gradient}</SetupRowSlot>
        <TelegramOffer connected={false} />
      </>,
    );
    expect(screen.getByRole('link', { name: 'Connect Telegram' }).className).not.toMatch(/gradient/);
    rerender(
      <>
        <SetupRowSlot>
          <div>Finish setting up</div>
        </SetupRowSlot>
        <TelegramOffer connected={false} />
      </>,
    );
    await waitFor(() => expect(screen.getByRole('link', { name: 'Connect Telegram' }).className).toContain('lyra-brand-gradient'));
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
    expect(screen.getByRole('heading', { name: 'Telegram is on' })).toBeTruthy();
    expect(screen.getByText('Messages are muted')).toBeTruthy();
    expect(screen.getByText('Weekly review').nextElementSibling?.textContent).toBe('Off');
    expect(screen.getByRole('link', { name: 'Manage' }).getAttribute('href')).toBe('/account/notifications');
    expect(screen.queryByText('Connect Telegram')).toBeNull();
    expect(screen.queryByText(/Next summary/)).toBeNull();
  });

  it('hides the offer for a reader already connected', () => {
    render(<TelegramOffer connected />);
    expect(screen.queryByText('Get Lyra on Telegram')).toBeNull();
  });
});
