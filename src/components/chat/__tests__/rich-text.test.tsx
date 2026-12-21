/** Ask's answers as drawn: a label's words carry its meaning, and the emoji beside it is only a signpost for the eye. */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { RichText } from '@/components/chat/RichText';

const html = (text: string) => renderToStaticMarkup(<RichText text={text} />);
/** What a screen reader hears. */
const heard = (text: string) => html(text).replace(/<span aria-hidden="true"[^>]*>[^<]*<\/span>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();

const MARKET = 'US markets were down.\n\n- S&P500: -0.42%\n- Nasdaq: -0.77%\n\nThese figures were read at 8:10 am on 19 Dec 2026.';

describe('an answer from Lyra', () => {
  it('hides the emoji from a screen reader and reads it the label', () => {
    expect(html(MARKET)).toContain('<p class="font-semibold"><span aria-hidden="true">\u{1F310} </span>Market</p>');
    expect(heard(MARKET)).toBe('US markets were down. Market S&P500: -0.42% Nasdaq: -0.77% These figures were read at 8:10 am on 19 Dec 2026.');
    expect(heard(MARKET)).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it('draws a short answer plain, a paragraph to a paragraph', () => {
    const out = html('HLDN has a score of 82. It is a strong setup.\n\nIt was 80 yesterday.');
    expect(out).not.toMatch(/font-semibold|\p{Extended_Pictographic}/u);
    expect(out).toContain('<p>HLDN has a score of 82. It is a strong setup.</p>');
  });

  it('puts the main point in bold, and only the read time in small text', () => {
    expect(html(MARKET)).toContain('<p class="font-semibold">US markets were down.</p>');
    expect(html(MARKET).match(/text-xs/g)).toHaveLength(1);
    expect(html(MARKET)).toMatch(/text-xs[^>]*>These figures were read at 8:10 am/);
  });
});
