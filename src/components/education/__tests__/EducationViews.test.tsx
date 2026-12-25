// @vitest-environment jsdom
/** The Academy opens at the right place, and claims a live example only when the scan holds one. */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EducationHub, TopicView } from '@/components/education/EducationHub';
import { EducationCarousel } from '@/components/education/EducationCarousel';
import { LearningPath } from '@/components/education/LearningPath';
import { LyraGlossary } from '@/components/education/LyraGlossary';
import { GLOSSARY, GLOSSARY_TERM_COUNT } from '@/lib/glossary';
import { demoDashboardData } from '@/lib/demo-data';
import { EDUCATION_MODULES, getModule, liveExampleFor, topicExample } from '@/lib/education';
import { saveOnboardingSummary } from '@/lib/onboarding-summary';
import type { SignalRow } from '@/types/scanner';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

let query = '';
vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams(query), useRouter: () => ({ back: vi.fn(), push: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => <a href={href}>{children}</a>,
}));

beforeEach(installMemoryStorage);
afterEach(() => {
  cleanup();
  query = '';
});

const signal = (symbol: string, rsi: number): SignalRow => ({ ...demoDashboardData.signals[0], symbol, rsi });

describe('LearningPath', () => {
  it('opens at the level chosen in setup, and an idea opens one tap down', () => {
    saveOnboardingSummary({ onboarded: true, tradedBefore: 'yes', portfolioCount: 0, watchlistCount: 0, experienceLevel: 'advanced' });
    render(<LearningPath />);
    expect(screen.getByRole('button', { name: 'Advanced' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Market regimes')).toBeTruthy();

    expect(screen.queryByText('How Lyra uses it')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Market regimes/ }));
    expect(screen.getByText('How Lyra uses it')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Next: Backtest a rule' })).toBeTruthy();
  });

  it('links the walkthrough to the shared definitions and existing score thresholds', () => {
    render(<><EducationCarousel /><LyraGlossary /></>);
    const finalSlide = screen.getAllByRole('button', { name: /^Go to slide / }).at(-1)!;
    fireEvent.click(finalSlide);
    expect(screen.getByRole('link', { name: 'Open the glossary' }).getAttribute('href')).toBe('/education/glossary');
    const drawn = ['Score', 'Band', 'Level', 'Reading'].map((name) => screen.getByRole('region', { name }));
    const rows = within(screen.getByRole('region', { name: 'More terms' })).getAllByRole('listitem');
    expect(drawn.length + rows.length).toBe(GLOSSARY_TERM_COUNT);
    expect(drawn[1]!.textContent).toContain('A named range of scores: 60 or more is worth watching, 75 or more is a strong setup.');
  });

  it('marks the walkthrough dot you are on, by dot, by Next and by Back', () => {
    render(<EducationCarousel />);
    const marked = () => screen.getAllByRole('button', { name: /^Go to slide / }).filter((dot) => dot.hasAttribute('aria-current')).map((dot) => `${dot.getAttribute('aria-label')} ${dot.getAttribute('aria-current')}`);
    expect(marked()).toEqual(['Go to slide 1 step']);
    fireEvent.click(screen.getByRole('button', { name: 'Go to slide 4' }));
    expect(marked()).toEqual(['Go to slide 4 step']);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(marked()).toEqual(['Go to slide 5 step']);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(marked()).toEqual(['Go to slide 4 step']);
  });

  it('holds the new market terms, and searches them once the list is long', () => {
    render(<LyraGlossary />);
    for (const term of ['Global macro', 'Intermarket analysis', 'Money market', 'Liquidity', 'Central bank', 'Credit spread', 'Volatility', 'Positioning', 'Rate of change', 'Cyclical groups', 'Defensive groups', 'No better than usual']) {
      expect(screen.getByText(term)).toBeTruthy();
    }
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the glossary' }), { target: { value: 'liquid' } });
    const rows = within(screen.getByRole('region', { name: 'More terms' })).getAllByRole('listitem');
    expect(rows.map((row) => row.querySelector('span span')?.textContent)).toEqual(['Liquidity']);
    // A term the search did not match leaves no picture behind, and no line about pictures.
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.queryByText(/pictures are examples/)).toBeNull();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the glossary' }), { target: { value: 'a price you set' } });
    expect(screen.getByRole('region', { name: 'Level' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'More terms' })).toBeNull();
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search the glossary' }), { target: { value: 'zzzz' } });
    expect(screen.getByText(/No term matches/)).toBeTruthy();
  });

  it('puts each meaning on one line under its term: one sentence each', () => {
    render(<LyraGlossary />);
    for (const { meaning } of GLOSSARY) {
      expect(screen.getByText(meaning)).toBeTruthy();
      expect(meaning.split(/[.!?](?=\s)/).length, meaning).toBe(1);
    }
  });
});

describe('All topics', () => {
  it('lists eight topics first, Show all brings the rest, and each row opens its topic\'s page', () => {
    render(<EducationHub />);
    const rows = () => within(screen.getByRole('region', { name: 'Topics' })).getAllByRole('link');
    expect(rows().length).toBe(8);
    fireEvent.click(screen.getByRole('button', { name: `Show all ${EDUCATION_MODULES.length}` }));
    expect(rows().length).toBe(EDUCATION_MODULES.length);
    expect(screen.getByRole('link', { name: /^RSI/ }).getAttribute('href')).toBe('/education/topics/rsi');
  });

  it('draws Show all as the last row of the list, and takes it away once every topic shows', () => {
    render(<EducationHub />);
    const list = () => within(screen.getByRole('region', { name: 'Topics' })).getAllByRole('listitem');
    expect(list().length).toBe(9);
    expect(list()[8].textContent).toBe(`Show all ${EDUCATION_MODULES.length}`);
    fireEvent.click(within(list()[8]).getByRole('button', { name: `Show all ${EDUCATION_MODULES.length}` }));
    expect(list().length).toBe(EDUCATION_MODULES.length);
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull();
  });

  it('has no Show all row when a category is chosen: the whole category is listed', () => {
    render(<EducationHub />);
    fireEvent.click(screen.getByRole('button', { name: 'Technical' }));
    expect(screen.queryByRole('button', { name: /^Show all/ })).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Topics' })).getAllByRole('listitem').length).toBe(EDUCATION_MODULES.filter((m) => m.category === 'Technical').length);
  });

  it('filters by category, with the count on All', () => {
    render(<EducationHub />);
    fireEvent.click(screen.getByRole('button', { name: 'Risk' }));
    const links = within(screen.getByRole('region', { name: 'Topics' })).getAllByRole('link');
    expect(links.length).toBe(EDUCATION_MODULES.filter((m) => m.category === 'Risk').length);
    expect(screen.getByRole('button', { name: `All ${EDUCATION_MODULES.length}` })).toBeTruthy();
  });

  it('says when a search matches nothing', () => {
    render(<EducationHub />);
    fireEvent.change(screen.getByPlaceholderText('Search topics...'), { target: { value: 'zzzz' } });
    expect(screen.getByText(/No topics found matching/)).toBeTruthy();
  });
});

describe('One topic', () => {
  it('leads with the idea, then opens each block to its full text', () => {
    const rsi = getModule('rsi')!;
    render(<TopicView module={rsi} example={null} />);
    expect(screen.getByRole('heading', { level: 1, name: 'RSI' })).toBeTruthy();
    expect(screen.getByText('Technical · Relative Strength Index')).toBeTruthy();
    const about = screen.getByRole('region', { name: 'About this topic' });
    for (const name of ['Definition', 'Why it matters', 'How Lyra uses it', 'Where to see it']) expect(within(about).getByText(name)).toBeTruthy();
    expect(about.textContent).toContain(rsi.whyItMatters);
    expect(screen.getByRole('link', { name: 'Open the Radar' }).getAttribute('href')).toBe('/radar');
  });

  it('ends on the way to the Radar and the source line, with no Portfolio button', () => {
    render(<TopicView module={getModule('rsi')!} example={null} />);
    expect(screen.getByRole('link', { name: 'Open the Radar' })).toBeTruthy();
    expect(screen.queryByRole('link', { name: 'Portfolio' })).toBeNull();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/radar', '/account/how-it-works']);
  });

  it('shows no live example for a topic with no rule of its own, however many names are scanned', () => {
    const fcf = getModule('free-cash-flow')!;
    render(<TopicView module={fcf} example={liveExampleFor(fcf.id, [{ ...signal('ANY', 50), status: 'strong_setup' }])} />);
    expect(screen.queryByRole('region', { name: 'Live example' })).toBeNull();
    expect(screen.queryByText('ANY')).toBeNull();
  });

  it('points to a scanned name only when it fits the topic, and says so when none does', () => {
    const rsi = getModule('rsi')!;
    const { unmount } = render(<TopicView module={rsi} example={liveExampleFor('rsi', [signal('HOT', 70)])} />);
    expect(within(screen.getByRole('region', { name: 'Live example' })).getByText('No live example right now')).toBeTruthy();
    unmount();
    render(<TopicView module={rsi} example={liveExampleFor('rsi', [signal('HOT', 70), signal('LOW', 30)])} />);
    expect(screen.getByRole('link', { name: /LOW/ }).getAttribute('href')).toBe('/tickers/LOW');
    expect(screen.queryByText('HOT')).toBeNull();
    expect(screen.queryByText('Sample')).toBeNull();
  });

  it('gives each figure of a live example its own time and source, and names no source for a sample', () => {
    const low = { ...signal('LOW', 30), scoredDay: '2026-12-11', priceDay: '2026-12-14', priceFinal: false };
    const shown = (example: typeof low, sample = false) => {
      const { unmount } = render(<TopicView module={getModule('rsi')!} example={liveExampleFor('rsi', [example])} sample={sample} />);
      const words = screen.getByRole('region', { name: 'Live example' }).textContent!.replace(/\u00a0/g, ' ');
      unmount();
      return words;
    };
    // The RSI is the scored close's; the price is a newer, still moving bar, and says so.
    expect(shown(low)).toContain('RSI at the Fri 11 Dec close.');
    expect(shown(low)).toContain('Price during the Mon 14 Dec session.');
    expect(shown(low)).toContain('Source: Yahoo Finance prices.');
    expect(shown({ ...low, priceFinal: true })).toContain('Price at the Mon 14 Dec close.');
    expect(shown({ ...low, priceDay: undefined } as unknown as typeof low)).toContain('Price day not known.');
    expect(shown(low, true)).not.toContain('Yahoo');
    expect(shown(low, true)).not.toContain('close');
  });

  it('leaves the RSI figure out when the row has no scored day to name, and still names the price source', () => {
    const { container } = render(<TopicView module={getModule('rsi')!} example={liveExampleFor('rsi', [{ ...signal('LOW', 32.4), priceDay: '2026-12-11', priceFinal: true }])} />);
    const card = screen.getByRole('region', { name: 'Live example' });
    expect(within(card).queryByRole('img', { name: /RSI/ })).toBeNull();
    expect(card.textContent).not.toContain('RSI 32');
    expect(card.textContent).not.toContain('at the last scan');
    expect(card.textContent).toContain('Source: Yahoo Finance prices.');
    expect(container.textContent).not.toContain('undefined');
  });

  it('never picks a row that is itself a sample outside the demo tour: a row really read, or no live example', () => {
    const invented = { ...signal('FAKE', 30), sample: true };
    const read = { ...signal('LOW', 28), scoredDay: '2026-12-11' };
    expect(topicExample('rsi', [invented, read], false)?.symbol).toBe('LOW');
    expect(topicExample('rsi', [invented], false)).toBeNull();
    // The tour's scan is all samples, and shows them as such.
    expect(topicExample('rsi', [invented, read], true)?.symbol).toBe('FAKE');
    render(<TopicView module={getModule('rsi')!} example={topicExample('rsi', [invented], false)} />);
    const card = screen.getByRole('region', { name: 'Live example' });
    expect(within(card).getByText('No live example right now')).toBeTruthy();
    expect(card.textContent).not.toContain('FAKE');
    expect(within(card).queryByText('Sample')).toBeNull();
  });

  it('marks an example from the built-in sample scan as a sample', () => {
    render(<TopicView module={getModule('rsi')!} example={liveExampleFor('rsi', [signal('LOW', 30)])} sample />);
    expect(within(screen.getByRole('region', { name: 'Live example' })).getByText('Sample')).toBeTruthy();
  });

  it('gives each topic in the list an icon for its kind', () => {
    render(<EducationHub />);
    const row = screen.getByRole('link', { name: /^RSI/ });
    expect(row.querySelector('svg')).toBeTruthy();
  });

  it('leads a live example with its price and the move, and draws no score', () => {
    const low = { ...signal('LOW', 32.4), close: 412.3, priceChange1d: -1.4, score: 81, scoredDay: '2026-12-11' };
    render(<TopicView module={getModule('rsi')!} example={liveExampleFor('rsi', [low])} />);
    const card = screen.getByRole('region', { name: 'Live example' });
    const row = within(card).getByRole('link', { name: /LOW/ });
    expect(row.textContent).toContain('$412.30');
    expect(row.textContent).toContain('RSI 32');
    expect(row.textContent).not.toContain('81');
  });

  it('draws the RSI reading where it sits between 0 and 100, with both levels, and says whose it is', () => {
    const low = { ...signal('LOW', 32.4), rsiDelta: -2, scoredDay: '2026-12-11' };
    render(<TopicView module={getModule('rsi')!} example={liveExampleFor('rsi', [low])} />);
    const card = screen.getByRole('region', { name: 'Live example' });
    const picture = within(card).getByRole('img', { name: /^RSI of LOW: 32 on a line from 0 to 100, between the two levels/ });
    expect(picture.querySelector<HTMLElement>('[data-reading]')!.style.left).toBe('32.4%');
    expect([...picture.querySelectorAll<HTMLElement>('[data-level]')].map((level) => level.style.left)).toEqual(['30%', '70%']);
    expect(within(card).getByText('RSI of LOW at the Fri 11 Dec close · weakening')).toBeTruthy();
  });

  it('heads the candle closes example as made up, with no ticker, date or clock time in it', () => {
    render(<TopicView module={getModule('candle-closes')!} example={null} />);
    expect(screen.getByText('A made-up example')).toBeTruthy();
    expect(screen.getByText('No real share, day or price: the figures are invented to show the idea.')).toBeTruthy();
    const words = document.body.textContent!;
    for (const gone of ['SPCX', 'Real Chart', '17 Jun 2026', '00:20:14', '195.13', '204.79']) expect(words).not.toContain(gone);
    expect(words).toContain('The $204 level is made up');
  });

  it('draws a made-up reading, said to be one, when no scanned name fits RSI', () => {
    render(<TopicView module={getModule('rsi')!} example={null} />);
    const card = screen.getByRole('region', { name: 'Live example' });
    expect(within(card).getByRole('img', { name: /^A made-up RSI reading: 38/ })).toBeTruthy();
    expect(within(card).getByText('RSI, a made-up reading')).toBeTruthy();
    expect(within(card).getByText('The reading above is a sample.')).toBeTruthy();
  });

  it('draws no RSI line on a topic that is not RSI', () => {
    const macd = getModule('macd')!;
    render(<TopicView module={macd} example={null} />);
    expect(screen.queryByRole('img', { name: /RSI/ })).toBeNull();
  });
});

