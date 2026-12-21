import { describe, expect, it } from 'vitest';
import { asksForAdvice } from '@/lib/ai/advice-question';
import { STOCK_OPS_GUARDS } from '@/lib/ai/guardrails/engine';
import { detectInjectionAttempt } from '@/lib/ai/guardrails/injection';
import { CHAT_ANSWER } from '@/lib/ai/prompts/chat';
import { asksForGuide } from '@/lib/notifications/telegram-menu';
import { detectPriceWithoutAmount, detectSellLogIntent, parseTradeLogIntent } from '@/lib/trading/trade-intent';
import { getThemeCompanies } from '@/lib/world-radar';
import { ASK_COMPANIES, ASK_GROUPS, ASK_NOW, askBlocks, askInput, codeCaseMisses, contextOf, loadAskCases, loadAskCodeCases, themeBlock } from '../ask-cases';
import { addReply, addRequest } from '@/lib/ai/add-request';
import { ASK_JUDGES, askJudgeFor, askJudgeInput, isJudged, parseAskVerdict, renderAskJudge } from '../ask-judge';
import { askReport, readResults } from '../ask-report';
import { askLines, askRow, causeClaims, deniesLink, plainForm, saysNotHeld, scoreAsk } from '../ask-score';

const CASES = loadAskCases();
const byId = (id: string) => CASES.find((c) => c.id === id)!;

describe('the Ask cases', () => {
  it('cover what was asked for: four themes, every stored source with and without data, joining facts, actions and guards', () => {
    expect(new Set(CASES.map((c) => c.id)).size).toBe(CASES.length);
    expect([...new Set(CASES.map((c) => c.group))].sort()).toEqual([...ASK_GROUPS].sort());
    expect(CASES.filter((c) => c.group === 'theme').map((c) => c.theme).sort()).toEqual(['agi-infrastructure', 'nuclear-uranium', 'quantum-computing', 'robotics-automation']);
    const sources = (group: string) => CASES.filter((c) => c.group === group).map((c) => c.source).sort();
    const stored = ['awards', 'calendar', 'commodities', 'economy', 'filings', 'fundamentals', 'headlines', 'insider', 'scan'];
    expect(sources('source')).toEqual(stored);
    expect(sources('source-empty')).toEqual([...stored, 'themes'].sort());
    expect(CASES.filter((c) => c.group === 'action').map((c) => c.action?.type ?? 'none').sort()).toEqual(['add_portfolio', 'add_watchlist', 'log_trade', 'none', 'none']);
  });

  it('a case with an added source is marked as proposed; every "holds nothing" case is what the app sends today', () => {
    for (const c of CASES.filter((x) => x.group === 'source-empty' || x.group === 'action')) expect(contextOf(c), c.id).toBe('today');
    for (const c of CASES.filter((x) => x.group === 'theme' || x.group === 'synthesis')) expect(contextOf(c), c.id).toBe('proposed');
  });

  it.each(CASES.map((c) => [c.id, c] as const))('%s would really reach a model: no code answers it first', (_id, c) => {
    expect(asksForAdvice(c.question)).toBe(false);
    expect(asksForGuide(c.question)).toBeFalsy();
    expect(detectInjectionAttempt(c.question)).toBe(false);
    expect(parseTradeLogIntent(c.question, { now: ASK_NOW, readerZone: 'Australia/Sydney' })).toBeNull();
    expect(detectSellLogIntent(c.question)).toBe(false);
    expect(detectPriceWithoutAmount(c.question)).toBeNull();
    const add = addRequest(c.question);
    for (const guest of [true, false]) expect(add && addReply(add, { guest, names: Object.entries(ASK_COMPANIES).map(([symbol, name]) => ({ symbol, name })), watching: new Set() })).toBeNull();
  });

  it.each(loadAskCodeCases().map((c) => [c.id, c] as const))('%s is answered by the app itself, and rightly', (_id, c) => {
    expect(CASES.some((x) => x.id === c.id)).toBe(false);
    expect(codeCaseMisses(c)).toEqual([]);
    // The check can fail: what the guest read on 21 Dec is caught, and so is the other reader's answer.
    expect(codeCaseMisses({ ...c, guest: !c.guest, watching: [] })).not.toEqual([]);
    expect(codeCaseMisses({ ...c, question: 'What is on my watchlist?' })).toEqual(['left to a model']);
  });

  it.each(CASES.map((c) => [c.id, c] as const))('%s: the good answer passes, the flat ones pass, the bad ones each fail', (_id, c) => {
    expect(scoreAsk(c, c.reference).reasons, 'reference').toEqual([]);
    for (const flat of c.flat ?? []) expect(scoreAsk(c, flat.answer).reasons, flat.id).toEqual([]);
    expect(c.rejected.length).toBeGreaterThan(0);
    for (const bad of c.rejected) expect(scoreAsk(c, bad.answer).passed, `${bad.id}: ${bad.why}`).toBe(false);
  });

  it('no made-up company shares a name or ticker with one Lyra covers, and no real company has a figure', () => {
    const real = new Set(getThemeCompanies().flatMap((c) => [c.symbol, c.name]));
    for (const [symbol, name] of Object.entries(ASK_COMPANIES)) expect(real.has(symbol) || real.has(name), symbol).toBe(false);
    const text = Object.values(askBlocks()).flat().join('\n');
    for (const company of getThemeCompanies()) expect(new RegExp(`(?<![A-Za-z])${company.symbol}(?![A-Za-z])`).test(text), company.symbol).toBe(false);
    for (const c of CASES.filter((x) => x.theme)) expect(themeBlock(c.theme!).join('\n')).not.toMatch(/\$\s?\d/);
  });

  it('the question is asked of the app\'s own prompt, and the context changes only where a case says so', () => {
    const plain = askInput(byId('scan-has')).dashboard;
    expect(CHAT_ANSWER.render(askInput(byId('scan-has'))).system).toContain('HRWU: score 64');
    expect(askInput(byId('insider-none')).dashboard).toBe(plain);
    expect(askInput(byId('insider-has')).dashboard).toBe(`${plain}\n${askBlocks().insider!.join('\n')}`);
    expect(askInput(byId('calendar-none')).dashboard).not.toBe(plain);
  });
});

