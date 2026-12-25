import { describe, expect, it } from 'vitest';
import { composeStory, renderStoryText, sourcesLine } from '../compose';
import { guardJoinedSentences } from '../guard';
import { previousUsClose } from '../load';
import { buildFacts, type StoryInputs, type StorySignal } from '../build-facts';

const NOW = new Date('2026-12-10T08:00:00Z'); // 7pm in Sydney, Thursday 10 December

const snapshot = (over: Partial<NonNullable<StoryInputs['snapshot']>> = {}): NonNullable<StoryInputs['snapshot']> => ({
  capturedAt: '2026-12-10T07:30:00Z',
  source: 'live',
  regime: 'neutral',
  sp500ChangePct: 0.1,
  nasdaqChangePct: 0.2,
  dowChangePct: 0,
  vixPrice: 15,
  vixChangePct: 1,
  oilChangePct: 0.5,
  yield10yChangePct: 0.2,
  goldChangePct: 0.1,
  ...over,
});

const sig = (symbol: string, change: number, over: Partial<StorySignal> = {}): StorySignal => ({
  symbol,
  companyName: `${symbol} Corp`,
  score: 62,
  scoreDelta: 3,
  status: 'watchlist_setup',
  priceChange1d: change,
  lastUpdated: '2026-12-10T07:00:00Z',
  dataSource: 'live',
  ...over,
});

const base = (over: Partial<StoryInputs> = {}): StoryInputs => ({
  now: NOW,
  timeZone: 'Australia/Sydney',
  snapshot: snapshot(),
  signals: [sig('NVDA', -1.2), sig('AMD', 0.4)],
  held: ['NVDA'],
  watched: [],
  catalysts: [],
  headlines: [],
  official: [],
  crossovers: [],
  previousCloseAt: null,
  ...over,
});

const nvdaEarnings = { id: 'nvda-q3', title: 'NVDA earnings', date: '2026-12-16', dateConfidence: 'confirmed' as const, tickers: ['NVDA'], category: 'earnings', dataSource: 'live' as const };
const headline = (text: string, hoursAgo = 3) => ({ headline: text, source: 'Reuters', url: 'https://example.com/a', at: new Date(NOW.getTime() - hoursAgo * 3_600_000).toISOString() });

