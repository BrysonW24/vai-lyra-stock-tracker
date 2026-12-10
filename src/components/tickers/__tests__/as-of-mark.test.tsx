import { readFileSync } from 'node:fs';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AsOfMark } from '@/components/tickers/AsOfMark';

describe('AsOfMark', () => {
  it('says "as of Wed 9 Dec" beside a finished-day score while the session is open', () => {
    const html = renderToStaticMarkup(<AsOfMark open scoredThrough="2026-12-09" />);
    expect(html).toContain('as of Wed 9 Dec');
    expect(html).toContain('text-[11px]');
  });

  it('still marks the score when the day could not be read, and is absent when the session is closed', () => {
    expect(renderToStaticMarkup(<AsOfMark open scoredThrough={null} />)).toContain('as of the last full day');
    expect(renderToStaticMarkup(<AsOfMark open={false} scoredThrough="2026-12-09" />)).toBe('');
    expect(renderToStaticMarkup(<AsOfMark scoredThrough="2026-12-09" />)).toBe('');
  });

  it('is on Home (list and table), the watchlist (table, cards, trigger board) and the drawer, from the one component', () => {
    const uses = (file: string) => readFileSync(file, 'utf8').match(/<AsOfMark /g)?.length ?? 0;
    expect(uses('src/app/page.tsx')).toBeGreaterThanOrEqual(2);
    expect(uses('src/components/watchlist/WatchTriggers.tsx')).toBeGreaterThanOrEqual(2);
    expect(uses('src/components/WatchlistTriggerBoard.tsx')).toBeGreaterThanOrEqual(1);
    expect(uses('src/components/SignalDrawer.tsx')).toBeGreaterThanOrEqual(3);
    expect(readFileSync('src/components/SignalDrawer.tsx', 'utf8')).toContain('<SessionOpenNote open={signal.priceFinal === false}');
  });
});
