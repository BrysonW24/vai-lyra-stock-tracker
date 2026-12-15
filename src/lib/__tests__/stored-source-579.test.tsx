// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mapEventRow } from '@/lib/calendar-live';
import { mapIpoRow } from '@/lib/ipos-live';
import { CalendarEventDrawer } from '@/components/calendar/CalendarEventDrawer';
import { IpoDrawer } from '@/components/ipos/IpoDrawer';

vi.mock('next/link', () => ({ default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => <a href={href} {...rest}>{children}</a> }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {} }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));
afterEach(cleanup);

const EVENT = { event_id: 'e1', event_date: '2026-12-20', event_type: 'earnings', ticker: 'MSFT', title: 'MSFT earnings', importance: 'high' };
const SRC = { source_name: 'Finnhub', source_url: 'https://finnhub.io/e/1', read_at: '2026-12-10T02:00:00Z' };

describe('row 579 - the stored source link and read time reach the screens', () => {
  it('a calendar row keeps its stored origin, and older rows get none', () => {
    expect(mapEventRow({ ...EVENT, ...SRC })?.source).toEqual({ name: 'Finnhub', url: 'https://finnhub.io/e/1', readAt: '2026-12-10T02:00:00Z' });
    expect(mapEventRow(EVENT)?.source).toBeUndefined();
  });

  it('an IPO row keeps its stored origin', () => {
    const row = { symbol: 'ZZZ', company_name: 'Zed', ipo_date: '2026-12-20', ...SRC };
    expect(mapIpoRow(row)?.source?.name).toBe('Finnhub');
    expect(mapIpoRow({ symbol: 'ZZZ', company_name: 'Zed', ipo_date: '2026-12-20' })?.source).toBeUndefined();
  });

  it('the event drawer shows the Source link on live rows, never on sample rows', () => {
    const event = mapEventRow({ ...EVENT, ...SRC })!;
    const live = render(<CalendarEventDrawer event={event} signals={[]} source="live" onClose={() => {}} />);
    const a = document.querySelector('a[data-source-link="link"]');
    expect(a?.getAttribute('href')).toBe('https://finnhub.io/e/1');
    expect(document.body.textContent).toContain('Source: Finnhub');
    live.unmount();
    render(<CalendarEventDrawer event={event} signals={[]} source="sample" onClose={() => {}} />);
    expect(document.querySelector('[data-source-link]')).toBeNull();
  });

  it('the IPO drawer shows the stored Source link on live rows', () => {
    const ipo = mapIpoRow({ symbol: 'ZZZ', company_name: 'Zed', ipo_date: '2026-12-20', ...SRC })!;
    render(<IpoDrawer ipo={ipo} source="live" onClose={() => {}} />);
    expect(document.querySelector('a[data-source-link="link"]')?.getAttribute('href')).toBe('https://finnhub.io/e/1');
  });
});

describe('row 579 - live government awards', () => {
  it('a live award carries Source with the read day, an example award does not pretend to', async () => {
    const { GovAwardsView } = await import('@/components/gov/GovAwardsView');
    const base = { region: 'US' as const, kind: 'contract' as const, agency: 'DoD', recipient: 'X', tickers: [], theme: 't', amount: '$1M', date: '2026-12-01', summary: 's', why: 'w' };
    const awards = [
      { ...base, id: 'usa-lmt-1', source: { name: 'USAspending', domain: 'usaspending.gov', url: 'https://www.usaspending.gov/award/1' } },
      { ...base, id: 'us-sample', source: { name: 'SAM.gov', domain: 'sam.gov', url: 'https://sam.gov/' } },
    ];
    render(<GovAwardsView awards={awards} source="mixed" fetchedAt="2026-12-10T02:00:00Z" liveAwardCount={1} />);
    expect(screen.queryByText('SAM.gov')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /US\$1M/ }));
    const links = [...document.querySelectorAll('a[data-source-link="link"]')];
    expect(links).toHaveLength(1);
    expect(links[0].getAttribute('href')).toBe('https://www.usaspending.gov/award/1');
    expect(links[0].textContent).toContain('read');
  });
});

it('orders awards by unrounded dollars or date, then limits the results to a theme', async () => {
  const { GovAwardsView } = await import('@/components/gov/GovAwardsView');
  const awards = Array.from({ length: 5 }, (_, index) => ({
    id: `usa-${index}`, date: `2026-12-0${index + 1}`, summary: `Record ${index}`, agency: 'GSA',
    recipient: 'Example', kind: 'contract' as const, region: 'US' as const, tickers: [], why: '',
    theme: index === 1 ? 'network' : 'grid', amount: '$1M', amountUsd: 1_000_005 - index,
    source: { name: 'USAspending', domain: 'usaspending.gov', url: `https://www.usaspending.gov/award/${index}` },
  }));
  render(<GovAwardsView awards={awards} themes={{ network: 'Network', grid: 'Grid' }} readStatus="complete" />);
  const records = () => screen.getAllByRole('button', { name: /Record \d/ }).map((button) => button.textContent?.slice(0, 8));
  expect(records()).toEqual(['Record 0', 'Record 1', 'Record 2', 'Record 3']);
  fireEvent.click(screen.getByRole('button', { name: 'Show all 5' }));
  expect(records()).toHaveLength(5);
  fireEvent.click(screen.getByRole('button', { name: 'Newest' }));
  expect(records()[0]).toBe('Record 4');
  fireEvent.click(screen.getByRole('button', { name: 'Network' }));
  expect(records()).toEqual(['Record 1']);
});
