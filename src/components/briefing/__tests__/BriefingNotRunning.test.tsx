import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LatestBriefing } from '../LatestBriefing';
import { BriefingView } from '../BriefingView';

const book = { signedIn: false, symbols: [] } as unknown as Parameters<typeof LatestBriefing>[0]['book'];

describe('a briefing that has never been published', () => {
  it('says what it is, that it is not running, and what to read instead - on both screens', () => {
    for (const html of [
      renderToStaticMarkup(<LatestBriefing briefing={undefined} book={book} />),
      renderToStaticMarkup(<BriefingView briefings={[]} source="none" book={book} />),
    ]) {
      expect(html).toContain('round-up of AI news');
      expect(html).toContain('No checked briefing has been published yet');
      expect(html).toContain('at least one source-backed item passes');
      expect(html).toContain('Instead,');
      expect(html).not.toContain('goes out at 8pm');
    }
  });
});