describe('golden days', () => {
  it('a quiet day with a held name tells a short, sourced story', () => {
    const story = composeStory(base({ catalysts: [nvdaEarnings] }));
    expect(story.enough).toBe(true);
    expect(story.beats.map((b) => b.facts.length > 0)).toEqual([true, false, false, true, true]);
    expect(story.beats[1].emptyNote).toBe('No clear reason in what Lyra reads.');
    const text = renderStoryText(story);
    expect(text).toContain('NVDA (held): score 62 (+3), watchlist setup, -1.2% on the day.');
    expect(text).toContain('Wed, 16 Dec: NVDA earnings (confirmed).');
    expect(text).not.toMatch(/watchlist_setup/);
  });

  it('a big index move with a market headline puts the quoted headline in "why"', () => {
    const story = composeStory(base({ snapshot: snapshot({ sp500ChangePct: -2.1, nasdaqChangePct: -2.9, vixChangePct: 22 }), headlines: [headline('Wall Street slides as Treasury yields jump')] }));
    const why = story.beats[1].facts;
    expect(why).toHaveLength(1);
    expect(why[0].text).toBe('Reported as: “Wall Street slides as Treasury yields jump” - Reuters, Thu, 10 Dec, 4:00 pm.');
    expect(why[0].source).toEqual({ name: 'Reuters', url: 'https://example.com/a', publishedAt: '2026-12-10T05:00:00.000Z' });
    expect(story.beats[0].facts.map((f) => f.kind)).toEqual(['index_move', 'regime', 'cross_asset']);
  });

  it('a name whose move is not known is never the biggest move, never 0.0%, and is said to be not read', () => {
    const story = composeStory(base({ signals: [sig('NVDA', Number.NaN), sig('AMD', -6.4)], held: ['NVDA', 'AMD'] }));
    const moved = story.beats.flatMap((beat) => beat.facts).filter((fact) => fact.kind === 'name_move');
    expect(moved.map((fact) => fact.symbols)).toEqual([['AMD']]);
    const text = renderStoryText(story);
    expect(text).toContain("NVDA (held): score 62 (+3), watchlist setup, day's move not read.");
    expect(text).not.toMatch(/NVDA[^.]*0\.0%|NaN/);
    // With no move known for any name there is no biggest move to tell.
    const none = composeStory(base({ signals: [sig('NVDA', Number.NaN)] }));
    expect(none.beats.flatMap((beat) => beat.facts).some((fact) => fact.kind === 'name_move')).toBe(false);
  });

  it('a held name that moves with no headline says there is no clear reason, and invents none', () => {
    const story = composeStory(base({ signals: [sig('NVDA', -6.4)], headlines: [headline('Local bakery wins award')] }));
    expect(story.beats[0].facts.some((f) => f.kind === 'name_move' && f.text.startsWith('NVDA -6.4% on the day'))).toBe(true);
    expect(story.beats[1].facts).toEqual([]);
    expect(renderStoryText(story)).toContain('No clear reason in what Lyra reads.');
  });

  it('a held name that moves with its own headline is explained by it', () => {
    const story = composeStory(base({ signals: [sig('NVDA', -6.4, { companyName: 'Nvidia Corp' })], headlines: [headline('Nvidia shares fall after export curbs widen')] }));
    expect(story.beats[1].facts.map((f) => f.kind)).toEqual(['headline']);
    expect(story.beats[1].facts[0].symbols).toEqual(['NVDA']);
  });

  it('a stale headline (older than 36 hours) is not used', () => {
    const story = composeStory(base({ signals: [sig('NVDA', -6.4)], headlines: [headline('Nvidia shares fall', 48)] }));
    expect(story.beats[1].facts).toEqual([]);
  });

  it('a visitor with no book gets the scan, not made-up holdings', () => {
    const story = composeStory(base({ held: [], watched: [], signals: [sig('NVDA', -4.2), sig('AMD', 0.4)] }));
    const yours = story.beats[3];
    expect(yours.facts).toEqual([]);
    expect(yours.emptyNote).toMatch(/add holdings or a watchlist/);
    expect(story.beats[0].facts.find((f) => f.kind === 'name_move')?.text).toContain('the biggest move on the scan');
  });

  it('a macro release day shows the official release as the reason', () => {
    const story = composeStory(base({ snapshot: snapshot({ sp500ChangePct: -1.4 }), official: [{ id: 'cpi-nov', title: 'Consumer Price Index, November', publisher: 'US Bureau of Labor Statistics', url: 'https://www.bls.gov/cpi/', at: '2026-12-10T01:30:00Z' }] }));
    expect(story.beats[1].facts.map((f) => f.kind)).toEqual(['macro_release']);
    expect(story.sources.map((s) => s.name)).toContain('US Bureau of Labor Statistics');
  });

  it('a feed outage (no snapshot, no headlines) says what is missing and tells nothing', () => {
    const story = composeStory(base({ snapshot: null, signals: [], held: [], headlines: [] }));
    expect(story.enough).toBe(false);
    expect(renderStoryText(story)).toBe('Not enough to tell a story today.');
  });

  it('a sample or unavailable snapshot is never reported as a move', () => {
    for (const source of ['sample', 'unavailable'] as const) {
      expect(buildFacts(base({ snapshot: snapshot({ source }) })).some((f) => f.kind === 'index_move')).toBe(false);
    }
  });

  it('times are in the reader\'s zone, not UTC', () => {
    const syd = composeStory(base({ snapshot: snapshot({ sp500ChangePct: -1.4 }) })).beats[0].facts[0].text;
    const nyc = composeStory(base({ timeZone: 'America/New_York', snapshot: snapshot({ sp500ChangePct: -1.4 }) })).beats[0].facts[0].text;
    expect(syd).toContain('Thu, 10 Dec, 6:30 pm');
    expect(nyc).toContain('Thu, 10 Dec, 2:30 am');
  });

  it('names how many sources it drew on, each with a link', () => {
    const story = composeStory(base({ catalysts: [nvdaEarnings], snapshot: snapshot({ sp500ChangePct: -2 }), headlines: [headline('Wall Street slides as yields jump')] }));
    expect(story.sourceCount).toBe(story.sources.length);
    expect(sourcesLine(story)).toMatch(/^Drew on \d+ sources: /);
    expect(story.sources.every((s) => s.url)).toBe(true);
  });

  const CROSS = (kind: 'symbol' | 'theme', id: string, k = 3) => ({
    subject: { kind, id },
    windowEnd: '2026-12-09',
    windowTradingDays: 10,
    k,
    families: [
      { family: 'filings' as const, reading: 'A new 13D', sources: [{ name: 'SEC EDGAR', url: 'https://www.sec.gov/x', readAt: '2026-12-09T20:00:00Z' }] },
      { family: 'awards' as const, reading: 'A contract award', sources: [{ name: 'USAspending', url: 'https://usaspending.gov/y', readAt: '2026-12-09T22:00:00Z' }] },
      { family: 'news' as const, reading: 'Coverage', sources: [{ name: 'The Verge', url: 'https://theverge.com/z', readAt: '2026-12-09T23:00:00Z' }] },
    ],
    wording: 'N sources active',
  });
  const agree = (story: ReturnType<typeof composeStory>) => story.beats.find((b) => b.beat === 'agree')!;

  it('a crossover on a held name sits in its own beat, quotes the listed families, and the date in the reader\'s day', () => {
    const story = composeStory(base({ crossovers: [CROSS('symbol', 'NVDA')] }));
    const fact = agree(story).facts.find((f) => f.kind === 'crossover');
    expect(fact?.text).toBe('3 sources active on NVDA in the 10 trading days to Wed, 9 Dec: company filings, contract awards, news.');
    expect(fact?.text).not.toMatch(/hype|will|expect|bullish|bearish|2026-12-09/i);
    expect([fact?.source.url, ...(fact?.moreSources ?? []).map((s) => s.url)]).toEqual(['https://www.sec.gov/x', 'https://usaspending.gov/y', 'https://theverge.com/z']);
    // Each source keeps its own read time, not the newest one's.
    expect([fact?.source.readAt, ...(fact?.moreSources ?? []).map((x) => x.readAt)]).toEqual(['2026-12-09T20:00:00Z', '2026-12-09T22:00:00Z', '2026-12-09T23:00:00Z']);
    expect(story.beats.find((b) => b.beat === 'yours')!.facts.some((f) => f.kind === 'crossover')).toBe(false);
  });

  it('a crossover on a name outside the book is left out; a theme is shown by name in the same own beat, not under "why"', () => {
    const story = composeStory(base({ crossovers: [CROSS('symbol', 'ZZZZ'), CROSS('theme', 'uranium-mining')] }));
    const facts = agree(story).facts;
    expect(facts).toHaveLength(1);
    expect(facts[0].text).toContain('on Uranium mining in the');
    expect(facts[0].text).not.toContain('uranium-mining');
    expect(story.beats.find((b) => b.beat === 'why')!.facts.some((f) => f.kind === 'crossover')).toBe(false);
  });

  it('uses https links only: an http or script link is not used, and a family left with none is not listed', () => {
    const c = CROSS('symbol', 'NVDA', 2);
    c.families[2].sources[0].url = 'http://theverge.com/z';
    c.families[1].sources[0].url = 'javascript:alert(1)';
    const story = composeStory(base({ crossovers: [{ ...c, k: 1 }] }));
    const fact = agree(story).facts[0];
    expect(fact.text).toContain('1 source active on NVDA');
    expect(fact.text).toContain('company filings.');
    expect([fact.source.url, ...(fact.moreSources ?? []).map((s) => s.url)]).toEqual(['https://www.sec.gov/x']);
  });

  it('drops a crossover whose k differs from the families it can list, so it never says "5 sources" and names two', () => {
    const story = composeStory(base({ crossovers: [CROSS('symbol', 'NVDA', 5)] }));
    expect(agree(story).facts).toEqual([]);
    expect(agree(story).emptyNote).toBe('No names or themes where several independent sources agree yet.');
  });

  it('is deterministic: the same inputs give the same story', () => {
    expect(composeStory(base({ catalysts: [nvdaEarnings] }))).toEqual(composeStory(base({ catalysts: [nvdaEarnings] })));
  });
});

