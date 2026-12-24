// @vitest-environment jsdom
/**
 * The daily goal message, written from figures. Every company and figure here is made up. The two links it
 * can carry are followed to the screen they open.
 */
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode }) => <a href={href} {...rest}>{children}</a>,
}));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/account', () => ({ loadAi: () => ({ provider: 'fixture' }) }));
vi.mock('@/lib/use-universe-search', () => ({ useUniverseSearch: () => [] }));
vi.mock('@/components/Insight', () => ({ Insight: () => null }));

import { PaperBotView } from '@/components/paper-bot/PaperBotView';
import { SimpleGoal } from '@/components/simple/SimpleGoal';
import { computeGoalProgress } from '@/lib/goal';
import { visibleText } from '@/lib/notifications/telegram-templates';
import { readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { composeGoalNote, REPEAT_DAYS, type GoalNoteInput, type GoalSet, type Idea } from '../goal-note';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const APP = 'https://lyra.test';
const close = { source: 'Yahoo Finance', on: '2026-12-23' };

const goal: GoalSet = {
  state: 'set', kind: 'amount', target: 250_000, currency: 'AUD', by: '2034-06-30',
  standing: { status: 'ahead', difference: 2_300, dayChange: 600, on: '2026-12-23' },
};
const idea: Idea = {
  symbol: 'HLSX', company: 'Harbourline Security', industry: 'Security software',
  price: { ...close, value: 118.4, change: 1.8 },
  reasons: [
    { kind: 'insiders', people: 3, usd: 2_600_000, since: '2026-12-09', source: 'SEC Form 4', on: '2026-12-21', key: 'https://sec.test/hlsx-4' },
    { kind: 'revenue', pct: 14, period: 'the September quarter', source: 'Company results', on: '2026-11-05', key: 'https://sec.test/hlsx-10q' },
    {
      kind: 'setup', score: 74, word: 'strong setup', source: 'Lyra', on: '2026-12-23',
      record: { rose: 123, of: 212, days: 20, worst: -21, beatsHolding: false, source: 'Lyra Track Record', on: '2026-12-23' },
    },
  ],
  risks: [
    { kind: 'results', due: '2027-01-27', source: 'Finnhub', on: '2026-12-23' },
    { kind: 'run', pct: 11, days: 30, ...close },
  ],
};
const input: GoalNoteInput = {
  date: '2026-12-24', goal, invited: false,
  own: [{ symbol: 'QLGT', company: 'Quillgate', industry: 'Security software', held: true }],
  ideas: [idea], past: [], shown: [],
};
const compose = (change: Partial<GoalNoteInput> = {}) => composeGoalNote({ ...input, ...change }, APP);
const text = (change: Partial<GoalNoteInput> = {}) => visibleText(compose(change)!.text);
const withIdea = (change: Partial<Idea>) => ({ ideas: [{ ...idea, ...change }] });
const goalLine = (standing: Partial<NonNullable<GoalSet['standing']>> | null, change: Partial<GoalSet> = {}, date = '2026-12-24') =>
  text({ date, goal: { ...goal, ...change, standing: standing && { ...goal.standing!, ...standing } } }).split('\n')[1];

const IDEA_DAY = `🧭 Lyra goal · Thu 24 Dec
A$2,300 ahead of your path to A$250,000 by June 2034, at Wed 23 Dec closing prices. Up A$600 that day.

💡 Worth a look
🔺 Harbourline Security (HLSX) US$118.40 (+1.8%)
Yahoo Finance, Wed 23 Dec close
Same industry as Quillgate, which you hold: Security software.
• 3 company insiders bought US$2.6M of its shares since Wed 9 Dec (SEC Form 4, Mon 21 Dec)
• Revenue up 14% on a year earlier in the September quarter (Company results, Thu 5 Nov)
• Lyra's score is 74 of 100, a strong setup (Lyra, Wed 23 Dec)
• Pretend-money test: 123 of 212 strong setups were up after costs 20 days later (Lyra Track Record, Wed 23 Dec)
• That is not yet shown to beat simply holding
• Past results do not predict the next one

⚖️ What could go wrong
• Results are due Wed 27 Jan and can move it sharply either way (Finnhub, Wed 23 Dec)
• Already up 11% in 30 days, so some of a rise may be behind it (Yahoo Finance, Wed 23 Dec)
• The worst of those 212 fell 21% (Lyra Track Record, Wed 23 Dec)

Research, not financial advice · You decide`;

describe('the daily goal message', () => {
  it('reads as the sample does on a day with something to show', () => {
    expect(text()).toBe(IDEA_DAY);
    expect(compose()).toMatchObject({ kind: 'idea', idea: 'HLSX', keys: ['https://sec.test/hlsx-4', 'https://sec.test/hlsx-10q'] });
    expect(IDEA_DAY.length).toBeLessThan(1_300);
  });

  it('says a quiet day is quiet, on a Sunday too, and does not tell Friday\'s gain again', () => {
    const quiet = compose({ date: '2026-12-27', ideas: [] })!;
    expect(visibleText(quiet.text)).toBe(`🧭 Lyra goal · Sun 27 Dec
A$2,300 ahead of your path to A$250,000 by June 2034, at Wed 23 Dec closing prices.

💡 Nothing new worth a look today.

Research, not financial advice · You decide`);
    expect(quiet).toMatchObject({ kind: 'quiet', button: null, idea: null });
  });

  it('opens the practice form on the company it showed, and places nothing', () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      asked.push(String(url));
      return url === '/api/trading/notifications' ? Response.json({ flags: [], channels: [] }) : new Response(null, { status: 404 });
    }));
    const { button } = compose()!;
    expect(button!.text).toBe('Try it with pretend money');
    const url = new URL(button!.url);
    expect(url.origin + url.pathname).toBe(`${APP}/paper-bot`);
    render(<PaperBotView start={readPaperBotStart(Object.fromEntries(url.searchParams)) ?? undefined} />);
    expect((screen.getByRole('textbox', { name: 'Ticker' }) as HTMLInputElement).value).toBe('HLSX');
    expect(asked.filter((u) => u.startsWith('/api/trading/paper-bot'))).toEqual([]);
  });
});

