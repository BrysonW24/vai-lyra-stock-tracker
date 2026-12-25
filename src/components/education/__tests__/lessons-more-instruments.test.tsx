// @vitest-environment jsdom
/**
 * Five more lessons (learn-lessons-new-instruments-2-v3.html): selling a call, futures and CFDs in Orders and
 * instruments, and franking and tax on a sale in a last track, Dividends and tax. Each opens a screen that exists,
 * the dated rules say when they end, and each right answer follows from the lesson's own figures.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }),
  usePathname: () => '/education',
  useSearchParams: () => new URLSearchParams(),
  useParams: () => ({}),
}));

import { LessonPlayer } from '@/components/education/LessonPlayer';
import { TRACKS, getTrack, lessonNumber, type Lesson } from '@/lib/lessons';
import { installMemoryStorage } from '../../../../tests/setup/memory-storage';

beforeEach(installMemoryStorage);
afterEach(cleanup);

const play = (trackId: string, id: string) => {
  const track = getTrack(trackId)!;
  const n = lessonNumber(trackId, id)!;
  return render(<LessonPlayer trackId={trackId} trackTitle={track.title} trackLength={track.lessons.length} n={n} lesson={track.lessons[n - 1]!} next={null} />);
};
const right = (lesson: Lesson) => {
  const question = lesson.cards.at(-1)!;
  if (question.kind !== 'question') throw new Error('a question');
  return question.answers.find((answer) => answer.value === question.right)!.label;
};
const lesson = (trackId: string, id: string) => getTrack(trackId)!.lessons.find((one) => one.id === id)!;

describe('the five newer lessons', () => {
  it('puts Dividends and tax last, two lessons, and the three instruments where the plan has them', () => {
    const last = TRACKS.at(-1)!;
    expect([last.id, last.title, last.lessons.map((one) => one.id)]).toEqual(['dividends-and-tax', 'Dividends and tax', ['dividends-and-franking', 'tax-on-a-sale']]);
    expect(lessonNumber('orders-and-instruments', 'options-selling-a-call')).toBe(lessonNumber('orders-and-instruments', 'options-a-put')! + 1);
    expect(getTrack('orders-and-instruments')!.lessons.slice(-2).map((one) => one.id)).toEqual(['futures', 'cfds']);
  });

  it.each([
    ['orders-and-instruments', 'options-selling-a-call', '/tickers/AAPL', 'Any share: see how far its price has moved'],
    ['orders-and-instruments', 'futures', '/commodities', 'Commodities: these are futures prices'],
    ['orders-and-instruments', 'cfds', '/calculators', 'Calculators: Position size'],
    ['dividends-and-tax', 'dividends-and-franking', '/calculators', 'Calculators, Dividends: type a yield'],
    ['dividends-and-tax', 'tax-on-a-sale', '/portfolio', 'Portfolio, Check a trade first: pick Selling'],
  ])('%s %s opens a screen that is there', (trackId, id, href, says) => {
    play(trackId, id);
    const row = screen.getByRole('link', { name: /Try it/ });
    expect(row.getAttribute('href')).toBe(href);
    expect(row.textContent).toContain(says);
  });

  it('says when a dated rule ends, and that Lyra is not a tax adviser', () => {
    const { container, unmount } = play('orders-and-instruments', 'cfds');
    expect(container.querySelector('[data-try-note]')!.textContent).toBe("ASIC's limit on a retail client's loss runs to 23 May 2027 unless renewed.");
    expect(container.textContent).toContain('Loss count from ASIC Report 828, January 2026; other figures made up');
    unmount();
    const sale = play('dividends-and-tax', 'tax-on-a-sale');
    expect(sale.container.querySelector('[data-try-note]')!.textContent).toBe('For an Australian resident. Covers growth up to 30 June 2027. Lyra is not a tax adviser.');
    expect(screen.getByText('For growth from 1 July 2027 the half goes, and a different rule starts.')).toBeTruthy();
    expect(screen.getByText('A registered tax agent can say what applies to you.')).toBeTruthy();
    // A threshold on a screen carries its source and the day it was read.
    expect(sale.container.textContent).toContain('the rule is from the Australian Taxation Office, "Capital gains tax reform", updated 18 Dec 2026, read 25 Dec 2026');
    sale.unmount();
    const franking = play('dividends-and-tax', 'dividends-and-franking');
    expect(franking.container.querySelector('[data-try-note]')!.textContent).toBe('For an Australian resident. Medicare levy left out. Lyra is not a tax adviser.');
    // No number of days without a source that was opened and read.
    expect(franking.container.textContent).not.toMatch(/\d+ days/);
  });

  it('answers each question from the lesson\'s own figures', () => {
    // A $50 call sold for $3 on a share not owned, with the share at $80: bought at 80, handed over at 50, 3 kept.
    expect(50 - 80 + 3).toBe(-27);
    expect(right(lesson('orders-and-instruments', 'options-selling-a-call'))).toBe('You lose $27');
    // 100 units at $50, 51, 49, 46 and 44 against a $500 deposit.
    const prices = [50, 51, 49, 46, 44];
    const left = prices.slice(1).reduce((money, price, day) => money + (price - prices[day]!) * 100, 500);
    expect(left).toBe(-100);
    expect(Math.round((1 - 44 / 50) * 100)).toBe(12);
    expect(right(lesson('orders-and-instruments', 'futures'))).toBe('You can owe more than $500');
    // A 10% fall on an A$5,000 position is A$500, half of the A$1,000 behind it.
    expect(5_000 * 0.1).toBe(1_000 / 2);
    expect(right(lesson('orders-and-instruments', 'cfds'))).toBe('A contract with the provider');
    // A$100 of profit with A$30 already paid: at 15% A$15 comes back, at 30% nothing, at 45% A$15 more.
    expect([15, 30, 45].map((rate) => rate - 30)).toEqual([-15, 0, 15]);
    expect(right(lesson('dividends-and-tax', 'dividends-and-franking'))).toBe('Some tax comes back to you');
    // Held over 12 months, half of an A$1,000 gain is left out.
    expect(right(lesson('dividends-and-tax', 'tax-on-a-sale'))).toBe('A$500');
  });
});
