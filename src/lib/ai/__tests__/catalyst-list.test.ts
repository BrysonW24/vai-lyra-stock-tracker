/**
 * The chat's catalyst block. The list is kept by hand (catalysts.ts, last updated 13 June 2026), so
 * the model is given its date and age, an answer that uses it says so, and a list with nothing dated
 * ahead never becomes "nothing is coming".
 */
import { describe, expect, it } from 'vitest';
import { catalystListLines, datedCatalystAnswer } from '@/lib/ai/scan-basis';
import { buildGrounding } from '@/lib/ai/chat-context';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { demoDashboardData } from '@/lib/demo-data';
import type { Catalyst } from '@/lib/catalysts';

// Midday UTC: the same calendar day in Sydney and on the UTC runner.
const TODAY = new Date('2026-12-18T02:00:00Z');

const item = (overrides: Partial<Catalyst>): Catalyst => ({
  id: 'fomc',
  title: 'FOMC rate decision',
  category: 'macro',
  date: '2026-12-24',
  dateConfidence: 'confirmed',
  tickers: [],
  exposure: [],
  impact: 4,
  attention: 4,
  why: 'Sets the cost of money.',
  setup: 'Watch rate-sensitive names.',
  ...overrides,
});

describe('the catalyst block gives the list its date and age', () => {
  it('today: nothing on the hand-kept list is ahead, which is said as the list, never as "nothing is coming"', () => {
    const lines = catalystListLines(TODAY);
    expect(lines).toEqual([
      "UPCOMING CATALYSTS: Lyra's hand-kept catalyst list (last updated 13 June 2026, 188 days ago) has nothing dated ahead.",
      'That means the list has not been updated since, not that nothing is coming: never say nothing is coming.',
      'If asked what is coming up, say the list has nothing dated ahead and when it was last updated.',
    ]);
    // The chat is given those lines, where before it was given nothing at all.
    expect(buildGrounding(demoDashboardData, TODAY)).toContain(lines.join('\n'));
  });

  it('dates every item and says the list is hand-kept and how old it is', () => {
    const lines = catalystListLines(TODAY, [item({})], '2026-12-01');
    expect(lines[0]).toBe(
      "UPCOMING CATALYSTS (Lyra's hand-kept catalyst list, last updated 1 December 2026, 17 days ago - not a live calendar, so it can miss or mis-date events; when you use it, say it is a hand-kept list last updated 1 December 2026):",
    );
    expect(lines[1]).toMatch(/^- FOMC rate decision on 24 December 2026 \(confirmed, in 6 days; /);
    expect(lines.join('\n')).not.toContain('Nothing on the list is dated ahead');
  });

  it('with only just-passed items left, says nothing on the list is dated ahead', () => {
    const lines = catalystListLines(TODAY, [item({ date: '2026-12-14' })], '2026-12-01');
    expect(lines[1]).toContain('on 14 December 2026 (confirmed, passed 4 days ago;');
    expect(lines.slice(-2)).toEqual(['Nothing on the list is dated ahead.', 'That means the list has not been updated since, not that nothing is coming: never say nothing is coming.']);
  });
});

describe('an answer that uses the list says where it came from', () => {
  const list = [item({})];
  const context = catalystListLines(TODAY, list, '2026-12-01').join('\n');

  it('adds the list and its date to an answer that names an item on it', () => {
    const out = datedCatalystAnswer('The FOMC meets on 24 December, which could move rate-sensitive names.', context, list);
    expect(out).toEqual({
      text: 'The FOMC meets on 24 December, which could move rate-sensitive names.\n\nThose events come from a list Lyra keeps by hand, last updated 1 December 2026.',
      noted: true,
      corrected: false,
    });
  });

  it('leaves an answer that already says so, or does not use the list, as it is', () => {
    const said = 'From the hand-kept list last updated 1 December 2026, the FOMC meets on 24 December.';
    expect(datedCatalystAnswer(said, context, list).text).toBe(said);
    expect(datedCatalystAnswer('NVDA scores 70 and sits in the reset band.', context, list).text).toBe('NVDA scores 70 and sits in the reset band.');
  });

  it('changes nothing when the model was not given the list', () => {
    expect(datedCatalystAnswer('There are no upcoming events.', 'TOP SIGNALS:\n- NVDA: score 70', list).text).toBe('There are no upcoming events.');
  });
});

describe('an answer never says nothing is coming', () => {
  const context = catalystListLines(TODAY).join('\n');

  it.each([
    'There are no upcoming events this month.',
    'Nothing major is coming up for your names.',
    'There are no catalysts ahead right now.',
  ])('puts right: %s', (sentence) => {
    const out = datedCatalystAnswer(`${sentence}\nNVDA scores 70.`, context);
    expect(out.corrected).toBe(true);
    expect(out.text).toBe("Lyra's catalyst list is kept by hand and was last updated 13 June 2026, so it cannot show that nothing is coming.\nNVDA scores 70.");
  });

  it('runs inside Ask Lyra\'s own check, on the grounding the route builds', () => {
    const dashboard = buildGrounding(demoDashboardData, TODAY);
    const input = { conversation: [{ role: 'user' as const, content: 'What is coming up this week?' }], actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '' };
    const checked = CHAT_ANSWER.check('There are no upcoming events this week.\nFOLLOW_UPS: What does the score mean?', input, CHAT_ANSWER.render(input));
    expect(checked.status).toBe('ok');
    expect(checked.value?.text).toBe("Lyra's catalyst list is kept by hand and was last updated 13 June 2026, so it cannot show that nothing is coming.");
    expect(checked.flags).toContain('catalyst_nothing_coming');
  });

  it("dates an answer that uses the real list while it has items, inside Ask Lyra's check", () => {
    const june = new Date('2026-06-15T02:00:00Z');
    const dashboard = buildGrounding(demoDashboardData, june);
    expect(dashboard).toContain('- OpenAI IPO filing on 19 June 2026 (rumored, in 4 days;');
    const input = { conversation: [{ role: 'user' as const, content: 'What is coming up?' }], actionsEnabled: false, tone: '', limits: '', dashboard, card: '', deviceBook: '', history: '', docs: '' };
    const checked = CHAT_ANSWER.check('An OpenAI IPO filing is rumoured for later this week.', input, CHAT_ANSWER.render(input));
    expect(checked.value?.text).toBe('An OpenAI IPO filing is rumoured for later this week.\n\nThose events come from a list Lyra keeps by hand, last updated 13 June 2026.');
    expect(checked.flags).toContain('catalyst_list_dated');
  });
});