describe('the goal line', () => {
  it('has words for every standing', () => {
    expect(goalLine({ status: 'behind', difference: -1_400, dayChange: -90 })).toBe('A$1,400 behind your path to A$250,000 by June 2034, at Wed 23 Dec closing prices. Down A$90 that day.');
    expect(goalLine({ status: 'on_path', difference: 40, dayChange: 0 })).toBe('You are on your path to A$250,000 by June 2034, at Wed 23 Dec closing prices.');
    expect(goalLine({ status: 'reached', dayChange: null })).toBe('You have reached your goal of A$250,000 by June 2034, at Wed 23 Dec closing prices.');
    expect(goalLine({ status: 'date_passed' })).toBe('The date you set for your goal has passed.');
    expect(goalLine({ status: 'no_path', difference: null })).toBe('Your goal: A$250,000 by June 2034.');
    expect(goalLine({ dayChange: null }, { kind: 'yearly_rate', target: 8, by: null, currency: 'USD' })).toBe('US$2,300 ahead of your path of 8% a year, at Wed 23 Dec closing prices.');
  });

  it('states no standing it does not have, and never calls a failed read "no goal"', () => {
    const unknown = 'Your goal: A$250,000 by June 2034. Your total could not be worked out today.';
    expect(goalLine(null)).toBe(unknown);
    expect(goalLine({ status: 'no_figure' })).toBe(unknown);
    expect(goalLine({}, {}, '2026-12-29')).toBe(unknown);
    expect(goalLine({ on: '2026-12-25' })).toBe(unknown);
    expect(text({ goal: { state: 'unread' } }).split('\n')[1]).toBe('Your goal could not be read today.');
  });
});

describe('with no goal set', () => {
  it('asks once, then stays silent', () => {
    const invite = compose({ goal: { state: 'not_set' } })!;
    expect(invite.kind).toBe('invite');
    expect(visibleText(invite.text)).toContain('You have not set a goal yet.');
    expect(visibleText(invite.text)).not.toContain('Harbourline');
    expect(compose({ goal: { state: 'not_set' }, invited: true })).toBeNull();
  });

  it('opens Home\'s goal card with its editor ready', () => {
    const url = new URL(compose({ goal: { state: 'not_set' } })!.button!.url);
    expect(url.pathname).toBe('/');
    const progress = computeGoalProgress({ equity: 1_000, investedBasis: 1_000, currency: 'AUD' });
    const { container } = render(<SimpleGoal goal={progress} actions={[]} currency="AUD" bookValue={1_000} cash={0} accountCurrency="AUD" goalCurrency="AUD" canSetTarget editing={url.searchParams.get('goal') === '1'} />);
    expect(container.querySelector(url.hash)).not.toBeNull();
    expect(screen.getByRole('textbox', { name: 'Your goal amount' })).toBeTruthy();
  });
});

