import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TickerDetail } from '@/components/TickerDetail';
import { demoDashboardData } from '@/lib/demo-data';

const signal = demoDashboardData.signals[0];
const intel = { news: [], newsSource: 'sample' as const, events: [], eventsSource: 'sample' as const, pageMode: 'supabase' as const };
const html = renderToStaticMarkup(
  <TickerDetail
    signal={signal}
    intel={intel}
    chart={<div data-testid="chart-slot">CHART</div>}
    book={<div data-testid="book-slot">YOUR BOOK</div>}
  />,
);
const at = (needle: string) => html.indexOf(needle);

describe('ticker page is beginner-first', () => {
  it('shows the reading, chart and reader’s book before the longer research detail', () => {
    // The render (mockups/ticker.html) runs the price, the buttons, the score and your book to the source line.
    // The month chart sits just below the source line until the render's own chart is built (Lyra-comms ruling,
    // 15 Dec 2026), still before the longer research detail. The score in words moved into More detail.
    expect(at('ticker-plain-read')).toBeGreaterThan(-1);
    expect(at('ticker-score')).toBeGreaterThan(-1);
    expect(at('Price')).toBeLessThan(at('chart-slot'));
    expect(at('ticker-more')).toBeLessThan(at('ticker-plain-read'));
    expect(at('Price')).toBeLessThan(at('ticker-score'));
    expect(at('ticker-score')).toBeLessThan(at('book-slot'));
    expect(at('book-slot')).toBeLessThan(at('ticker-source'));
    expect(at('ticker-source')).toBeLessThan(at('chart-slot'));
    expect(at('chart-slot')).toBeLessThan(at('Setup read'));
    expect(at('chart-slot')).toBeLessThan(at('ticker-more'));
    expect(at('book-slot')).toBeLessThan(at('Setup read'));
    expect(at('book-slot')).toBeLessThan(at('ticker-more'));
  });

  it('keeps what a beginner needs to avoid a mistake in front: missing confirmation and risk notes', () => {
    const more = at('ticker-more');
    expect(at('Missing confirmation')).toBeLessThan(more);
    expect(at('Risk notes')).toBeLessThan(more);
    expect(at('Past similar setups')).toBeLessThan(more);
  });

  it('puts the indicator detail behind a native, keyboard-reachable disclosure that still holds every number', () => {
    const more = html.slice(at('ticker-more'));
    expect(html).toMatch(/<details[^>]*data-testid="ticker-more"/);
    expect(more).toMatch(/<summary[^>]*><span>More detail/);
    expect(more).toMatch(/Since (last scan|the previous day)/);
    for (const label of ['MACD Hist', 'Volume ratio', '200MA']) expect(more).toContain(label);
  });

  it('labels the low distance by the bars that produced it inside More detail', () => {
    const detail = (scoredOn: 'daily' | undefined) => {
      const out = renderToStaticMarkup(<TickerDetail signal={{ ...signal, scoredOn, sample: undefined }} intel={intel} />);
      return out.slice(out.indexOf('ticker-more'));
    };
    expect(detail('daily')).toContain('60D low distance');
    expect(detail('daily')).not.toContain('60-bar low distance');
    expect(detail(undefined)).toContain('60-bar low distance');
    expect(detail(undefined)).not.toContain('60D low distance');
  });

  it('shows an arrow on the More detail summary, so it is clear that it opens', () => {
    const summary = html.slice(at('ticker-more')).match(/<summary[\s\S]*?<\/summary>/)?.[0] ?? '';
    expect(summary).toContain('<svg');
    expect(summary).toContain('aria-hidden="true"');
  });

  it('places the score in its band, so a low score cannot be read as a high one', () => {
    const read = (status: typeof signal.status, score: number) => {
      const out = renderToStaticMarkup(<TickerDetail signal={{ ...signal, status, score }} intel={intel} />);
      return out.match(/data-testid="ticker-plain-read"[^>]*>([\s\S]*?)<\/p>/)?.[1].replace(/<!-- -->/g, '') ?? '';
    };
    expect(read('no_signal', 12)).toContain('Score 12 out of 100, below the watchlist band, so Lyra reads no setup here.');
    expect(read('strong_setup', 82)).toContain('Score 82 out of 100, in the strong setup band, the top of the scale.');
    expect(read('watchlist_setup', 64)).toContain('in the watchlist band');
    expect(read('no_signal', 12)).not.toContain('strong setup band');
    expect(read('no_signal', 12)).toContain('research, not a call to buy or sell');
  });

  it('shows the band on the score card as the tag the engine decided, with the strong line under it', () => {
    // The render's score card: the score, the band the engine decided as a tag, and the strong line under it.
    const card = (status: typeof signal.status, score: number) => {
      const out = renderToStaticMarkup(<TickerDetail signal={{ ...signal, status, score, sample: undefined }} intel={intel} />);
      return out.match(/data-testid="ticker-score"[^>]*>([\s\S]*?)<\/section>/)?.[1] ?? '';
    };
    expect(card('no_signal', 12)).toMatch(/>12<\/span>/);
    expect(card('no_signal', 12)).toContain('Strong setups start at 75');
    expect(card('no_signal', 12)).not.toMatch(/>(Strong|Watch)</);
    expect(card('strong_setup', 82)).toContain('>Strong<');
    expect(card('watchlist_setup', 64)).toContain('>Watch<');
    expect(html).toContain('Research,\u00a0not\u00a0advice');
  });
});
