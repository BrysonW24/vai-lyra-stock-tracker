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
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { companyKey, composeGoalNote, ideaKey, REPEAT_DAYS, type GoalNoteInput, type GoalSet, type Idea } from '../goal-note';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const APP = 'https://lyra.test';
const close = { source: 'Yahoo Finance', on: '2026-12-23' };

const goal: GoalSet = {
  state: 'set', kind: 'amount', target: 250_000, currency: 'AUD', by: '2034-06-30',
  standing: { ...close, status: 'ahead', difference: 2_300, dayChange: 600 },
};
const idea: Idea = {
  symbol: 'HLSX', company: 'Harbourline Security', industry: 'Security software',
  price: { ...close, value: 118.4, change: 1.8 },
  reasons: [
    { kind: 'insiders', people: 3, usd: 2_600_000, since: '2026-12-09', source: 'SEC Form 4', on: '2026-12-21', key: 'https://sec.test/hlsx-4' },
    { kind: 'revenue', pct: 14, quarterTo: '2026-10-31', source: 'SEC 10-Q', on: '2026-12-04', key: 'https://sec.test/hlsx-10q' },
    {
      kind: 'setup', score: 74, word: 'strong setup', source: 'Lyra', on: '2026-12-23',
      record: { rose: 123, of: 212, days: 20, worst: -21, mark: 'too_early', source: 'Track Record', on: '2026-12-23' },
    },
  ],
  risks: [
    { kind: 'results', due: '2027-01-27', source: 'Company notice', on: '2026-12-23' },
    { kind: 'run', pct: 11, days: 30, ...close },
  ],
};
const input: GoalNoteInput = {
  date: '2026-12-24', goal, invited: false,
  own: [{ symbol: 'QLGT', company: 'Quillgate', industry: 'Security software', held: true }],
  ideas: [idea], past: [], shown: [],
};
const practice = (symbol: string) => (readPaperBotStart({ symbol }) ? paperBotHref(symbol) : null);
const compose = (change: Partial<GoalNoteInput> = {}) => composeGoalNote({ ...input, ...change }, APP, practice);
const text = (change: Partial<GoalNoteInput> = {}) => visibleText(compose(change)!.text);
const withIdea = (change: Partial<Idea>) => ({ ideas: [{ ...idea, ...change }] });
const goalLine = (standing: Partial<NonNullable<GoalSet['standing']>> | null, change: Partial<GoalSet> = {}, date = '2026-12-24') =>
  text({ date, goal: { ...goal, ...change, standing: standing && { ...goal.standing!, ...standing } } }).split('\n')[1];

const IDEA_DAY = `🧭 Lyra goal · Thu 24 Dec
A$2,300 ahead of your path to A$250,000 by June 2034. Up A$600 on the day.

💡 Worth a look
🔺 Harbourline Security (HLSX) US$118.40 (+1.8%)
Same industry as Quillgate, which you hold
• 3 insiders bought US$2.6M of shares, filed since 9 Dec (SEC Form 4, 21 Dec)
• Sales for the quarter to 31 Oct up 14% on a year before (SEC 10-Q, 4 Dec)
• 123 of 212 strong setups like this were up after costs 20 trading days later, not yet shown to beat simply holding (Track Record, 23 Dec)

⚖️ What could go wrong
• Results due 27 Jan can move it sharply either way (Company notice, 23 Dec)
• The worst of those 212 fell 21% (Track Record, 23 Dec)

Prices: Yahoo Finance, Wed 23 Dec close
Research, not financial advice · You decide`;

