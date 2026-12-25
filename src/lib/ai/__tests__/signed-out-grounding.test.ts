import { describe, expect, it } from 'vitest';
import { buildGrounding } from '@/lib/ai/chat-context';
import { shortlistNeeded, lookupPlan } from '@/lib/ai/small-company-lookups';
import { guardWatchlistClaims } from '@/lib/ai/watchlist-claims';
import { demoDashboardData } from '@/lib/demo-data';

const NOW = new Date('2026-12-26T03:00:00Z');
const empty = { ...demoDashboardData, generatedFrom: 'supabase' as const, mode: 'supabase' as const, portfolio: [], watchlist: [] };

describe('a reader who is not signed in', () => {
  it('is never told they hold or watch nothing: Lyra cannot see it', () => {
    for (const text of [buildGrounding(empty, NOW, undefined, { signedOut: true }), buildGrounding({ ...empty, lookAround: true }, NOW)]) {
      expect(text).toContain('HOLDINGS: not known');
      expect(text).toContain('WATCHLIST: not known');
      expect(text).not.toContain('none added');
      expect(guardWatchlistClaims('NVDA is on your watchlist.', text)).toEqual({ text: "I can't see a watchlist until you sign in.", wrong: ['NVDA'] });
    }
  });

  it('a signed-in reader with nothing added is still told so', () => {
    const text = buildGrounding(empty, NOW);
    expect(text).toContain('HOLDINGS: none added.');
    expect(guardWatchlistClaims('NVDA is on your watchlist.', text).text).toBe('Your watchlist is empty.');
  });
});

describe('the small-company shortlist', () => {
  const needed = (question: string, screen: string | null = null) => shortlistNeeded([question], screen, lookupPlan([question], screen));

  it('goes with a question it could help', () => {
    for (const question of ['What small caps stand out today?', 'Which themes are early?', 'Where do several signals line up?', 'How is Redwire doing?']) expect(needed(question), question).toBe(true);
    expect(needed('Explain this page', '/small-caps')).toBe(true);
  });

  it('stays out of the rest', () => {
    for (const question of ['How are my holdings doing?', 'What does RSI mean?', 'Why did NVDA fall?']) expect(needed(question), question).toBe(false);
    expect(buildGrounding(empty, NOW, undefined, { shortlist: false })).not.toContain('SHORTLIST');
    expect(buildGrounding(empty, NOW)).toContain('SHORTLIST');
  });
});
