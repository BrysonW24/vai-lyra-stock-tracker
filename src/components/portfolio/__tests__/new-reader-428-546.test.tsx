// @vitest-environment jsdom
/** Rows 428 and 546 (V4-037, V5B-078): a new reader has one place to add; the findings notice is one plain sentence. */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('rows 428 and 546', () => {
  it('shows the edit-holdings link only when there is a book to edit', () => {
    const page = readFileSync('src/app/portfolio/page.tsx', 'utf8');
    expect(page).toMatch(/data\.portfolio\.length > 0 && \(\s*<Link\s+href="\/holdings"/);
  });

  it('the findings notice is sentence case, not spaced capitals in an oval', () => {
    const feed = readFileSync('src/components/findings/FindingsFeed.tsx', 'utf8');
    expect(feed).not.toContain('uppercase tracking-[0.14em] text-ink-3">\n        {isLive');
    expect(feed).not.toContain('rounded-2xl');
    expect(feed).toContain('Example findings. Live ones appear here');
  });

  it('finding cards use the arrow icon the other cards use', () => {
    const card = readFileSync('src/components/findings/FindingCard.tsx', 'utf8');
    expect(card).not.toContain('Open finding -&gt;');
    expect(card).toContain('<ArrowRight');
  });
});
