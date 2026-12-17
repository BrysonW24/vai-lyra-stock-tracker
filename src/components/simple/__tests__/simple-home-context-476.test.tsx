// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HomeAwards } from '@/components/simple/SimpleAwards';
import { AllWidgets, type SimpleHomeProps } from './home-widgets';
import { demoDashboardData } from '@/lib/demo-data';
import { GOV_AWARDS } from '@/lib/gov-awards';
import { getThemes } from '@/lib/world-radar';

vi.mock('@/lib/use-solo-quotes', () => ({ useSoloQuotes: () => ({}) }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));

const props: SimpleHomeProps = {
  data: { ...demoDashboardData, mode: 'solo', portfolio: [], watchlist: [] },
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
  vi.unstubAllGlobals();
});

describe('Simple Home award and theme context', () => {
  it('caps the optional awards request and never treats a timeout as an empty feed', async () => {
    vi.useFakeTimers();
    const request = vi.fn((_url: string, _options: RequestInit) => new Promise<Response>(() => {}));
    vi.stubGlobal('fetch', request);
    render(<HomeAwards />);
    expect(screen.getByText('Checking USAspending')).toBeTruthy();
    await act(() => vi.advanceTimersByTimeAsync(8_000));
    expect(request.mock.calls[0][1].signal?.aborted).toBe(true);
    expect(screen.getByText('Awards did not load.')).toBeTruthy();
    expect(screen.queryByText('No award records available.')).toBeNull();
  });

  it('uses the live award and read time after the reader enables the widget', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, source: 'live', awards: [live], fetchedAt: '2026-12-10T20:00:00Z' }),
    }));
    render(<HomeAwards />);
    expect(await screen.findByText('Example recipient')).toBeTruthy();
    expect(screen.getByText(/USAspending check/)).toBeTruthy();
  });

  it('shows the real award source, currency, date, age and fetch date distinctly', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-11T00:00:00Z'));
    render(<AllWidgets {...props} awards={[live]} awardsSource="live" awardsFetchedAt="2026-12-10T20:00:00Z" />);
    expect(screen.getByText('US$70K')).toBeTruthy();
    expect(screen.getByText('USAspending', { exact: true })).toBeTruthy();
    expect(screen.getByText('4 Dec 2026').getAttribute('datetime')).toBe(live.date);
    expect(screen.getByText('7 days ago')).toBeTruthy();
    expect(screen.getByText('10 Dec 2026').getAttribute('datetime')).toBe('2026-12-10T20:00:00Z');
    expect(screen.queryByText('Example award')).toBeNull();
  });

  it('puts newer records first and labels just the known sample in a legacy mixed list', () => {
    render(<AllWidgets {...props} awards={[sample, live]} awardsSource="mixed" />);
    const realRow = screen.getByText(live.recipient).closest('li')!;
    const sampleRow = screen.getByText(sample.recipient).closest('li')!;
    expect(realRow.nextElementSibling).toBe(sampleRow);
    expect(within(sampleRow).getByText('Example award')).toBeTruthy();
    expect(within(sampleRow).queryByText(sample.source.name)).toBeNull();
    expect(within(realRow).getByText('USAspending')).toBeTruthy();
  });

  it('shows empty awards and themes without fabricated figures or a glossary trigger', () => {
    render(<AllWidgets {...props} />);
    expect(screen.getByText('No award records available.')).toBeTruthy();
    expect(screen.getByText('No themes on file.')).toBeTruthy();
    expect(screen.queryByText(/USAspending check/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'What theme stages mean' })).toBeNull();
  });

  it('retains the check date when the feed returns no awards', () => {
    render(<AllWidgets {...props} awardsFetchedAt="2026-12-11T00:00:00Z" />);
    expect(screen.getByText('No award records available.')).toBeTruthy();
    expect(screen.getByText('11 Dec 2026').getAttribute('datetime')).toBe('2026-12-11T00:00:00Z');
  });

  it('renders the actual ranking value and explains its plain-language stage', () => {
    const theme = { ...getThemes().find(({ maturity }) => maturity === 'emerging')!, momentum: 83, capitalFlow: 78 };
    render(<AllWidgets {...props} themes={[theme]} themeCount={1} />);
    expect(screen.getByText('80.5/100')).toBeTruthy();
    expect(screen.getByText('Emerging')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'What theme stages mean' }));
    expect(screen.getByText('The first signs of adoption or investment are visible.')).toBeTruthy();
  });
});
