import { describe, expect, it } from 'vitest';
import { finishChatReply } from '@/lib/ai/chat-reply';

describe('a chat reply gets both clean-ups (row 511 + the follow-ups rule)', () => {
  it('drops a chip naming a ticker the reader never mentioned AND rewords a leaked status', () => {
    const text = 'NVDA shows a watchlist_setup today.\nFOLLOW_UPS: What about TSLA? || What does the score mean?';
    const out = finishChatReply(text, [], new Set(['NVDA']));
    expect(out.text).toBe('NVDA shows a watchlist setup today.');
    expect(out.suggestions).toEqual(['What does the score mean?']);
  });

  it('rewords a label inside a chip the model gave directly', () => {
    const out = finishChatReply('Fine.', ['Why is it a strong_setup?'], new Set());
    expect(out.suggestions).toEqual(['Why is it a strong setup?']);
  });
});
