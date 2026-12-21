// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MarketContextStrip } from '@/components/MarketContextStrip';
import { demoMarketContext } from '@/lib/market-context';
import { IntelligenceTicker } from '@/components/IntelligenceTicker';
import { demoIntelligenceFeed } from '@/lib/intelligence';

afterEach(cleanup);

const tokens = (element: Element | null | undefined) => (element?.className ?? '').split(/\s+/);
const LEFT_FADE = '[mask-image:linear-gradient(90deg,transparent,#000_24px,#000_88%,transparent)]';
const RIGHT_FADE = '[mask-image:linear-gradient(90deg,#000_calc(100%-24px),transparent)]';

/** Lyra-check-a's read of the Home tapes, 21 Dec. */
describe('a held Home tape', () => {
  it('turns into a still row from S&P 500: one line, scrolled by hand, every figure a tab stop, faded at the right only', () => {
    render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live' }} />);
    const still = screen.getByRole('list', { name: 'Markets figures' });
    const track = still.parentElement!.querySelector('.context-track')!.parentElement!;
    expect(tokens(still)).toContain('hidden');
    expect(tokens(track)).toContain(LEFT_FADE);

    fireEvent.click(screen.getByRole('button', { name: 'Pause the Markets tape' }));
    expect(tokens(still)).toEqual(expect.arrayContaining(['flex', 'overflow-x-auto', 'py-[8px]', 'pr-[16px]', 'gap-x-[16px]', RIGHT_FADE]));
    expect(tokens(still)).not.toContain('flex-wrap');
    expect(tokens(still)).not.toContain(LEFT_FADE);
    expect(tokens(track)).toContain('hidden');

    const figures = within(still).getAllByRole('listitem');
    expect(figures[0]!.textContent).toMatch(/^S&P 500/);
    expect(figures.map((figure) => figure.textContent?.split(' ')[0])).toEqual(['S&P', 'Nasdaq', 'Dow', 'ASX', 'Gold']);
    for (const figure of figures) {
      const link = figure.querySelector('a')!;
      expect(link.getAttribute('tabindex')).toBeNull();
      expect(link.getAttribute('aria-hidden')).toBeNull();
    }
  });

  it('sets its figures at 14px and draws a fall in the full red', () => {
    render(<MarketContextStrip data={{ ...demoMarketContext, source: 'live' }} />);
    const still = screen.getByRole('list', { name: 'Markets figures' });
    expect(tokens(still)).toContain('text-sub');
    expect(tokens(still.parentElement!.querySelector('.context-track')!.parentElement)).toContain('text-sub');
    const dow = within(still).getAllByRole('listitem').find((figure) => figure.textContent?.startsWith('Dow'))!;
    const fall = [...dow.querySelectorAll('span')].find((span) => span.textContent?.startsWith('-'))!;
    expect(tokens(fall)).toContain('text-negative');
    expect(tokens(fall)).not.toContain('text-negative-soft');
  });

  it('adds a still row of headlines only while News is held, so each headline is met once', () => {
    render(<IntelligenceTicker feed={demoIntelligenceFeed} source="sample" pageMode="demo" />);
    expect(screen.queryByRole('list', { name: 'News headlines' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Pause the News tape' }));
    const still = screen.getByRole('list', { name: 'News headlines' });
    expect(within(still).getAllByRole('listitem')).toHaveLength(demoIntelligenceFeed.length);
    expect(tokens(still)).toEqual(expect.arrayContaining(['flex', 'overflow-x-auto', RIGHT_FADE]));
    expect(tokens(still.parentElement!.querySelector('.intel-track')!.parentElement)).toContain('hidden');
  });

  it('hides the loop copy of each headline under reduced motion, so each shows once', () => {
    const { container } = render(<IntelligenceTicker feed={demoIntelligenceFeed} source="sample" pageMode="demo" />);
    const links = [...container.querySelectorAll('.intel-track a')];
    const copies = links.filter((link) => link.getAttribute('aria-hidden') === 'true');
    expect(copies).toHaveLength(demoIntelligenceFeed.length);
    for (const copy of copies) expect(tokens(copy)).toContain('motion-reduce:hidden');
    for (const link of links.filter((item) => !copies.includes(item))) expect(tokens(link)).not.toContain('motion-reduce:hidden');
  });
});
