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
    expect(screen.getByText('Sent by telegram')).toBeTruthy();
  });

  it('says data unavailable on a failed read, not that there are no messages', async () => {
    accounts();
    vi.stubGlobal('fetch', async () => new Response('{"ok":false}', { status: 500 }));
    render(<MessageCentre />);
    expect(await screen.findByText('Messages: data unavailable')).toBeTruthy();
    expect(screen.queryByText('No messages recorded yet')).toBeNull();
  });

  it('is honest in Solo', async () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY', '');
    render(<MessageCentre />);
    expect(await screen.findByText('No messages recorded yet')).toBeTruthy();
  });
});