describe('which company it shows', () => {
  const other: Idea = { ...idea, symbol: 'BNTX.AX', company: 'Bentwick Foods', industry: 'Packaged foods' };

  it('takes one in the industry of a name of theirs before a better placed one that is not', () => {
    expect(compose({ ideas: [other, idea] })!.idea).toBe('HLSX');
    const alone = compose({ ideas: [other] })!;
    expect(alone.idea).toBe('BNTX.AX');
    expect(visibleText(alone.text)).not.toContain('Same industry');
  });

  it('never shows a company they hold or watch, so no name of theirs is in a web address', () => {
    const own = [...input.own, { symbol: 'hlsx', company: null, industry: null, held: false }];
    expect(compose({ own })!.kind).toBe('quiet');
    // Another share class of a company they hold.
    expect(compose({ ...withIdea({ symbol: 'QLGT.B', company: 'quillgate ' }) })!.kind).toBe('quiet');
    const sent = compose()!;
    expect(sent.button!.url).not.toMatch(/QLGT|quillgate/i);
    expect(sent.text).not.toContain('href');
  });

  it('does not repeat an idea for four weeks', () => {
    const on = (days: number) => new Date(Date.parse('2026-12-24T12:00:00Z') - days * 86_400_000).toISOString().slice(0, 10);
    expect(compose({ past: [{ symbol: 'HLSX', on: on(REPEAT_DAYS - 1) }] })!.kind).toBe('quiet');
    expect(compose({ past: [{ symbol: 'HLSX', on: on(REPEAT_DAYS - 1) }], ideas: [idea, other] })!.idea).toBe('BNTX.AX');
    expect(compose({ past: [{ symbol: 'HLSX', on: on(REPEAT_DAYS) }] })!.idea).toBe('HLSX');
  });

  it('leaves out what a read today already showed, and the idea when that was all it had', () => {
    const shown = ['https://sec.test/hlsx-4'];
    expect(text({ shown })).not.toContain('insiders');
    expect(compose({ shown })!.keys).toEqual(['https://sec.test/hlsx-10q']);
    expect(compose({ shown, ...withIdea({ reasons: [idea.reasons[0]!] }) })!.kind).toBe('quiet');
  });

  it('shows no idea without a reason, and none without a risk', () => {
    expect(compose(withIdea({ reasons: [] }))!.kind).toBe('quiet');
    expect(compose(withIdea({ risks: [], reasons: [idea.reasons[0]!] }))!.kind).toBe('quiet');
  });
});

describe('every figure has a source and a day', () => {
  const [insiders, , setup] = idea.reasons;

  it('leaves out a figure with no source, no real day, a day to come or an old day', () => {
    for (const bad of [{ source: ' ' }, { on: '' }, { on: '2026-02-30' }, { on: '2026-12-25' }, { on: '2026-08-01' }]) {
      expect(text(withIdea({ reasons: [{ ...insiders!, ...bad }, setup!] })), JSON.stringify(bad)).not.toContain('insiders');
      expect(text(withIdea({ risks: [{ ...idea.risks[0]!, ...bad }, idea.risks[1]!] })), JSON.stringify(bad)).not.toContain('Results are due');
    }
  });

  it('leaves out a price that is missing or old, and keeps the company', () => {
    for (const price of [null, { ...idea.price!, on: '2026-12-10' }, { ...idea.price!, value: Number.NaN }]) {
      expect(text(withIdea({ price }))).toContain('\nHarbourline Security (HLSX)\nSame industry');
    }
    expect(text(withIdea({ price: { ...idea.price!, change: null } }))).toContain('\nHarbourline Security (HLSX) US$118.40\n');
    expect(text(withIdea({ price: { ...idea.price!, change: -0.02 } }))).toContain('➖ Harbourline Security (HLSX) US$118.40 (0.0%)');
  });

  it('leaves out a figure that makes no sense', () => {
    const said = text(withIdea({
      reasons: [{ ...insiders!, people: 0 } as typeof insiders & object, { kind: 'revenue', pct: -4, period: 'the September quarter', ...close }, { ...setup!, score: 140 } as typeof setup & object, idea.reasons[1]!],
      risks: [{ kind: 'results', due: '2026-12-20', ...close }, { kind: 'revenue', pct: -4, period: 'the June quarter', ...close }],
    }));
    expect(said).not.toMatch(/insider|score|Results are due|September quarter \(Yahoo/);
    expect(said).toContain('Revenue down 4% on a year earlier in the June quarter');
  });

  it('gives the count of a test however small, and drops the holding line only once that is shown', () => {
    const record = { rose: 1, of: 1, days: 20, worst: 3, beatsHolding: true, source: 'Lyra Track Record', on: '2026-12-23' };
    const said = text(withIdea({ reasons: [{ kind: 'setup', score: 60, word: 'watch setup', ...close, record }] }));
    expect(said).toContain('1 of 1 watch setup was up after costs 20 days later');
    expect(said).toContain('Past results do not predict the next one');
    expect(said).not.toMatch(/simply holding|The worst/);
  });

  it('writes a name as text, never as markup', () => {
    const sent = compose(withIdea({ company: '<b>Harbour</b> & Co' }))!;
    expect(sent.text).toContain('&lt;b&gt;Harbour&lt;/b&gt; &amp; Co');
  });
});
