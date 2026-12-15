// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { TELEGRAM_OFFER_KEY, TelegramOffer } from '@/components/simple/TelegramOffer';

vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));

beforeEach(() => installMemoryStorage());
afterEach(cleanup);

describe('Get Lyra on Telegram on Home', () => {
  it('offers the existing connect page with a quiet button', () => {
    render(<TelegramOffer connected={false} />);
    const connect = screen.getByRole('link', { name: 'Connect Telegram' });
    expect(connect.getAttribute('href')).toBe('/account/notifications');
    expect(connect.className).not.toMatch(/gradient/);
    expect(screen.getByText('Free, two taps in Telegram')).toBeTruthy();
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

  it('is not drawn for a reader already connected', () => {
    render(<TelegramOffer connected />);
    expect(screen.queryByText('Get Lyra on Telegram')).toBeNull();
  });
});
