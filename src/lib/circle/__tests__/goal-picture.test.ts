/**
 * The picture above the daily goal message, and the fewer words under it. Every company and figure is made up.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CURRENCIES } from '@/lib/account';
import { isPng } from '@/lib/notifications/telegram-photo';
import { visibleText } from '@/lib/notifications/telegram-templates';
import { paperBotHref, readPaperBotStart } from '@/lib/trading/paper-bot-link';
import { composeGoalNote, type GoalNoteInput, type GoalPicture, type GoalSet, type Idea, type Reason, type SetupRecord } from '../goal-note';
import { drawGoalPicture, goalPictureElement, PICTURE_WIDTH, pictureHeight } from '../goal-picture';

afterEach(() => vi.unstubAllGlobals());

const APP = 'https://lyra.test';
const close = { source: 'Yahoo Finance', on: '2026-12-23' };
const MOVES = [-18, -3, 0.2, 4, 7, 9, 12, 15, 20];
const record: SetupRecord = { rose: 6, of: 9, days: 20, worst: -18, mark: 'too_early', source: 'Track Record', on: '2026-12-23', moves: MOVES, cost: 0.3 };
const setup = (change: Partial<SetupRecord> = {}): Reason => ({ kind: 'setup', score: 74, word: 'strong setup', source: 'Lyra', on: '2026-12-23', record: { ...record, ...change } });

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
    setup(),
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
const compose = (change: Partial<GoalNoteInput> = {}) => composeGoalNote({ ...input, ...change }, APP, practice)!;
const withReasons = (reasons: Reason[]) => ({ ideas: [{ ...idea, reasons }] });
const words = (text: string) => text.split(/\s+/).filter((word) => /[A-Za-z0-9]/.test(word)).length;

describe('the words under the picture', () => {
  it('read like this on a day with a company', () => {
    const note = compose();
    expect(visibleText(note.caption!)).toBe(`🧭 Lyra goal · Thu 24 Dec
Up A$600 on the day

💡 Harbourline Security (HLSX) US$118.40 (+1.8%)
Same industry as Quillgate, which you hold
• 3 insiders bought US$2.6M (SEC Form 4, 21 Dec)
• Sales for the quarter to 31 Oct up 14% on a year before (SEC 10-Q, 4 Dec)
• Not yet shown to beat simply holding

⚖️ What could go wrong
• Results due 27 Jan can move it sharply either way (Company notice, 23 Dec)

Prices: Yahoo Finance, Wed 23 Dec close
Research, not financial advice · You decide`);
  });

  it('are far fewer than the message that goes alone, which is unchanged', () => {
    const note = compose();
    const full = visibleText(note.text);
    expect(full).toContain('A$2,300 ahead of your path to A$250,000 by June 2034. Up A$600 on the day.');
    expect(full).toContain('6 of 9 strong setups like this were up after costs 20 trading days later, not yet shown to beat simply holding (Track Record, 23 Dec)');
    expect(full).toContain('The worst of those 9 fell 18% (Track Record, 23 Dec)');
    expect(words(full)).toBeGreaterThan(100);
    expect(words(visibleText(note.caption!))).toBeLessThan(words(full) * 0.75);
  });

  it('fit under a Telegram picture, and keep the same button and the same record of what was shown', () => {
    const note = compose();
    expect(visibleText(note.caption!).length).toBeLessThanOrEqual(1_024);
    expect(note.button).toEqual({ text: 'Try it with pretend money', url: `${APP}${paperBotHref('HLSX')}` });
    expect(note.keys).toEqual(['idea/harbourline security', 'https://sec.test/hlsx-4', 'https://sec.test/hlsx-10q']);
  });

  it('never tell anyone what to do with a share', () => {
    expect(visibleText(compose().caption!)).not.toMatch(/\b(buy|sell|add|trim|should)\b/i);
  });

  it('say the test in full when its bars cannot be drawn, so the count is never lost', () => {
    for (const change of [{ moves: undefined }, { moves: MOVES.slice(1) }, { moves: [-18, -3, 0.2, 4, 7, 9, 12, 15, -20] }, { cost: undefined }]) {
      const note = compose(withReasons([idea.reasons[0]!, setup(change)]));
      expect(note.picture!.setups).toBeNull();
      expect(visibleText(note.caption!)).toContain('6 of 9 strong setups like this were up after costs 20 trading days later, not yet shown to beat simply holding (Track Record, 23 Dec)');
      expect(visibleText(note.caption!)).toContain('The worst of those 9 fell 18% (Track Record, 23 Dec)');
    }
  });

  it('say a failed market test as plainly under the picture as in the message', () => {
    const note = compose(withReasons([idea.reasons[0]!, setup({ mark: 'not_passed' })]));
    expect(visibleText(note.caption!)).toContain('• The score has not passed its market test');
  });

  it('keep the worst one in words when nothing else could go wrong', () => {
    const note = compose({ ideas: [{ ...idea, risks: [] }] });
    expect(note.picture!.setups).not.toBeNull();
    expect(visibleText(note.caption!)).toContain('⚖️ What could go wrong\n• The worst of those 9 fell 18% (Track Record, 23 Dec)');
  });
});

describe('what the picture is drawn from', () => {
  it('is the standing and a bar for each past setup, the worst first', () => {
    expect(compose().picture).toEqual({
      day: 'Thu 24 Dec',
      standing: { words: 'Ahead of your path', figure: 'A$2,300', tone: 'good', from: 'Yahoo Finance, Wed 23 Dec close' },
      setups: { symbol: 'HLSX', rose: 6, of: 9, days: 20, moves: MOVES, cost: 0.3, from: 'Track Record, 23 Dec' },
    } satisfies GoalPicture);
  });

  it('says behind as plainly as ahead', () => {
    const behind = compose({ goal: { ...goal, standing: { ...goal.standing!, status: 'behind', difference: -1_850, dayChange: -240 } } });
    expect(behind.picture!.standing).toMatchObject({ words: 'Behind your path', figure: 'A$1,850', tone: 'bad' });
    expect(visibleText(behind.caption!)).toContain('Down A$240 on the day');
  });

  it('is not made on a quiet day, at a weekend, or when the standing cannot be told', () => {
    for (const quiet of [compose({ ideas: [] }), compose({ date: '2026-12-26' }), compose({ own: null })]) {
      expect(quiet.picture).toBeNull();
      expect(quiet.caption).toBeNull();
    }
    const unknown = compose({ goal: { ...goal, standing: null } });
    expect(unknown.kind).toBe('idea');
    expect(unknown.picture).toBeNull();
    expect(unknown.caption).toBeNull();
    expect(visibleText(unknown.text)).toContain('Your total could not be worked out today.');
  });
});

describe('the words in the picture', () => {
  const drawn = (currency: string) => renderToStaticMarkup(goalPictureElement(compose({ goal: { ...goal, currency } }).picture!));

  it('name the money in every currency a person can save, with nothing the built-in font lacks', () => {
    const said: Record<string, string> = { AUD: 'A$2,300', USD: 'US$2,300', CAD: 'CA$2,300', NZD: 'NZ$2,300', EUR: 'EUR 2,300', GBP: 'GBP 2,300', JPY: 'JPY 2,300', SGD: 'SGD 2,300' };
    expect(Object.keys(said).sort()).toEqual([...CURRENCIES].sort());
    for (const [currency, figure] of Object.entries(said)) {
      const markup = drawn(currency);
      expect(markup, currency).toContain(`>${figure}<`);
      expect(markup, currency).toMatch(/^[\x20-\x7E]*$/);
    }
  });

  it('say that the count is after costs, beside the bars', () => {
    const markup = drawn('AUD');
    expect(markup).toContain('>6 of 9 rose<');
    expect(markup).toContain('>20 trading days later, after costs<');
    expect(markup).toContain('>Track Record, 23 Dec<');
  });
});

describe('the picture itself', () => {
  const size = (png: Uint8Array) => {
    const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
    return [view.getUint32(16), view.getUint32(20)];
  };

  it('is drawn on this server as a PNG file, and asks nothing of the web', async () => {
    const asked: string[] = [];
    const read = globalThis.fetch;
    vi.stubGlobal('fetch', async (url: unknown, ...rest: unknown[]) => {
      // The drawing engine reads its own code from a data: address inside the library's file. That is no request
      // to anywhere, so it is let through and not counted; anything else is the web, and is refused.
      if (String(url).startsWith('data:')) return (read as (...args: unknown[]) => Promise<Response>)(url, ...rest);
      asked.push(String(url).slice(0, 120));
      throw new Error('the picture must not use the web');
    });
    const picture = compose().picture!;
    const png = await drawGoalPicture(picture, 15_000);
    expect(png).not.toBeNull();
    expect(isPng(png!)).toBe(true);
    expect(size(png!)).toEqual([PICTURE_WIDTH, pictureHeight(picture)]);
    expect(asked).toEqual([]);
  });

  it('is drawn without bars too, and is then shorter', async () => {
    const picture = compose(withReasons([idea.reasons[0]!])).picture!;
    expect(picture.setups).toBeNull();
    const png = await drawGoalPicture(picture, 15_000);
    expect(isPng(png!)).toBe(true);
    expect(size(png!)[1]).toBeLessThan(pictureHeight(compose().picture!));
  });

  it('gives nothing, and does not throw, when it cannot be drawn in time', async () => {
    expect(await drawGoalPicture(compose().picture!, 0)).toBeNull();
  });
});