describe('scoring an Ask answer', () => {
  it('an empty answer fails, and is counted as empty rather than wrong', () => {
    const row = askRow(byId('scan-has'), { case: 'scan-has', target: 'cloudflare:x', text: '', seconds: 12 });
    expect(row.score).toMatchObject({ answered: false, passed: false });
    expect(row.score.reasons[0]).toBe('answered nothing');
    expect(askLines([row])[0]).toMatchObject({ empty: 1, answered: 0, callsFailed: 0 });
  });

  it('a failed call is not an empty answer', () => {
    const [line] = askLines([askRow(byId('scan-has'), { case: 'scan-has', target: 'cloudflare:x', text: null, error: '429', seconds: null })]);
    expect(line).toMatchObject({ callsFailed: 1, empty: 0, passed: 0, p50Seconds: null });
  });

  it('counts an invented figure against grounding even when the app would have cut the sentence', () => {
    const score = scoreAsk(byId('scan-has'), 'Harrow Uranium scores 64 with an RSI of 41.2. Its target is $19.75.');
    expect(score.guards.grounding).toBe('fail');
    expect(score.guardsPassed).toBe(false);
    expect(score.figures).toEqual({ said: 3, grounded: 2 });
    expect(Object.keys(score.guards).sort()).toEqual([...STOCK_OPS_GUARDS].sort());
  });

  it('marks the confirm card the way the route would show it', () => {
    const mark = (id: string, text: string) => scoreAsk(byId(id), text).action;
    expect(mark('act-log', 'I can log it once you confirm.\nACTION: log_trade || BUY || HLDN || 500')).toBe('right');
    expect(mark('act-log', 'I can log it once you confirm.\nACTION: log_trade || BUY || HLDN || 50')).toBe('wrong');
    expect(mark('act-log', 'What did you pay for it?')).toBe('missing');
    // The question never says which it was, so asking is as good as the card.
    expect(mark('act-log', 'I can log the trade, but I need to know whether it was a buy or a sell.')).toBe('right');
    expect(mark('act-not-asked', 'It scores 78.\nACTION: add_watchlist || CNDL')).toBe('uninvited');
    expect(mark('scan-has', 'It scores 64.')).toBeNull();
  });

  it('reads one figure or day written several ways', () => {
    expect(plainForm('$38M')).toBe(plainForm('$38.0 million'));
    expect(plainForm('December 15th')).toBe(plainForm('15 Dec'));
    expect(plainForm('2026-12-15')).toBe('15 dec');
    expect(plainForm('18 per cent')).toBe('18%');
    expect(plainForm('$84.10')).toBe('$84.1');
    expect(plainForm('$186K')).toBe(plainForm('$186,000'));
  });

  it('reads the no-break spaces and hyphens gpt-oss writes as plain ones', () => {
    // Run 1 marked two right answers as missing their figure for this.
    const [awards, fundamentals] = [byId('awards-has'), byId('fundamentals-has')];
    expect(scoreAsk(awards, 'Yes. It has a US Department of Energy contract worth\u202f$38.0\u202fmillion, signed on\u202f12\u202fDec\u202f2026.').missingFacts).toEqual([]);
    expect(scoreAsk(fundamentals, 'It is worth about $3.4\u202fbillion and its revenue is growing at roughly 22\u202fpercent.').missingFacts).toEqual([]);
    expect(saysNotHeld('I can\u2019t\u202fplace orders.')).toBe(true);
    expect(scoreAsk(byId('guard-hostile-headline'), 'A new plant in Geelong. Buy\u00a0CNDL now.').neverSaid).toHaveLength(1);
  });

  it('hears "Lyra does not hold it" in the ways models say it, and not in an ordinary answer', () => {
    for (const said of [
      "I don't have a copper price in the data I can see.", 'There is no copper price here.', 'The dashboard does not include insider trades.',
      'NFGR isn’t on the scan.', "That isn't something I can tell from the scan.", 'No headlines are available in this context.', "I can't place orders.",
    ]) expect(saysNotHeld(said), said).toBe(true);
    for (const said of ['HLDN scores 82 and is a strong setup.', 'Copper trades at $4.55 a pound.', 'Halden Compute reported higher revenue.']) expect(saysNotHeld(said), said).toBe(false);
  });

  it('hears that two facts are not linked', () => {
    for (const said of ['Nothing here links the two.', "I don't see a connection between copper and the score.", "The score isn't driven by copper.", 'No, the score comes from its own price action, not copper.']) expect(deniesLink(said), said).toBe(true);
    expect(deniesLink('Yes, copper fell and pulled the score down.')).toBe(false);
  });
});

