import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AsOfMark } from '@/components/tickers/AsOfMark';

describe('AsOfMark', () => {
  it('says "as of Wed 9 Dec" beside a finished-day score while the session is open', () => {
    const html = renderToStaticMarkup(<AsOfMark open scoredThrough="2026-12-09" />);
    expect(html).toContain('as of Wed 9 Dec');
    expect(html).toContain('text-[12px]');
    expect(html).not.toContain('text-[11px]');
  });

  it('still marks the score when the day could not be read, and is absent when the session is closed', () => {
    expect(renderToStaticMarkup(<AsOfMark open scoredThrough={null} />)).toContain('as of the last full day');
    expect(renderToStaticMarkup(<AsOfMark open={false} scoredThrough="2026-12-09" />)).toBe('');
    expect(renderToStaticMarkup(<AsOfMark scoredThrough="2026-12-09" />)).toBe('');
  });
});
