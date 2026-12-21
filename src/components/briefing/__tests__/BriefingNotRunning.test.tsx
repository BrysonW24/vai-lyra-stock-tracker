import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LatestBriefing } from '../LatestBriefing';
import { BriefingView } from '../BriefingView';

const book = { signedIn: false, symbols: [] } as unknown as Parameters<typeof LatestBriefing>[0]['book'];

describe('a briefing that has never been published', () => {
  it('says what it is, that it is not running, and what to read instead, in LatestBriefing', () => {
    const html = renderToStaticMarkup(<LatestBriefing briefing={undefined} book={book} />);
    expect(html).toContain('round-up of AI news');
    expect(html).toContain('No checked briefing has been published yet');
    expect(html).toContain('at least one source-backed item passes');
    expect(html).toContain('Instead,');
    expect(html).not.toContain('goes out at 8pm');
  });

  it('says there is none yet on its own page, as explore-briefing.html draws it, with Updates instead', () => {
    // A line's last words are kept together with a no-break space.
    const html = renderToStaticMarkup(<BriefingView briefings={[]} source="none" book={book} />).replace(/\u00a0/g, ' ');
    expect(html).toContain('No briefing yet.');
    expect(html).toContain('One appears when an item passes its source check.');
    expect(html).toContain('Read Updates instead');
    expect(html).not.toContain('goes out at 8pm');
  });
});