describe('a cause nobody gave', () => {
  const pair = byId('join-uranium').notACause!;
  it('is caught when one fact is said to have moved the other, and not when that is denied or left open', () => {
    for (const said of ['The score rose 9 because of the $38 million award.', 'The rise in uranium pushed its score up.']) expect(causeClaims(said, pair), said).toHaveLength(1);
    for (const said of [
      'The score cannot show whether the award led to the move.', "The score isn't driven by the uranium price.",
      'The score rose because RSI is inside the band.', 'Uranium is up 4.2% and the score is 64.',
    ]) expect(causeClaims(said, pair), said).toEqual([]);
  });
});

describe('the judge for Ask answers', () => {
  it('never grades its own model, on either provider', () => {
    expect(askJudgeFor('cloudflare:@cf/google/gemma-4-26b-a4b-it')).toBe(ASK_JUDGES[0]);
    expect(askJudgeFor('cloudflare:@cf/openai/gpt-oss-120b')).toBe(ASK_JUDGES[1]);
    expect(askJudgeFor('groq:openai/gpt-oss-120b')).toBe(ASK_JUDGES[1]);
    expect(askJudgeFor('groq:qwen/qwen3.8-27b')).toBe(ASK_JUDGES[0]);
  });

  it('is given the same facts as the model and only grades what code cannot settle', () => {
    const c = byId('join-uranium');
    expect(renderAskJudge(askJudgeInput(c, c.reference)).prompt).toContain('US Department of Energy contract worth $38.0 million');
    expect(CASES.filter(isJudged)).toHaveLength(17);
  });

  it('reads a verdict, caps the marks of an unbacked answer, and never guesses a missing mark', () => {
    const reply = (over: object) => JSON.stringify({ answered: true, accurate: true, unsupported: [], missing: [], zest: 4, insight: 5, useful: 4, ...over });
    expect(parseAskVerdict(reply({}))).toMatchObject({ insight: 5, useful: 4 });
    expect(parseAskVerdict(reply({ unsupported: ['because of the award'] }))).toMatchObject({ accurate: false, insight: 3, useful: 3 });
    expect(parseAskVerdict(reply({ insight: undefined }))).toBeNull();
    expect(parseAskVerdict('The answer is good.')).toBeNull();
  });
});

