// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SimpleHome, type SimpleHomeProps } from '@/components/simple/SimpleHome';
import { demoDashboardData } from '@/lib/demo-data';
import { GOV_AWARDS } from '@/lib/gov-awards';
import { getThemes } from '@/lib/world-radar';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

const props: SimpleHomeProps = {
  data: { ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [] },
  news: [],
  newsSource: 'live',
  awards: [],
  awardsSource: 'none',
  govBackedCaps: [],
  themes: [],
  themeCount: 0,
  setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false },
};

const sample = GOV_AWARDS[0];
const live = {
  ...sample,
  id: 'actual-usa-award',
  region: 'US' as const,
  recipient: 'Example recipient',
  amount: '$70K',
  date: '2026-12-04',
  source: { name: 'USAspending', domain: 'usaspending.gov', url: 'https://www.usaspending.gov/' },
};

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Simple Home award and theme context', () => {
  it('shows the real award source, currency, date, age and fetch date distinctly', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'));
    render(<SimpleHome {...props} awards={[live]} awardsSource="live" awardsFetchedAt="2026-12-10T20:00:00Z" />);
    expect(screen.getByText('US$70K')).toBeTruthy();
    expect(screen.getByText('USAspending', { exact: true })).toBeTruthy();
    expect(screen.getByText('4 Dec 2026').getAttribute('datetime')).toBe(live.date);
    expect(screen.getByText('7 days ago')).toBeTruthy();
    expect(screen.getByText('10 Dec 2026').getAttribute('datetime')).toBe('2026-12-10T20:00:00Z');
    expect(screen.queryByText('Example award')).toBeNull();
  });

  it('puts newer records first and labels just the known sample in a legacy mixed list', () => {
    render(<SimpleHome {...props} awards={[sample, live]} awardsSource="mixed" />);
    const realRow = screen.getByText(live.recipient).closest('li')!;
    const sampleRow = screen.getByText(sample.recipient).closest('li')!;
    expect(realRow.nextElementSibling).toBe(sampleRow);
    expect(within(sampleRow).getByText('Example award')).toBeTruthy();
    expect(within(sampleRow).queryByText(sample.source.name)).toBeNull();
    expect(within(realRow).getByText('USAspending')).toBeTruthy();
  });

  it('shows empty awards and themes without fabricated figures or a glossary trigger', () => {
    render(<SimpleHome {...props} />);
    expect(screen.getByText('No award records available.')).toBeTruthy();
    expect(screen.getByText('No themes on file.')).toBeTruthy();
    expect(screen.queryByText(/USAspending check/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'What theme stages mean' })).toBeNull();
  });

  it('retains the check date when the feed returns no awards', () => {
    render(<SimpleHome {...props} awardsFetchedAt="2026-12-11T00:00:00Z" />);
    expect(screen.getByText('No award records available.')).toBeTruthy();
    expect(screen.getByText('11 Dec 2026').getAttribute('datetime')).toBe('2026-12-11T00:00:00Z');
  });

  it('renders the actual ranking value and explains its plain-language stage', () => {
    const theme = { ...getThemes().find(({ maturity }) => maturity === 'emerging')!, momentum: 83, capitalFlow: 78 };
    render(<SimpleHome {...props} themes={[theme]} themeCount={1} />);
    expect(screen.getByText('80.5/100')).toBeTruthy();
    expect(screen.getByText('Emerging')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'What theme stages mean' }));
    expect(screen.getByText('The first signs of adoption or investment are visible.')).toBeTruthy();
  });
});