describe('the daily goal message', () => {
  it('reads as the sample does on a day with something to show', () => {
    expect(text()).toBe(IDEA_DAY);
    expect(compose()).toMatchObject({ kind: 'idea', idea: 'HLSX', keys: ['idea/harbourline security', 'https://sec.test/hlsx-4', 'https://sec.test/hlsx-10q'] });
    expect(IDEA_DAY.length).toBeLessThan(800);
  });

  it('says a quiet day is quiet, on a Sunday too, and does not tell Friday\'s gain again', () => {
    const quiet = compose({ date: '2026-12-27', ideas: [] })!;
    expect(visibleText(quiet.text)).toBe(`🧭 Lyra goal · Sun 27 Dec
A$2,300 ahead of your path to A$250,000 by June 2034.

💡 Nothing new worth a look today.

Prices: Yahoo Finance, Wed 23 Dec close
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
    expect(goalLine({ status: 'behind', difference: -1_400, dayChange: -90 })).toBe('A$1,400 behind your path to A$250,000 by June 2034. Down A$90 on the day.');
    expect(goalLine({ status: 'on_path', difference: 40, dayChange: 0 })).toBe('You are on your path to A$250,000 by June 2034.');
    expect(goalLine({ status: 'reached', dayChange: null })).toBe('You have reached your goal of A$250,000 by June 2034.');
    expect(goalLine({ status: 'date_passed' })).toBe('The date you set for your goal has passed.');
    expect(goalLine({ status: 'no_path', difference: null })).toBe('Your goal: A$250,000 by June 2034.');
    expect(goalLine({ status: 'no_path', difference: null, progress: 42.7, dayChange: null }, { by: null })).toBe('42% of the way to A$250,000.');
    expect(goalLine({ status: 'no_path', difference: null, progress: 0.4 }, { by: null })).toBe('Less than 1% of the way to A$250,000. Up A$600 on the day.');
    expect(goalLine({ dayChange: null }, { kind: 'yearly_rate', target: 8, by: null, currency: 'USD' })).toBe('US$2,300 ahead of your path of 8% a year.');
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

describe('how long it is', () => {
  const reasons: Idea['reasons'] = [
    { kind: 'setup', score: 74, word: 'strong setup', ...close },
    { kind: 'revenue', pct: 14, quarterTo: '2026-10-31', source: 'SEC 10-Q', on: '2026-12-04' },
    { kind: 'insiders', people: 1, usd: 90_000, since: '2026-12-01', source: 'SEC Form 4', on: '2026-12-02' },
    idea.reasons[0]!,
  ];
  const bullets = (said: string, part: number) => said.split('\n\n')[part]!.split('\n').filter((l) => l.startsWith('•'));

  it('gives at most three reasons, the strongest first, and always the test when there is one', () => {
    const three = bullets(text(withIdea({ reasons })), 1);
    expect(three.map((l) => l.slice(0, 16))).toEqual(['• 3 insiders bou', '• 1 insider boug', '• Sales for the ']);
    const tested = bullets(text(withIdea({ reasons: [...reasons, idea.reasons[2]!] })), 1);
    expect(tested).toHaveLength(3);
    expect(tested[2]).toContain('123 of 212 strong setups like this');
  });

  it('gives at most two risks, and a price run only when nothing stronger fills them', () => {
    const risks: Idea['risks'] = [...idea.risks, { kind: 'revenue', pct: -4, quarterTo: '2026-10-31', source: 'SEC 10-Q', on: '2026-12-04' }];
    expect(bullets(text(withIdea({ risks })), 2)).toEqual(['• Sales for the quarter to 31 Oct down 4% on a year before (SEC 10-Q, 4 Dec)', '• Results due 27 Jan can move it sharply either way (Company notice, 23 Dec)']);
    expect(bullets(text(withIdea({ risks, reasons: [reasons[0]!] })), 2)).toHaveLength(2);
    expect(bullets(text(withIdea({ risks: [idea.risks[1]!], reasons: [reasons[0]!] })), 2)).toEqual(['• Already up 11% in 30 days']);
  });

  it('gives the score only when there is no test to say it is a strong setup', () => {
    expect(text()).not.toContain('Lyra score');
    expect(text(withIdea({ reasons: [reasons[0]!] }))).toContain('• Lyra score 74 of 100, a strong setup (Yahoo Finance, 23 Dec)');
    // A printed score says once which prices it is from; a message without one does not.
    const hourly = "Scores here are from hourly prices.\nThe app's score uses daily prices, so the two can differ.";
    expect(text(withIdea({ reasons: [reasons[0]!] })).split(hourly)).toHaveLength(2);
    expect(text()).not.toContain(hourly);
    // And what a score is worth, only where the test's own record is not there to say it.
    const list = 'A reading list: not yet shown to beat the average stock.';
    expect(text(withIdea({ reasons: [reasons[0]!] })).split(list)).toHaveLength(2);
    expect(text()).not.toContain(list);
  });

  it('says a shared close once, and each close where it differs', () => {
    expect(text().match(/close/g)).toHaveLength(1);
    const mixed = text({ goal: { ...goal, standing: { ...goal.standing!, on: '2026-12-22' } } });
    expect(mixed).toContain('by June 2034 (Yahoo Finance, 22 Dec close).');
    expect(mixed).toContain('(+1.8%) (Yahoo Finance, 23 Dec close)');
    expect(mixed).not.toContain('Prices:');
  });
});

describe('two share classes of one company', () => {
  const classA: Idea = { ...idea, symbol: 'HRBA', company: 'Harbourline Class A' };
  const classC = { symbol: 'HRB', company: 'Harbourline Class C', industry: 'Security software', held: true };

  it('are one company to someone who holds either', () => {
    expect(compose({ ideas: [classA], own: [classC] })!.kind).toBe('quiet');
    expect(compose({ ideas: [classA], own: [{ ...classC, company: 'Harbourline Inc.', held: false }] })!.kind).toBe('quiet');
    // With no company on file for the one they hold, the ticker still says so.
    expect(compose({ ideas: [{ ...classA, symbol: 'HRB-A' }], own: [{ ...classC, symbol: 'HRB.B', company: null }] })!.kind).toBe('quiet');
  });

  it.each([
    ['as the scanner writes them', 'Alphabet Class A', 'Alphabet Class C'],
    ['as the ticker list writes them', 'Alphabet (Class A)', 'Alphabet (Class C)'],
    ['with one of each', 'Alphabet Class A', 'Alphabet (Class C)'],
    ['with no company on file for the holding', 'Alphabet Class A', null],
  ])('keeps GOOGL from someone who holds GOOG, %s', (_, shown, held) => {
    const googl = { ...idea, symbol: 'GOOGL', company: shown };
    expect(compose({ ideas: [googl], own: [{ symbol: 'GOOG', company: held, industry: null, held: true }] })!.kind).toBe('quiet');
    expect(compose({ ideas: [googl], own: [{ symbol: 'QLGT', company: null, industry: null, held: true }] })!.idea).toBe('GOOGL');
  });

  it('are one idea across the four weeks and across the day', () => {
    const saved = compose({ ideas: [classA], own: [] })!.keys[0]!;
    const other = { ...classA, symbol: 'HRB', company: 'Harbourline Class C' };
    expect(compose({ ideas: [other], own: [], past: [{ key: saved, on: '2026-12-10' }] })!.kind).toBe('quiet');
    expect(compose({ ideas: [other], own: [], shown: [saved] })!.kind).toBe('quiet');
  });

  it.each([
    ['Alpha Class A', 'Alpha Class C', true],
    ['Alpha, Inc.', 'Alpha Corporation', true],
    ['The Alpha Co (NYSE)', 'ALPHA', true],
    ['Alpha Networks', 'Alpha', false],
    ['Company', 'Limited', false],
  ])('%s and %s', (a, b, same) => {
    expect(companyKey(a) === companyKey(b)).toBe(same);
  });
});

describe('a standing that does not add up', () => {
  const standing = (over: Partial<NonNullable<GoalSet['standing']>>) => text({ goal: { ...goal, standing: { ...goal.standing!, dayChange: null, ...over } } }).split('\n')[1];

  it('says neither ahead nor behind when the word and the figure disagree', () => {
    expect(standing({ status: 'ahead', difference: -500 })).toBe('Your goal: A$250,000 by June 2034.');
    expect(standing({ status: 'behind', difference: 500 })).toBe('Your goal: A$250,000 by June 2034.');
  });

  it('is on the path when the gap is under half a dollar, never A$0 ahead', () => {
    expect(standing({ status: 'ahead', difference: 0.4 })).toBe('You are on your path to A$250,000 by June 2034.');
    expect(standing({ status: 'behind', difference: -0.4 })).toBe('You are on your path to A$250,000 by June 2034.');
    expect(standing({ status: 'behind', difference: -500 })).toBe('A$500 behind your path to A$250,000 by June 2034.');
  });
});

describe('when something could not be read', () => {
  it.each(['own', 'ideas', 'past', 'shown'] as const)('shows no company while %s is unread, and does not say there is nothing new', (part) => {
    const note = compose({ [part]: null })!;
    expect(note).toMatchObject({ kind: 'unread', button: null, idea: null, keys: [] });
    expect(note.text).toContain('A$2,300 ahead of your path');
    expect(note.text).toContain('Lyra could not look for a company today.');
    expect(note.text).not.toMatch(/Nothing new|HLSX/);
  });

  it('sends nothing when the goal could not be read either, and no invite it may have sent before', () => {
    expect(compose({ goal: { state: 'unread' }, own: null })).toBeNull();
    expect(compose({ goal: { state: 'not_set' }, invited: null })).toBeNull();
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
    const own = [...input.own!, { symbol: 'hlsx', company: null, industry: null, held: false }];
    expect(compose({ own })!.kind).toBe('quiet');
    // Another share class of a company they hold.
    expect(compose({ ...withIdea({ symbol: 'QLGT.B', company: 'quillgate ' }) })!.kind).toBe('quiet');
    const sent = compose()!;
    expect(sent.button!.url).not.toMatch(/QLGT|quillgate/i);
    expect(sent.text).not.toContain('href');
  });

  it('does not repeat an idea for four weeks', () => {
    const on = (days: number) => new Date(Date.parse('2026-12-24T12:00:00Z') - days * 86_400_000).toISOString().slice(0, 10);
    expect(compose({ past: [{ key: ideaKey('Harbourline Security'), on: on(REPEAT_DAYS - 1) }] })!.kind).toBe('quiet');
    expect(compose({ past: [{ key: ideaKey('Harbourline Security'), on: on(REPEAT_DAYS - 1) }], ideas: [idea, other] })!.idea).toBe('BNTX.AX');
    expect(compose({ past: [{ key: ideaKey('Harbourline Security'), on: on(REPEAT_DAYS) }] })!.idea).toBe('HLSX');
  });

  it('leaves out what a read today already showed, and the idea when that was all it had', () => {
    const shown = ['https://sec.test/hlsx-4'];
    expect(text({ shown })).not.toContain('insiders');
    expect(compose({ shown })!.keys).toEqual(['idea/harbourline security', 'https://sec.test/hlsx-10q']);
    expect(compose({ shown, ...withIdea({ reasons: [idea.reasons[0]!] }) })!.kind).toBe('quiet');
  });

  it('saves the company it showed, and skips one a read saved the same way', () => {
    const saved = compose()!.keys;
    expect(saved).toContain(ideaKey('Harbourline Security, Inc.'));
    expect(compose({ shown: [ideaKey('Harbourline Security')] })!.kind).toBe('quiet');
    expect(compose({ shown: saved, ideas: [idea, other] })!.idea).toBe('BNTX.AX');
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
      expect(text(withIdea({ risks: [{ ...idea.risks[0]!, ...bad }, idea.risks[1]!] })), JSON.stringify(bad)).not.toContain('Results due');
    }
  });

  it('leaves out a price that is missing or old, and keeps the company', () => {
    for (const price of [null, { ...idea.price!, on: '2026-12-10' }, { ...idea.price!, value: Number.NaN }]) {
      expect(text(withIdea({ price }))).toContain('\nHarbourline Security (HLSX)\nSame industry');
    }
    expect(text(withIdea({ price: { ...idea.price!, change: null } }))).toContain('\nHarbourline Security (HLSX) US$118.40\n');
    expect(text(withIdea({ price: { ...idea.price!, change: -0.02 } }))).toContain('➖ Harbourline Security (HLSX) US$118.40 (0.0%)');
  });

  it('never leaves a fall in sales unsaid: when they cannot be told, it says so', () => {
    const line = '• Lyra could not check its latest sales';
    const sales = { kind: 'revenue' as const, quarterTo: '2026-06-30', source: 'SEC 10-Q', on: '2026-08-04' };
    const others = idea.reasons.filter((r) => r.kind !== 'revenue');
    expect(text()).not.toContain(line);
    expect(text(withIdea({ salesUnknown: true })).split('\n\n')[2]!.split('\n').at(-1)).toBe(line);
    // Filed too long ago to tell, whichever way they went.
    expect(text(withIdea({ reasons: others, risks: [...idea.risks, { ...sales, pct: -4 }] }))).toContain(line);
    expect(text(withIdea({ reasons: [...others, { ...sales, pct: 14 }] }))).toContain(line);
    // It is not a risk by itself, so it never makes a company ready to show.
    expect(text(withIdea({ reasons: [insiders!], risks: [], salesUnknown: true }))).toContain('Nothing new worth a look today.');
  });

  it('leaves out a figure that makes no sense', () => {
    const said = text(withIdea({
      reasons: [{ ...insiders!, people: 0 } as typeof insiders & object, { kind: 'revenue', pct: -4, quarterTo: '2026-10-31', ...close }, { ...setup!, score: 140 } as typeof setup & object, idea.reasons[1]!, setup!],
      risks: [{ kind: 'results', due: '2026-12-20', ...close }, { kind: 'results', due: '2028-01-27', ...close }, { kind: 'revenue', pct: -4, quarterTo: '2026-10-31', source: 'SEC 10-Q', on: '2026-12-04' }],
    }));
    expect(said).not.toMatch(/insider|score|Results due|before \(Yahoo/);
    expect(said).toContain('Sales for the quarter to 31 Oct down 4% on a year before (SEC 10-Q, 4 Dec)');
  });

  it('gives the count of a test however small, and always its limit', () => {
    const record = { rose: 1, of: 1, days: 20, worst: 3, mark: 'passed' as const, source: 'Track Record', on: '2026-12-23' };
    const said = text(withIdea({ reasons: [{ kind: 'setup', score: 60, word: 'watch setup', ...close, record }] }));
    expect(said).toContain('1 of 1 watch setup like this was up after costs 20 trading days later, and past results do not predict the next one');
    expect(said).not.toMatch(/simply holding|The worst/);
  });

  it('says a failed market test plainly, and never gives it as the only reason to look', () => {
    const setup = idea.reasons[2]!;
    if (setup.kind !== 'setup') throw new Error('the third reason is the setup');
    const failed = { ...setup, record: { ...setup.record!, mark: 'not_passed' as const } };
    const said = text(withIdea({ reasons: [idea.reasons[0]!, failed] }));
    expect(said).toContain('up after costs 20 trading days later, but the score has not passed its market test (Track Record, 23 Dec)');
    expect(said).not.toContain('not yet shown');
    expect(compose(withIdea({ reasons: [failed] }))!.kind).toBe('quiet');
    // Growing revenue does not bring it back: that is true of most companies on any day.
    expect(compose(withIdea({ reasons: [idea.reasons[1]!, failed] }))!.kind).toBe('quiet');
  });

  it('needs something new: revenue alone is never enough, and nor is a filing already shown with it', () => {
    expect(compose(withIdea({ reasons: [idea.reasons[1]!] }))!.kind).toBe('quiet');
    expect(compose({ shown: ['https://sec.test/hlsx-4'], ...withIdea({ reasons: [idea.reasons[0]!, idea.reasons[1]!] }) })!.kind).toBe('quiet');
  });

  it('does not tell a setup whose test is too old to tell, since it may have failed', () => {
    const setup = idea.reasons[2]!;
    if (setup.kind !== 'setup') throw new Error('the third reason is the setup');
    const old = { ...setup, record: { ...setup.record!, on: '2026-12-18' } };
    expect(compose(withIdea({ reasons: [idea.reasons[1]!, old] }))!.kind).toBe('quiet');
    expect(text(withIdea({ reasons: [idea.reasons[0]!, old] }))).not.toMatch(/setup|Lyra score/);
  });

  it('writes a name as text, never as markup', () => {
    const sent = compose(withIdea({ company: '<b>Harbour</b> & Co' }))!;
    expect(sent.text).toContain('&lt;b&gt;Harbour&lt;/b&gt; &amp; Co');
  });
});