describe('the join guard', () => {
  const facts = buildFacts(base({ snapshot: snapshot({ sp500ChangePct: -2.1 }), headlines: [headline('Wall Street slides as Treasury yields jump')], catalysts: [nvdaEarnings] }));
  const id = (kind: string) => facts.find((f) => f.kind === kind)!.id;

  it('keeps a sentence that uses only its facts', () => {
    const fact = facts.find((f) => f.kind === 'index_move')!;
    const r = guardJoinedSentences([{ text: fact.text, factIds: [fact.id] }], facts);
    expect(r.rejected).toEqual([]);
  });

  it.each([
    ['no fact id', { text: 'Stocks fell.', factIds: [] }, 'no_fact'],
    ['an unknown fact id', { text: 'Stocks fell.', factIds: ['nope'] }, 'unknown_fact'],
    ['an invented number', { text: 'The S&P 500 fell 9.9%.', factIds: ['index_move'] }, 'new_number'],
    ['a name that is not in the facts', { text: 'TSLA also fell.', factIds: ['index_move'] }, 'new_name'],
    ['a cause with no quoted source', { text: 'Stocks fell because of rate fears.', factIds: ['index_move'] }, 'cause_without_source'],
    ['advice', { text: 'You should buy the dip.', factIds: ['index_move'] }, 'advice'],
    ['empty text', { text: '  ', factIds: ['index_move'] }, 'empty'],
  ])('rejects %s', (_n, sentence, reason) => {
    const mapped = { ...sentence, factIds: sentence.factIds.map((f) => (f === 'index_move' ? id('index_move') : f)) };
    expect(guardJoinedSentences([mapped], facts).rejected.map((x) => x.reason)).toEqual([reason]);
  });

  it('allows a cause only when it quotes the attached headline', () => {
    const h = facts.find((f) => f.kind === 'headline')!;
    const ok = guardJoinedSentences([{ text: `Reported: “${h.quote}”.`, factIds: [h.id] }], facts);
    expect(ok.rejected).toEqual([]);
  });

  it("does not let the model's own cause ride next to a real quote", () => {
    const h = facts.find((f) => f.kind === 'headline')!;
    const r = guardJoinedSentences([{ text: `Stocks fell because of tariffs, Reuters reported “${h.quote}”.`, factIds: [h.id] }], facts);
    expect(r.rejected.map((x) => x.reason).length).toBe(1);
    const own = guardJoinedSentences([{ text: `Reported: “${h.quote}” - stocks moved because of this, as reported.`, factIds: [h.id] }], facts);
    expect(own.rejected.map((x) => x.reason)).toEqual(['cause_without_source']);
  });

  it.each([
    ['a company the facts never name', 'Tesla jumped, as reported.'],
    ['a new noun in lower case', 'Rate fears reported today.'],
    ['a short new noun: war', 'The S&P 500 fell on war, as reported.'],
    ['a short new verb: cut', 'Stocks cut gains, as reported.'],
    ['a short new noun at the start: Ban', 'Ban reported today.'],
  ])('rejects %s', (_n, text) => {
    const f = facts.find((x) => x.kind === 'index_move')!;
    expect(guardJoinedSentences([{ text, factIds: [f.id] }], facts).rejected.map((x) => x.reason)).toEqual(['new_name']);
  });
});

