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

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => {}, push: () => {} }), usePathname: () => '/tickers/NVDA', useSearchParams: () => new URLSearchParams() }));

const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));

/** Parents of every element as written (the markup is well formed), in document order. */
function written(html: string): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const stack: string[] = [];
  for (const m of html.matchAll(/<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9-]*)\b[^>]*?(\/?)>/g)) {
    if (m[0].startsWith('<!--')) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const at = stack.lastIndexOf(tag);
      if (at >= 0) stack.length = at;
      continue;
    }
    out.push([stack[stack.length - 1] ?? 'root', tag]);
    if (!VOID.has(tag) && !m[3]) stack.push(tag);
  }
  return out;
}

/** Parents of every element after a browser's parser has had its way. */
function parsed(html: string): Array<[string, string]> {
  const host = document.createElement('div');
  host.innerHTML = html;
  const out: Array<[string, string]> = [];
  const walk = (el: Element, parent: string) => {
    for (const child of Array.from(el.children)) {
      const tag = child.tagName.toLowerCase();
      out.push([parent, tag]);
      walk(child, tag);
    }
  };
  walk(host, 'root');
  return out;
}

const same = (html: string) => expect(parsed(html)).toEqual(written(html));

describe('markup the browser parses back unchanged', () => {
  it('the source badge sits in a paragraph without being re-parented', () => {
    same(renderToString(<p><SourceFavicon domain="finance.yahoo.com" sourceName="Yahoo" /> Yahoo</p>));
  });

  const signal = { ...demoDashboardData.signals[0], symbol: 'NVDA' };
  const news = demoIntelligenceFeed.slice(0, 3).map((item) => ({ ...item, tickers: ['NVDA'] }));

  it.each([
    ['live news', 'live', 'supabase'],
    ['sample news on the demo tour', 'sample', 'demo'],
    ['news unavailable', 'unavailable', 'solo'],
  ] as const)('the ticker insights panel with %s', (_name, source, mode) => {
    same(renderToString(<TickerInsightsPanel signal={signal} news={news} newsSource={source} events={[]} eventsSource={source} pageMode={mode} />));
  });

  it('the checker itself sees a div inside a p', () => {
    expect(parsed('<p><div>x</div></p>')).not.toEqual(written('<p><div>x</div></p>'));
  });
});
