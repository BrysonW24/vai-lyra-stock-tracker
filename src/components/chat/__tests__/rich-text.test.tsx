/** Ask's answers as drawn: an emoji is a signpost for the eye, and the words read the same without it. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RichText } from '@/components/chat/RichText';

const html = (text: string) => renderToStaticMarkup(<RichText text={text} />);
/** What a screen reader hears. */
const heard = (text: string) => html(text).replace(/<span aria-hidden="true"[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

describe('an answer from Lyra', () => {
  it('hides every emoji from a screen reader', () => {
    const text = 'US markets were down.\n\n- S&P500: -0.42%\n- Nasdaq: +0.77%\n\nHLDN reports earnings on Wed 23 Dec.';
    expect(html(text)).toMatch(/\p{Extended_Pictographic}/u);
    expect(heard(text)).toBe('US markets were down. S&P500: -0.42% Nasdaq: +0.77% HLDN reports earnings on Wed 23 Dec.');
  });

  it('puts the main point in bold only when something follows it', () => {
    expect(html('HLDN has a score of 82.')).not.toContain('font-semibold');
    expect(html('HLDN has a score of 82.\n\nIt is a strong setup.')).toContain('<p class="font-semibold">HLDN has a score of 82.</p>');
  });

  it('keeps a long heading in the plain weight, and draws no small text but the read time', () => {
    const out = html('Yes, CNDL is a strong setup.\n\nIt is also a prime setup because all four momentum factors are confirming:\n- RSI is 44.6\n- MACD is recovering\n\nThese figures were read at 8:10 am on 19 Dec 2026.');
    expect(out).toContain('<p>It is also a prime setup because all four momentum factors are confirming:</p>');
    expect(out.match(/text-xs/g)).toHaveLength(1);
    expect(out).toMatch(/text-xs[^>]*>These figures were read at 8:10 am/);
  });
});