describe('the facts only tell what is live and in time', () => {
  it('a headline matches a company by whole name or ticker, never by a substring', () => {
    const signals = [sig('META', -4, { companyName: 'Meta Platforms Inc' })];
    const none = buildFacts(base({ signals, held: ['META'], headlines: [headline('Metals slump as copper falls'), headline('Advanced economies slow')] }));
    expect(none.filter((f) => f.kind === 'headline')).toEqual([]);
    const some = buildFacts(base({ signals, held: ['META'], headlines: [headline('Meta Platforms faces an EU probe')] }));
    expect(some.filter((f) => f.kind === 'headline')).toHaveLength(1);
  });

  it('a headline published before the previous close cannot explain today', () => {
    const snap = snapshot({ sp500ChangePct: -2.1 });
    const old = headline('Wall Street slides as yields jump', 20);
    const closeAt = new Date(NOW.getTime() - 10 * 3_600_000).toISOString();
    expect(buildFacts(base({ snapshot: snap, headlines: [old], previousCloseAt: closeAt })).some((f) => f.kind === 'headline')).toBe(false);
    expect(buildFacts(base({ snapshot: snap, headlines: [headline('Wall Street slides as yields jump', 3)], previousCloseAt: closeAt })).some((f) => f.kind === 'headline')).toBe(true);
  });

  it('sample signals and catalysts make no facts', () => {
    const facts = buildFacts(base({ signals: [sig('NVDA', -9, { dataSource: 'sample' })], catalysts: [{ ...nvdaEarnings, dataSource: 'sample' as const }] }));
    expect(facts.some((f) => f.kind === 'name_move' || f.kind === 'catalyst' || f.kind === 'name_read')).toBe(false);
  });

  it('counts days to a catalyst on the reader calendar day, not from a stored number', () => {
    // 2026-12-16 is six calendar days after Thu 10 Dec in Sydney.
    const facts = buildFacts(base({ catalysts: [nvdaEarnings] }));
    expect(facts.find((f) => f.kind === 'catalyst')?.values.daysUntil).toBe(6);
  });
});

