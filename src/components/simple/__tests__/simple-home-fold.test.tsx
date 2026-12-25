// @vitest-environment jsdom
import type { ReactNode } from 'react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MarketStoryCard } from '@/components/market-story/MarketStoryCard';
import { demoDashboardData } from '@/lib/demo-data';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';
import { AllWidgets, HomeFrame, customiseSheet, saveLayout, section, sheetButton, type SimpleHomeProps } from './home-widgets';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
vi.mock('next/link', () => ({ default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => <a href={href} className={className}>{children}</a> }));
vi.mock('@/components/TickerLogo', () => ({ TickerLogo: () => null }));
const failures = vi.hoisted(() => ({ watch: false, story: false }));
vi.mock('@/components/simple/SimpleWatching', () => ({ SimpleWatching: () => {
  if (failures.watch) throw new Error('watch card failed');
  return <section data-testid="watch">Names you watch</section>;
} }));
vi.mock('@/components/market-story/MarketStoryCard', () => ({ MarketStoryCard: () => {
  if (failures.story) throw new Error('story card failed');
  return <section data-testid="story">story</section>;
} }));

beforeEach(() => installMemoryStorage());
afterEach(() => {
  cleanup();
  failures.watch = false;
  failures.story = false;
});

const props: SimpleHomeProps = {
  // Volume at twice its usual on every row: Ones to watch lists a name only when it has a reason to show.
  data: { ...demoDashboardData, signals: demoDashboardData.signals.map((signal) => ({ ...signal, volumeRatio: 2 })), mode: 'solo', generatedFrom: 'demo', portfolio: [], watchlist: [] },
  governmentBacked: 0,
  leadingThemes: [],
  setupStatus: { signedIn: false, profileComplete: false, hasPortfolio: false, hasWatchlist: false, hasNotifications: false },
  economySlot: <section data-testid="economy">economy</section>,
};
const story = section('market-story', <MarketStoryCard />);
const view = () => render(<HomeFrame {...props} extra={[story]} />);

/**
 * V5-027, V5-045: a new visitor's Home ends after their own names. The lower modules used to sit in
 * closed folds; since the widget Home they are widgets that are off until the reader adds them in Customise.
 */
describe('the lower modules are off the first home until added (V5-027, V5-045)', () => {
  it('isolates a failed watch or market story card and retries only that card (V5-064)', () => {
    const silence = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      failures.watch = true;
      failures.story = true;
      saveLayout(['watching', 'book', 'market-story']);
      const { container } = view();
      const watch = container.querySelector('[data-widget="watching"]') as HTMLElement;
      const market = container.querySelector('[data-widget="market-story"]') as HTMLElement;
      expect(within(watch).getByText('This part did not load.')).toBeTruthy();
      expect(within(market).getByText('This part did not load.')).toBeTruthy();
      expect(within(container).getByRole('heading', { name: 'Your portfolio' })).toBeTruthy();
      failures.watch = false;
      fireEvent.click(within(watch).getByRole('button', { name: 'Try again' }));
      expect(within(watch).getByTestId('watch')).toBeTruthy();
      expect(within(market).getByText('This part did not load.')).toBeTruthy();
    } finally {
      silence.mockRestore();
    }
  });

  it('keeps the market story, the economy, and government money and themes off Home, one tap away in Customise', () => {
    const { container } = view();
    expect(screen.queryByTestId('story')).toBeNull();
    expect(screen.queryByTestId('economy')).toBeNull();
    expect(container.textContent).not.toContain('Government money and themes');

    fireEvent.click(screen.getByRole('button', { name: /Customise/ }));
    const group = customiseSheet().querySelector('[data-widget-group="markets"]') as HTMLElement;
    expect(group.querySelector('h3')?.textContent).toBe('Markets and news');
    for (const name of ["Today's market story", "Australia's economy", 'Government money and themes']) {
      const add = sheetButton(`Add ${name}`, group);
      expect(add.className).toContain('h-11');
      expect(add.className).toContain('w-11');
    }
    fireEvent.click(sheetButton('Add Government money and themes', group));
    expect(container.querySelector('[data-widget="government"]')?.textContent).toContain('Where government money went');
    fireEvent.click(sheetButton("Add Today's market story"));
    expect(screen.getByTestId('story')).toBeTruthy();
  });

  it('draws the reader\u2019s names, the setups and coming up on arrival', () => {
    const { container } = view();
    for (const text of ['Names you watch', 'Your portfolio', 'Ones to watch', 'Coming up']) {
      expect(within(container).getByText(text)).toBeTruthy();
    }
    expect(container.textContent).not.toContain('Biggest moves in what');
  });

  it('calls Ones to watch by the same name in Customise as on its card', () => {
    view();
    fireEvent.click(screen.getByRole('button', { name: /Customise/ }));
    expect(customiseSheet().textContent).toContain('Ones to watch');
    expect(customiseSheet().textContent).not.toContain('Setups turning up');
  });

  it('shows no Biggest moves box when there is no real move to show', () => {
    const { container } = render(<AllWidgets {...props} />);
    expect(container.textContent).not.toContain('Biggest moves in what');
    expect(container.textContent).not.toContain('Example headlines');
  });
});
