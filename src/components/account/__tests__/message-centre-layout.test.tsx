// @vitest-environment jsdom
/**
 * Messages as account-messages.html draws it: rows straight in each day's list with the reason as a
 * tag, the kit's empty state and trouble notice, and one "Why you get a message" link. Every message,
 * why line, setting link and button is still there.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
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

const message = (id: string, why: string) => ({ id, at: '2026-12-07T09:00:00Z', title: `Message ${id}`, body: 'b', why, detail: null, outcome: 'sent', channels: ['telegram'], opened: false });

describe('Messages layout', () => {
  it('puts each message straight in its day list, with the reason as a tag', async () => {
    accounts();
    const messages = [message('a', 'schedule - your daily summary'), message('b', 'rule - a price move in a name you hold'), message('c', 'you asked for a test message'), message('d', 'a Lyra alert')];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages })));
    const { container } = render(<MessageCentre />);
    await screen.findByText('Message a');
    expect(container.querySelector('ul ul')).toBeNull();
    const tags = ['a', 'b', 'c', 'd'].map((id) => screen.getByText(`Message ${id}`).closest('summary')?.querySelector('.rounded-full')?.textContent ?? null);
    // A type centre.ts does not know reads "a Lyra alert": a real alert, so it is never called a test.
    expect(tags).toEqual(['On a schedule', 'From a rule', 'Test', null]);
    expect(screen.getByText('Why: schedule - your daily summary.')).toBeTruthy();
  });

  it('keeps the setting links, the two footnotes one to a line, and the why link', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages: [message('a', 'rule - a theme alert')] })));
    render(<MessageCentre />);
    const settings = await screen.findByRole('region', { name: 'Message settings' });
    expect(within(settings).getByRole('link', { name: 'Change what Lyra sends' }).getAttribute('href')).toBe('/account/notifications');
    expect(within(settings).getByRole('link', { name: 'Quiet hours' }).getAttribute('href')).toBe('/account/schedule');
    expect(screen.getByText('Last 100 account messages.').tagName).toBe('P');
    expect(screen.getByText('Direct Telegram deliveries stay in your chat.').tagName).toBe('P');
    expect(screen.getByRole('link', { name: 'Why you get a message' }).getAttribute('href')).toBe('/account/how-it-works#what-gets-sent');
  });

  it('offers Try again on a failed read', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response('{"ok":false}', { status: 500 }));
    render(<MessageCentre />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('on Solo: the empty state keeps its line and its way to Telegram', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<MessageCentre />);
    expect(await screen.findByText('This device has no account inbox.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Explore Telegram' }).getAttribute('href')).toBe('/telegram');
  });
});
