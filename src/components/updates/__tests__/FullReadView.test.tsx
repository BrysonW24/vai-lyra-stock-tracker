// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FullReadView } from '@/components/updates/FullReadView';
import type { FullSection } from '@/lib/circle/full-read';

afterEach(cleanup);

const market: FullSection[] = [
  { id: 'new', title: 'New today', rows: [{ kind: 'story', title: 'Chip equipment makers win relief', meta: 'Example Wire · Mon 21 Dec', url: 'https://news.example.test/chips' }], more: { label: 'All news', href: '/intelligence' } },
  { id: 'australia', title: 'How Australia compares', rows: [{ kind: 'line', name: '1. Nikkei 225', value: '+4.1%', tone: 'up' }] },
];
const mine: FullSection[] = [{ id: 'your-names', title: 'Your names', rows: [{ kind: 'company', symbol: 'KSTL', company: 'Kestrel Micro', value: '+4.0%', tone: 'up', note: 'Score 70 to 81' }] }];
const readAt = '2026-12-20T21:04:00Z';
const titles = () => screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent);

describe('the Full read page', () => {
  it('puts the reader’s own names after the day’s news and before what the message leaves out', () => {
    render(<FullReadView market={market} boardRead yours={{ kind: 'account', sections: mine }} readAt={readAt} />);
    expect(titles()).toEqual(['New today', 'Your names', 'How Australia compares']);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByRole('link', { name: /KSTL/ }).getAttribute('href')).toBe('/tickers/KSTL');
    expect(screen.getByRole('link', { name: /Change or stop the Telegram reads/ }).getAttribute('href')).toBe('/account/notifications');
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
  });

  it('opens a story on its own site, and the rest of the news in Lyra', () => {
    render(<FullReadView market={market} boardRead yours={{ kind: 'signed-out' }} readAt={readAt} />);
    const news = within(screen.getByRole('region', { name: 'New today' }));
    const story = news.getByRole('link', { name: /Chip equipment makers win relief/ });
    expect([story.getAttribute('href'), story.getAttribute('target'), story.getAttribute('rel')]).toEqual(['https://news.example.test/chips', '_blank', 'noopener noreferrer']);
    expect(news.getByRole('link', { name: /All news/ }).getAttribute('href')).toBe('/intelligence');
  });

  it('asks someone signed out to sign in, and shows them no settings', () => {
    render(<FullReadView market={market} boardRead yours={{ kind: 'signed-out' }} readAt={readAt} />);
    expect(screen.getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/auth/login');
    expect(screen.queryByRole('link', { name: /Telegram reads/ })).toBeNull();
  });

  it('sends a Solo reader to the pages that hold their names, with nothing about signing in', () => {
    render(<FullReadView market={market} boardRead yours={{ kind: 'device' }} readAt={readAt} />);
    const device = within(screen.getByRole('region', { name: 'Yours on this device' }));
    expect(device.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/portfolio', '/watchlist', '/radar']);
    expect(screen.queryByText(/sign in/i)).toBeNull();
  });

  it('says when it was read in Sydney time, and says so when the world board could not be read', () => {
    // Without the board the news and the calendar are still there, so an empty page is not the sign of it.
    const { container } = render(<FullReadView market={market.slice(0, 1)} boardRead={false} yours={{ kind: 'account', sections: mine }} readAt={readAt} />);
    expect(container.textContent).toContain('read 8:04am Sydney time');
    expect(screen.getByRole('status').textContent?.replace(/\u00a0/g, ' ')).toContain('World markets could not be read just now.');
    expect(titles()).toEqual(['New today', 'Your names']);
  });
});
