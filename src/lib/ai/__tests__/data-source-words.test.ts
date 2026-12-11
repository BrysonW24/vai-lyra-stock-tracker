import { describe, expect, it } from 'vitest';
import { buildGrounding } from '@/lib/ai/chat-context';
import { demoDashboardData } from '@/lib/demo-data';
import { dataSourceWords } from '@/lib/data-source-words';

const NOW = new Date('2026-12-11T01:00:00Z');

describe('the header and Ask Lyra say the same thing about the data (row 561)', () => {
  it('Solo: public prices as of the last scan on daily bars, not real-time, only labelled panels are sample', () => {
    const words = dataSourceWords({ soloMode: true, generatedFrom: 'demo' });
    expect(words.headerTitle).toContain('refresh from public prices');
    expect(words.chatLine).toContain('Solo mode');
    expect(words.chatLine).toContain('refreshed from public prices');
    expect(words.chatLine).toMatch(/not real-time/);
    expect(words.chatLine).toMatch(/do not call the scores or prices sample data/);
    const grounding = buildGrounding(demoDashboardData, NOW, undefined, { soloMode: true });
    expect(grounding).toContain(words.chatLine);
    expect(grounding).not.toContain('DATA SOURCE: demo data');
  });

  it('Demo: everything is said to be a sample, and the chat is told so', () => {
    const words = dataSourceWords({ soloMode: false, generatedFrom: 'demo' });
    expect(words.headerTitle).toContain('illustrative sample signals');
    const grounding = buildGrounding(demoDashboardData, NOW, undefined, { soloMode: false });
    expect(grounding).toContain('DATA SOURCE: demo data');
    expect(grounding).toContain('illustrative SAMPLE');
  });

  it('a live scan is not called a sample', () => {
    const words = dataSourceWords({ soloMode: false, generatedFrom: 'supabase' });
    expect(words.chatLine).toContain('not a sample');
    expect(buildGrounding({ ...demoDashboardData, generatedFrom: 'supabase' }, NOW)).toContain('not a sample');
  });
});
