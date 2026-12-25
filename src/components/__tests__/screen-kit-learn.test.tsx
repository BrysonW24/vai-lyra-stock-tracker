// @vitest-environment jsdom
/**
 * The kit pieces for Learn home and a track (learn-home.html, Lyra-marketing's ask of 20 Dec): a row
 * with a progress bar under its second line (L1), a row ending in a tag (L2), a round number tile
 * (L3) and the Today card's journey picture (L4). With them, the bar for pages outside the app shell
 * (B1) and a Back that returns to the previous Lyra page or else to a given page (B2). Then, from
 * learn-live-trading.html: the figure's sub line (K1) and the muted tag (K2).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GraduationCap } from 'lucide-react';
import { BrandBar, HeadlineFigure, PlainRow, Tag } from '@/components/ScreenKit';
import { journeyLabel, journeyNameSpot, journeyPoints, LessonJourney } from '@/components/ScreenKitCards';
import { cameFromLyra, PageHeader } from '@/components/ScreenKitForms';

const router = { back: vi.fn(), push: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  router.back.mockReset();
  router.push.mockReset();
});

const EMOTIONS = [
  { name: 'Fear', done: true },
  { name: 'Greed', done: true },
  { name: 'Revenge trades', done: false },
  { name: 'Sitting on your hands', done: false },
  { name: 'Size so you can sleep', done: false },
];

describe('PlainRow for Learn', () => {
  it('draws the share done as an 8px round bar under the second line, which is not read out (L1)', () => {
    const { container } = render(
      <ul>
        <PlainRow name="Managing emotions" second="2 of 5 lessons" icon={GraduationCap} group="learn" progress={0.4} chevron href="/education/track/emotions" />
      </ul>,
    );
    const bar = container.querySelector('[aria-hidden].h-\\[8px\\]');
    expect(bar?.className).toContain('rounded-full');
    expect(bar?.className).toContain('bg-track');
    expect((bar?.firstElementChild as HTMLElement).style.width).toBe('40%');
    expect(screen.getByText('2 of 5 lessons').nextElementSibling).toBe(bar);
    expect(screen.getByRole('link').textContent).toBe('Managing emotions2 of 5 lessons');
  });

  it('keeps the bar between empty and full', () => {
    const { container } = render(
      <ul>
        <PlainRow name="Over" second="7 of 6 lessons" progress={1.4} />
        <PlainRow name="Under" second="0 of 5 lessons" progress={-0.2} />
      </ul>,
    );
    const fills = [...container.querySelectorAll('.bg-blue')].map((el) => (el as HTMLElement).style.width);
    expect(fills).toEqual(['100%', '0%']);
  });

  it('ends a row in a tag in place of the arrow (L2)', () => {
    render(
      <ul>
        <PlainRow name="Fear" second="Why we sell the bottom" number={1} tag={{ label: 'Done', kind: 'good' }} chevron />
        <PlainRow name="Revenge trades" second="Winning it back, fast" number={3} tag={{ label: 'Next' }} />
      </ul>,
    );
    expect(screen.getByText('Done').className).toContain('bg-positive-tint text-positive');
    expect(screen.getByText('Next').className).toContain('bg-blue-tint text-blue-info');
    expect(screen.getAllByRole('listitem')[0].querySelector('svg')).toBeNull();
  });

  it('puts the lesson number in a 36px round tile, bold 14px, with the 16px name (L3)', () => {
    const { container } = render(
      <ul>
        <PlainRow name="Sitting on your hands" second="Doing nothing is a move" number={4} chevron />
      </ul>,
    );
    const tile = screen.getByText('4');
    expect(tile.className).toContain('h-[36px] w-[36px]');
    expect(tile.className).toContain('rounded-full');
    expect(tile.className).toContain('text-[14px] font-bold');
    expect(screen.getByText('Sitting on your hands').className).toContain('text-[16px]');
    expect(container.querySelector('.min-h-\\[52px\\]')).not.toBeNull();
  });
});

describe('LessonJourney (L4)', () => {
  it('puts five lessons where learn-home.html draws them', () => {
    expect(journeyPoints(5)).toEqual([
      [30, 40],
      [160, 40],
      [281, 50],
      [160, 110],
      [40, 120],
    ]);
  });

  it('says the journey in words', () => {
    expect(journeyLabel('Managing emotions', EMOTIONS, 2)).toBe('Managing emotions: two lessons done, lesson three, Revenge trades, is next, two to come');
    expect(journeyLabel('Lyra itself', EMOTIONS.map((l) => ({ ...l, done: false })), 0)).toBe('Lyra itself: lesson one, Fear, is next, four to come');
    expect(journeyLabel('Lyra itself', EMOTIONS.map((l, i) => ({ ...l, done: i < 4 })), 4)).toBe('Lyra itself: four lessons done, lesson five, Size so you can sleep, is next, the last one');
    // Without names it still counts.
    expect(journeyLabel('Lyra itself', [{ done: true }, { done: false }], 1)).toBe('Lyra itself: one lesson done, lesson two is next, the last one');
    expect(journeyLabel('Lyra itself', EMOTIONS.map((l) => ({ ...l, done: true })), -1)).toBe('Lyra itself: all five lessons done');
  });

  it('ticks the lessons done, pulses the next one and names it beside its node', () => {
    const { container } = render(<LessonJourney track="Managing emotions" lessons={EMOTIONS} />);
    const picture = screen.getByRole('img');
    expect(picture.getAttribute('aria-label')).toBe('Managing emotions: two lessons done, lesson three, Revenge trades, is next, two to come');
    expect(container.querySelectorAll('[data-node="done"]')).toHaveLength(2);
    expect(container.querySelectorAll('[data-node="to-come"]')).toHaveLength(2);
    const current = container.querySelector('[data-node="current"]');
    expect(current?.textContent).toBe('3');
    expect(current?.querySelector('.motion-safe\\:animate-journey-pulse')).not.toBeNull();
    const name = [...container.querySelectorAll('text')].find((t) => t.textContent === '3 Revenge trades');
    expect(name?.getAttribute('x')).toBe('303');
    expect(name?.getAttribute('y')).toBe('92');
    expect(name?.getAttribute('text-anchor')).toBe('end');
  });

  it('moves only when motion is allowed, so reduced motion shows the still frame', () => {
    const { container } = render(<LessonJourney track="Managing emotions" lessons={EMOTIONS} />);
    const moving = [...container.querySelectorAll('[class*="animate-"]')];
    expect(moving).toHaveLength(2);
    for (const el of moving) expect(el.getAttribute('class')).not.toMatch(/(^|\s)animate-/);
    expect(container.querySelector('path')?.getAttribute('class')).toContain('motion-safe:[stroke-dasharray:700]');
  });

  it('has no pulse and no name once the track is done', () => {
    const { container } = render(<LessonJourney track="Lyra itself" lessons={EMOTIONS.map((l) => ({ ...l, done: true }))} />);
    expect(container.querySelector('[data-node="current"]')).toBeNull();
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Lyra itself: all five lessons done');
    expect(container.querySelector('p')).toBeNull();
  });

  it('keeps its words at 12px or more under 375, where the picture shrinks (0.82 at 320)', () => {
    const { container } = render(<LessonJourney track="Managing emotions" lessons={EMOTIONS} />);
    // The node numbers: 14 as drawn, 15 under 375 (15 x 0.82 = 12.3 at 320).
    const numbers = [...container.querySelectorAll('[data-node] text')];
    expect(numbers).toHaveLength(3);
    for (const n of numbers) expect(n.getAttribute('class')).toContain('text-[14px] font-semibold max-[374px]:text-[15px]');
    // The next lesson's name: in the picture from 375, on its own 12px line under it below 375.
    const inPicture = [...container.querySelectorAll('text')].find((t) => t.textContent === '3 Revenge trades');
    expect(inPicture?.getAttribute('class')).toContain('max-[374px]:hidden');
    const line = container.querySelector('svg + p');
    expect(line?.textContent).toBe('3 Revenge trades');
    expect(line?.className).toBe('hidden text-center text-small font-semibold text-ink-2 max-[374px]:block');
  });

  it('keeps the next name clear of the other lessons on a six-lesson track (Lyra-marketing, 21 Dec)', () => {
    const six = ['What Lyra is', 'Reading the score', 'RSI in plain words', 'MACD in plain words', 'Your watchlist', 'Your first plan'].map((name, i) => ({ name, done: i < 2 }));
    const { container } = render(<LessonJourney track="Lyra itself" lessons={six} />);
    const name = [...container.querySelectorAll('text')].find((t) => t.textContent === '3 RSI in plain words')!;
    // Where five lessons put it (beside the node, ending at 261) it began inside lesson 2's tick at (133, 51.5);
    // under its own node it is clear.
    expect([name.getAttribute('x'), name.getAttribute('y'), name.getAttribute('text-anchor')]).toEqual(['239.4', '59.7', 'middle']);
    const [tickX, tickY] = journeyPoints(6)[1];
    const left = 239.4 - (20 * 6.8) / 2;
    expect(Math.hypot(Math.max(left, Math.min(tickX, left + 20 * 6.8)) - tickX, Math.max(49.7, Math.min(tickY, 62.7)) - tickY)).toBeGreaterThanOrEqual(19);
    // Its line under the picture still shows only under 375.
    expect(container.querySelector('svg + p')?.className).toContain('max-[374px]:block');
  });

  it('keeps the five-lesson spots learn-home.html draws, and moves the name out of a crowded picture', () => {
    const five = journeyPoints(5);
    expect(journeyNameSpot(five, 2, '3 Revenge trades')).toEqual({ x: 303, y: 92, anchor: 'end' });
    expect(journeyNameSpot(five, 1, '2 Fear of missing out')).toEqual({ x: 160, y: 82, anchor: 'middle' });
    // The last of six sits between lesson 5 and the edge, where no spot is clear: the name takes the line under
    // the picture at every width, and the picture draws no name.
    const six = ['What Lyra is', 'Reading the score', 'RSI in plain words', 'MACD in plain words', 'Your watchlist', 'Your first plan'].map((name, i) => ({ name, done: i < 5 }));
    expect(journeyNameSpot(journeyPoints(6), 5, '6 Your first plan')).toBeNull();
    const { container } = render(<LessonJourney track="Lyra itself" lessons={six} />);
    expect([...container.querySelectorAll('text')].some((t) => t.textContent === '6 Your first plan')).toBe(false);
    const line = container.querySelector('svg + p');
    expect(line?.textContent).toBe('6 Your first plan');
    expect(line?.className).toBe('text-center text-small font-semibold text-ink-2');
  });

  it('treats current past the last lesson as a finished track, not a crash (Lyra-comms, 21 Dec)', () => {
    const done = EMOTIONS.map((l) => ({ ...l, done: true }));
    const { container } = render(<LessonJourney track="Lyra itself" lessons={done} current={done.length} />);
    expect(screen.getByRole('img').getAttribute('aria-label')).toBe('Lyra itself: all five lessons done');
    expect(container.querySelector('[data-node="current"]')).toBeNull();
    expect(container.querySelectorAll('[data-node="done"]')).toHaveLength(5);
    expect(container.querySelector('p')).toBeNull();
    expect(journeyLabel('Lyra itself', done, done.length)).toBe('Lyra itself: all five lessons done');
  });

  it('says the next lesson by name in the label, so a screen reader hears it at every width, and once', () => {
    const { container } = render(<LessonJourney track="Managing emotions" lessons={EMOTIONS} />);
    expect(screen.getByRole('img', { name: /lesson three, Revenge trades, is next/ })).toBeTruthy();
    // The line under the picture is for the eye under 375; the label already says it.
    expect(container.querySelector('svg + p')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('draws nothing for a track with no lessons yet', () => {
    expect(journeyPoints(0)).toEqual([]);
    expect(journeyPoints(1)).toEqual([[155, 75]]);
    const { container } = render(<LessonJourney track="Coming soon" lessons={[]} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('BrandBar (B1)', () => {
  it('is the mark and a plain Lyra in ink, 10px by 16px, with a line under it', () => {
    const { container } = render(<BrandBar />);
    const bar = container.querySelector('header');
    expect(bar?.className).toContain('px-[16px] py-[10px]');
    expect(bar?.className).toContain('border-b border-line');
    const word = screen.getByText('Lyra');
    expect(word.className).toContain('text-[16px] font-bold');
    expect(word.className).toContain('text-ink');
    expect(word.className).not.toMatch(/gradient|bg-clip-text/);
    expect(container.querySelectorAll('linearGradient')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Lyra home' }).getAttribute('href')).toBe('/');
  });

  it('is not a link where leaving would lose the reader’s place', () => {
    render(<BrandBar href={null} />);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Lyra')).toBeTruthy();
  });
});

describe('Back to the previous Lyra page, or to a given page (B2)', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/privacy');
  });

  const navigatedFrom = (first: string) =>
    vi.spyOn(window.performance, 'getEntriesByType').mockReturnValue([{ name: first }] as unknown as PerformanceEntryList);

  it('goes back when the reader moved here inside the app', () => {
    window.history.pushState(null, '', '/privacy');
    navigatedFrom('http://localhost:3000/welcome');
    render(<PageHeader title="Privacy Policy" backFallback="/welcome" />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(router.back).toHaveBeenCalledOnce();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('goes to the given page when this page was opened first in the tab, from outside Lyra', () => {
    window.history.pushState(null, '', '/privacy#cookies');
    navigatedFrom(window.location.href.split('#')[0]);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://t.me/');
    render(<PageHeader title="Privacy Policy" backFallback="/welcome" />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(router.push).toHaveBeenCalledWith('/welcome');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('does not count a change of query alone as moving inside the app', () => {
    // Onboarding's ?beat= replaces the address without adding a page, so Back must not leave Lyra.
    window.history.pushState(null, '', '/onboarding?beat=capital');
    navigatedFrom('http://localhost:3000/onboarding');
    vi.spyOn(document, 'referrer', 'get').mockReturnValue('https://t.me/');
    expect(cameFromLyra()).toBe(false);
    render(<PageHeader title="Your money" backFallback="/" />);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(router.push).toHaveBeenCalledWith('/');
    expect(router.back).not.toHaveBeenCalled();
  });

  it('counts a full load from another Lyra page as coming from Lyra', () => {
    window.history.pushState(null, '', '/privacy');
    navigatedFrom(window.location.href);
    vi.spyOn(document, 'referrer', 'get').mockReturnValue(`${window.location.origin}/support`);
    expect(cameFromLyra()).toBe(true);
  });
});

describe('Live trading pieces (learn-live-trading.html)', () => {
  it('says what the figure means under it, 16px at 600 in ink-2, untoned (K1)', () => {
    render(<HeadlineFigure label="Live trading" value="Off" sub="0 of 7 gates met" note="Example note" />);
    const sub = screen.getByText('0 of 7 gates met');
    expect(sub.className).toBe('mt-[2px] block text-body font-semibold text-ink-2');
    expect(sub.previousElementSibling?.textContent).toBe('Off');
    expect(sub.nextElementSibling?.textContent).toBe('Example note');
  });

  it('has a muted tag in the well, as the renders draw Not met, Inactive and Sample (K2)', () => {
    render(<Tag kind="muted">Not met</Tag>);
    expect(screen.getByText('Not met').className).toContain('bg-well text-ink-2');
  });
});
