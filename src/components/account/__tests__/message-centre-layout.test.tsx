// @vitest-environment jsdom
/**
 * Messages as account-messages.html draws it: rows straight in each day's list with the reason as a
 * tag, the kit's empty state with the one button, and one "Why you get a message" link. Every message,
 * why line and setting link is still there: the links sit in the opened row.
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
    const messages = [message('a', 'schedule - your daily summary'), message('b', 'rule - a price move in a name you hold'), message('c', 'you asked for a test message'), message('d', 'a Lyra alert'), message('e', 'rule - a price move on a name you watch'), message('f', 'rule - a theme alert')];
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages })));
    const { container } = render(<MessageCentre />);
    await screen.findByText('Message a');
    expect(container.querySelector('ul ul')).toBeNull();
    const tags = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => screen.getByText(`Message ${id}`).closest('summary')?.querySelector('.rounded-full')?.textContent ?? null);
    // A type centre.ts does not know reads "a Lyra alert": a real alert, so it is never called a test.
    expect(tags).toEqual(['Scheduled', 'You hold it', 'Test', null, 'You watch it', 'Your alerts']);
    // As drawn, the row ends at its tag: no arrow and no channel logo.
    expect(container.querySelector('summary svg')).toBeNull();
    expect(screen.getByText('Why: schedule - your daily summary.')).toBeTruthy();
  });

  it('keeps the setting links in the opened row, and ends on one source line with the why link', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: true, messages: [message('a', 'rule - a theme alert')] })));
    render(<MessageCentre />);
    const opened = (await screen.findByText('Message a')).closest('details') as HTMLElement;
    expect(within(opened).getByRole('link', { name: 'Change what Lyra sends' }).getAttribute('href')).toBe('/account/notifications');
    expect(within(opened).getByRole('link', { name: 'Quiet hours' }).getAttribute('href')).toBe('/account/schedule');
    expect(screen.queryByRole('region', { name: 'Message settings' })).toBeNull();
    const why = screen.getByRole('link', { name: 'Why you get a message' });
    expect(why.getAttribute('href')).toBe('/account/how-it-works#what-gets-sent');
    expect(why.parentElement?.textContent).toBe('Last 100 account messages. Why you get a message');
    // The two notes on what is not listed moved behind that link.
    expect(screen.queryByText(/Direct Telegram deliveries/)).toBeNull();
  });

  it('offers Try again on a failed read', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response('{"ok":false}', { status: 500 }));
    render(<MessageCentre />);
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it.each([['Solo', false, 200], ['signed out', true, 401], ['signed in', true, 200]] as const)('empty, %s: one line, the one gradient button and the why link', async (_name, withAccounts, status) => {
    if (withAccounts) accounts();
    else {
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
      vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    }
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify(status === 200 ? { ok: true, messages: [] } : { ok: false }), { status }));
    const { container } = render(<MessageCentre />);
    const line = await screen.findByText('No messages yet');
    expect(line.parentElement?.textContent).toBe('No messages yet');
    const links = screen.getAllByRole('link').filter((link) => link.getAttribute('href') !== '/account');
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Turn on alerts', '/account/notifications'],
      ['Why you get a message', '/account/how-it-works#what-gets-sent'],
    ]);
    expect(links[0].className).toContain('lyra-brand-gradient');
    expect([...container.querySelectorAll('a, button')].filter((el) => el.className.includes('lyra-brand-gradient'))).toHaveLength(1);
    expect(screen.queryByRole('button')).toBeNull();
  });
});