describe('a short function word is still allowed', () => {
  it('keeps "the", "of" and "is" in a join of the facts', () => {
    const facts = buildFacts(base({ snapshot: snapshot({ sp500ChangePct: -2.1 }) }));
    const f = facts.find((x) => x.kind === 'index_move')!;
    expect(guardJoinedSentences([{ text: `${f.text} It is the S&P 500.`, factIds: [f.id] }], facts).rejected).toEqual([]);
  });
});

describe('a headline from the session itself is told after the close, in any reader zone', () => {
  const during = { headline: 'Wall Street slides as yields jump', source: 'Reuters', url: 'https://example.com/a', at: '2026-12-10T20:00:00Z' }; // 15:00 New York, Thursday
  const before = { ...during, headline: 'Old news about yields', at: '2026-12-09T15:00:00Z' }; // before Wednesday close
  it.each([
    ['18:30 New York, Thursday', '2026-12-10T23:30:00Z'],
    ['08:00 Sydney, Friday', '2026-12-10T21:00:00Z'],
  ])('at %s', (_name, iso) => {
    const now = new Date(iso);
    const snap = snapshot({ sp500ChangePct: -2, capturedAt: '2026-12-10T21:05:00Z' });
    const facts = buildFacts(base({ now, snapshot: snap, headlines: [during, before], previousCloseAt: previousUsClose(now) }));
    const told = facts.filter((f) => f.kind === 'headline').map((f) => f.text);
    expect(told.some((x) => x.includes('Wall Street slides'))).toBe(true);
    expect(told.some((x) => x.includes('Old news'))).toBe(false);
  });
});

describe('a Friday headline is still told on the Tuesday after a holiday Monday', () => {
  it('80 hours on, because the window is the close before the session, not a fixed age', () => {
    const now = new Date('2027-01-18T21:00:00Z'); // Tuesday 08:00 Sydney
    const friday = { headline: 'Wall Street slides as yields jump', source: 'Reuters', url: 'https://example.com/a', at: '2027-01-15T20:00:00Z' };
    const facts = buildFacts(base({ now, snapshot: snapshot({ sp500ChangePct: -2, capturedAt: '2027-01-15T21:05:00Z' }), headlines: [friday], previousCloseAt: previousUsClose(now) }));
    expect(facts.some((f) => f.kind === 'headline')).toBe(true);
    const noClose = buildFacts(base({ now, snapshot: snapshot({ sp500ChangePct: -2, capturedAt: '2027-01-15T21:05:00Z' }), headlines: [friday], previousCloseAt: null }));
    expect(noClose.some((f) => f.kind === 'headline')).toBe(false); // without a close, the 36 hour cap still applies
  });
});