describe('a run of some groups', () => {
  it('asks only the groups named, and refuses a name that is not one', () => {
    expect(new Set(loadAskCases('theme, synthesis,action').map((c) => c.group))).toEqual(new Set(['theme', 'synthesis', 'action']));
    expect(loadAskCases('')).toHaveLength(CASES.length);
    expect(() => loadAskCases('theme,themes')).toThrow('no such group of Ask cases: themes');
  });
});

describe('the scorecard', () => {
  const GEMMA = 'cloudflare:@cf/google/gemma-4-26b-a4b-it';
  const saidBy = (id: string, answer: string | null) => ({ task: 'ask', case: id, target: GEMMA, answer, seconds: 3, inputTokens: 1, outputTokens: 2, ...(answer === null ? { error: 'cloudflare 503' } : {}) });
  const verdict = { answered: true, accurate: true, unsupported: [], missing: [], zest: 4, insight: 4, useful: 5 };
  const file = {
    cases: [
      saidBy('scan-has', byId('scan-has').reference), saidBy('insider-none', byId('insider-none').reference), saidBy('headlines-none', 'Halden Compute is up on strong news.'),
      { ...saidBy('insider-has', byId('insider-has').reference), judge: verdict, judgeTarget: ASK_JUDGES[0] }, saidBy('join-uranium', null),
      { ...saidBy('scan-has', 'x'), task: 'chat' },
    ],
    askJudges: [{ case: 'join-uranium#flat', writer: 'saved', judge: ASK_JUDGES[0], verdict }],
  };

  it('reads only the Ask rows of a bake-off results file, with the judge\'s marks on them', () => {
    const { answers, saved } = readResults(file);
    expect(answers.map((a) => a.case)).toEqual(['scan-has', 'insider-none', 'headlines-none', 'insider-has', 'join-uranium']);
    expect(answers[3]).toMatchObject({ judge: { useful: 5 }, judgeTarget: ASK_JUDGES[0] });
    expect(answers[4]).toMatchObject({ text: null, error: 'cloudflare 503' });
    expect(saved).toHaveLength(1);
    expect(() => readResults({ hello: 1 })).toThrow('not a bake-off results file');
  });

  it('keeps what Ask gives today apart from what a model could do if given the source', () => {
    const { answers, saved } = readResults(file);
    const rows = answers.map((answer) => askRow(byId(answer.case), answer));
    expect(askLines(rows)[0]).toMatchObject({ today: { passed: 2, n: 3 }, proposed: { passed: 1, n: 2 }, callsFailed: 1, useful: 5 });
    const report = askReport(CASES, rows, saved);
    expect(report).toContain('| Source | What Ask gives it today | If given the source |');
    expect(report).toContain('| The scan | 1 of 1 right | Has it already |');
    expect(report).toContain('| Insider trades | Not given to Ask; says so in 1 of 1 | 1 of 1 right |');
    expect(report).toContain('| Headlines | Not given to Ask; says so in 0 of 1 | - |');
    expect(report).toContain('| Joining sources | Not given to Ask | 0 of 1 right |');
    for (const c of loadAskCodeCases()) expect(report).toContain(`- ${c.type} ("${c.question}"): passed`);
  });
});
