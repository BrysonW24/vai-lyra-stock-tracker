// @vitest-environment jsdom
/**
 * The ticker page must be markup a browser parses back into the same tree. A <div> inside a <p> is
 * re-parsed (the p is closed early), so the tree no longer matches what React rendered and hydration
 * fails with React error 418 (seen on production /tickers/NVDA: the source badge was a div in a p).
 * Each case renders on the server path, parses the HTML as a browser would, and compares every
 * element's parent with the one the markup itself says.
 */
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { SourceFavicon } from '@/components/SourceFavicon';
import { TickerInsightsPanel } from '@/components/tickers/TickerInsightsPanel';
import { demoDashboardData } from '@/lib/demo-data';
import { demoIntelligenceFeed } from '@/lib/intelligence';
import { expectParsesBack, nestingDifferences } from '../../../tests/setup/markup-nesting';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/tickers/NVDA', useSearchParams: () => new URLSearchParams() }));

describe('markup the browser parses back unchanged', () => {
  it('the source badge sits in a paragraph without being re-parented', () => {
    expectParsesBack(renderToString(<p><SourceFavicon domain="finance.yahoo.com" sourceName="Yahoo" /> Yahoo</p>));
  });

  const signal = { ...demoDashboardData.signals[0], symbol: 'NVDA' };
  const news = demoIntelligenceFeed.slice(0, 3).map((item) => ({ ...item, tickers: ['NVDA'] }));

  it.each([
    ['live news', 'live', 'supabase'],
    ['sample news on the demo tour', 'sample', 'demo'],
    ['news unavailable', 'unavailable', 'solo'],
  ] as const)('the ticker insights panel with %s', (_name, source, mode) => {
    expectParsesBack(renderToString(<TickerInsightsPanel signal={signal} news={news} newsSource={source} events={[]} eventsSource={source} pageMode={mode} />));
  });

  it('the checker itself sees a div inside a p, and a row straight inside a table', () => {
    expect(nestingDifferences('<p><div>x</div></p>')).toContain('p>div written 1, parsed 0');
    expect(nestingDifferences('<table><tr><td>x</td></tr></table>')).toContain('table>tr written 1, parsed 0');
    expect(nestingDifferences('<table><tbody><tr><td>x</td></tr></tbody></table><p><span>x</span></p>')).toEqual([]);
  });

  it('an svg title or a style tag is skipped on both sides', () => {
    expectParsesBack('<p><svg><title>icon</title><path d="M0 0"></path></svg></p><style>p{}</style>');
  });

  it("React's hidden stream wrappers for late table rows are not flagged", () => {
    expect(nestingDifferences('<table><tbody><tr><td>x</td></tr></tbody></table><table hidden><tr id="S:4"><td>y</td></tr></table>')).toEqual([]);
  });
});