describe('when a fact was read', () => {
  it('keeps an event to come apart from when its date was read', () => {
    const event = (readAt?: string | null) => buildFacts(base({ catalysts: [{ ...nvdaEarnings, readAt }] })).find((f) => f.kind === 'catalyst')!;
    expect(event('2026-12-09T20:00:00Z').observedAt).toBe('2026-12-09T20:00:00Z');
    expect(event('2026-12-09T20:00:00Z').values.date).toBe('2026-12-16');
    expect(event(null).observedAt).toBe('');
    expect(event().observedAt).toBe('');
  });

  it('keeps the two newest headlines, newest first, by when they were published', () => {
    const heads = [30, 2, 9].map((hours) => ({ ...headline(`Wall Street slides ${hours}`, hours), url: `https://example.com/${hours}` }));
    const why = buildFacts(base({ snapshot: snapshot({ sp500ChangePct: -2.1 }), headlines: heads })).filter((f) => f.kind === 'headline');
    expect(why.map((f) => f.source.url)).toEqual(['https://example.com/2', 'https://example.com/9']);
    expect(why.map((f) => f.observedAt)).toEqual(['', '']);
    expect(why[0]!.source.publishedAt).toBe(heads[1]!.at);
  });
});

describe('the day each figure is from', () => {
  const moved = (over: Partial<NonNullable<StoryInputs['snapshot']>>) =>
    buildFacts(base({ snapshot: snapshot({ sp500ChangePct: 1.2, nasdaqChangePct: 1.8, dowChangePct: 0.4, ...over }) })).filter((f) => f.beat === 'moved').map((f) => f.text);
  const days = { sp500: '2026-12-09', nasdaq: '2026-12-09', dow: '2026-12-09' };

  it('names the close the indices share, not when Lyra read them', () => {
    expect(moved({ days, movingAt: {} })[0]).toBe('S&P 500 +1.2%, Nasdaq +1.8%, Dow +0.4% at the Wed 9 Dec close.');
    expect(moved({ days })[0]).toBe('S&P 500 +1.2%, Nasdaq +1.8%, Dow +0.4% on Wed 9 Dec.');
  });

  it('gives each index its own when they differ, and a trading time while one is still moving', () => {
    expect(moved({ days: { ...days, dow: '2026-12-08' }, movingAt: {} })[0]).toBe(
      'S&P 500 +1.2% at the Wed 9 Dec close, Nasdaq +1.8% at the Wed 9 Dec close, Dow +0.4% at the Tue 8 Dec close.',
    );
    const at = '2026-12-09T15:30:00Z';
    expect(moved({ days, movingAt: { sp500: at, nasdaq: at, dow: at } })[0]).toMatch(/Dow \+0\.4% at Thu, 10 Dec, 2:30\s?am\.$/);
  });

  it('says it was read then when no day was kept', () => {
    expect(moved({})[0]).toMatch(/Dow \+0\.4% read Thu, 10 Dec, 6:30\s?pm\.$/);
  });

  it('dates an unusual move by its own day, and claims a close only where the snapshot can tell', () => {
    expect(moved({ vixChangePct: 22, days: { ...days, vix: '2026-12-08' }, movingAt: {} }).at(-1)).toBe('VIX +22.0% on Tue 8 Dec.');
    expect(moved({ goldChangePct: 3, days: { ...days, gold: '2026-12-09' }, movingAt: {} }).at(-1)).toBe('Gold +3.0% at the Wed 9 Dec close.');
  });

  it("dates a name's move and score, and gives no read time for a row whose time is its price's", () => {
    const told = (over: Partial<StorySignal>) => buildFacts(base({ signals: [sig('NVDA', -6.4, over)] })).filter((f) => f.symbols.includes('NVDA'));
    const [move, read] = told({ move: { day: '2026-12-09', open: false }, scoreDay: '2026-12-09', readAt: null });
    expect(move.text).toBe('NVDA -6.4% on Wed 9 Dec, the biggest move among the names you hold or watch.');
    expect(read.text).toBe('NVDA (held): score 62 (+3), watchlist setup, -6.4% on Wed 9 Dec.');
    expect([move.observedAt, read.observedAt]).toEqual(['', '']);
    const [, open] = told({ move: { day: '2026-12-09', open: true }, scoreDay: '2026-12-08' });
    expect(open.text).toBe('NVDA (held): score 62 (+3) at the Tue 8 Dec close, watchlist setup, -6.4% in the Wed 9 Dec session so far.');
  });
});
