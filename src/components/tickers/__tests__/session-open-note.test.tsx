import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SessionOpenNote } from '@/components/tickers/SessionOpenNote';

describe('SessionOpenNote', () => {
  it('says the score and volume are judged on the last full day, with the exchange session day', () => {
    const html = renderToStaticMarkup(<SessionOpenNote open scoredThrough="2026-12-09" />);
    expect(html).toContain('data-testid="session-open-note"');
    expect(html).toContain('Session open: score and volume judged on the last full day (Wed 9 Dec)');
  });

  it('is 12px and wraps instead of being cut at 320 (no truncate, no nowrap, long words break)', () => {
    const html = renderToStaticMarkup(<SessionOpenNote open scoredThrough="2026-12-09" />);
    expect(html).toContain("text-[12px]");
    expect(html).toContain('break-words');
    expect(html).not.toMatch(/truncate|whitespace-nowrap|overflow-hidden/);
  });

  it('is absent when the session is closed', () => {
    expect(renderToStaticMarkup(<SessionOpenNote open={false} scoredThrough={undefined} />)).toBe('');
    expect(renderToStaticMarkup(<SessionOpenNote open={false} scoredThrough="2026-12-09" />)).toBe('');
  });

  it('with the day unreadable it still labels the score instead of showing nothing', () => {
    const html = renderToStaticMarkup(<SessionOpenNote open scoredThrough={null} />);
    expect(html).toContain('Score judged on the last full day; the day could not be read');
  });
});
