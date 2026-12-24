// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { MessageCentre } from '../MessageCentre';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const accounts = () => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://example.supabase.co');
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', 'test-anon-key');
};

describe('the message centre', () => {
  it('shows each message with why it came', async () => {
    accounts();
    const message = { id: 'a', at: '2026-12-07T09:00:00Z', title: 'Daily summary', body: 'b', why: 'schedule - your daily summary', detail: null, outcome: 'sent', channels: ['telegram'], opened: false };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages: [message] })));
    render(<MessageCentre />);
    expect(await screen.findByText('Why: schedule - your daily summary.')).toBeTruthy();
    // The row says the time and the channel, as drawn; how it went sits in the opened row.
    const row = screen.getByText('Daily summary').closest('summary') as HTMLElement;
    expect(row.querySelector('time')?.parentElement?.textContent).toMatch(/^\d{1,2}:\d{2}\s?[ap]m, Telegram$/i);
    expect(screen.getByText('Sent by Telegram.')).toBeTruthy();
  });

  it('says data unavailable on a failed read, not that there are no messages', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response('{"ok":false}', { status: 500 }));
    render(<MessageCentre />);
    expect(await screen.findByText('Messages: data unavailable')).toBeTruthy();
    expect(screen.queryByText('No messages yet')).toBeNull();
  });

  it('is honest in Solo', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<MessageCentre />);
    expect(await screen.findByText('No messages yet')).toBeTruthy();
    expect(screen.queryByText(/Sign in/)).toBeNull();
  });

  it('says held or not delivered on the row, and how it went in full once opened', async () => {
    accounts();
    const base = { body: 'b', why: 'rule - a theme alert', detail: null, opened: false, at: '2026-12-07T09:00:00Z' };
    const messages = [
      { ...base, id: 'w', title: 'Held one', outcome: 'waiting', channels: [] },
      { ...base, id: 'f', title: 'Failed one', outcome: 'failed', channels: ['telegram'] },
      { ...base, id: 'u', title: 'Unsure one', outcome: 'unconfirmed', doubt: 'no_answer', channels: ['telegram'] },
      { ...base, id: 'o', title: 'Opened one', outcome: 'sent', channels: ['telegram', 'slack'], opened: true },
    ];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages })));
    render(<MessageCentre />);
    const line = (title: string) => screen.getByText(title).closest('summary')?.querySelector('time')?.parentElement?.textContent ?? '';
    await screen.findByText('Held one');
    expect(line('Held one')).toMatch(/m, held$/);
    expect(line('Failed one')).toMatch(/m \u00b7 Could not be delivered by Telegram$/);
    expect(line('Unsure one')).toMatch(/m \u00b7 May not have arrived on Telegram$/);
    expect(line('Opened one')).toMatch(/m, Telegram, Slack$/);
    expect(screen.getByText('Not sent yet - waiting for quiet hours or your hourly limit.')).toBeTruthy();
    expect(screen.getByText('Sent by Telegram, Slack - opened.')).toBeTruthy();
    // Only the row Telegram refused offers the way to connect again.
    const row = (title: string) => screen.getByText(title).closest('li') as HTMLElement;
    expect(row('Failed one').querySelector('a[href="/telegram"]')?.textContent).toBe('Reconnect Telegram');
    expect(row('Held one').querySelector('a[href="/telegram"]')).toBeNull();
    expect(row('Opened one').querySelector('a[href="/telegram"]')).toBeNull();
    expect(row('Failed one').querySelector('a[href="/account/schedule"]')).toBeTruthy();
  });

  it('tags a level the reader set as theirs', async () => {
    accounts();
    const message = { id: 'l', at: '2026-12-07T09:00:00Z', title: 'AMD crossed $150', body: 'b', why: 'rule - a price crossed a level you set', detail: null, outcome: 'sent', channels: ['telegram'], opened: false };
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages: [message] })));
    render(<MessageCentre />);
    const row = (await screen.findByText('AMD crossed $150')).closest('summary') as HTMLElement;
    expect(row.textContent).toMatch(/Your level$/);
  });

  it('opens a send in doubt to what the doubt is, that it was not sent again, and the way to reconnect', async () => {
    accounts();
    const base = { body: 'b', why: 'schedule - your morning and evening read', detail: null, opened: false, at: '2026-12-07T09:00:00Z', channels: ['telegram'] };
    const messages = [
      { ...base, id: 'u', title: 'Unsure one', outcome: 'unconfirmed', doubt: 'no_answer', notSentAgain: true },
      { ...base, id: 'n', title: 'Old one', outcome: 'unconfirmed', doubt: 'no_reason' },
    ];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages })));
    render(<MessageCentre />);
    const row = (title: string) => screen.getByText(title).closest('li') as HTMLElement;
    await screen.findByText('Unsure one');
    expect(row('Unsure one').textContent).toContain('May not have arrived: Telegram did not answer in time.');
    expect(row('Unsure one').textContent).toContain('It was not sent again.');
    expect(row('Unsure one').querySelector('a[href="/telegram"]')?.textContent).toBe('Reconnect Telegram');
    expect(row('Old one').querySelector('time')?.parentElement?.textContent).toMatch(/m \u00b7 No record that it arrived$/);
    // Nothing is claimed about another try unless the record settles it.
    expect(row('Old one').textContent).not.toContain('It was not sent again.');
  });
});
