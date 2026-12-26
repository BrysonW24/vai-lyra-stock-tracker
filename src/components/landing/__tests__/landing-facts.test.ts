/**
 * The landing page's facts are worked out from the code that decides them. These hold each one against
 * its source, so the page cannot keep saying something the code has stopped doing.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import MODEL_POOL from '@/lib/ai/model-pool.json';
import { DEFAULT_POOL, parsePool } from '@/lib/ai/free-pool';
import { SUPPORTED_PROVIDERS } from '@/lib/ai/gateway';
import { STOCK_OPS_GUARDS } from '@/lib/ai/guardrails/engine';
import { MODEL_GROUPS, RAN_STAGE_LABEL } from '@/lib/models/registry';
import { championWords } from '@/lib/models/champion';
import { menuGroups, menuPages } from '@/lib/nav-pages';
import { DEFAULT_SCHEDULE } from '@/lib/preferences/schedule';
import { SCORE_COMPONENTS } from '@/lib/score-breakdown';
import {
  ANSWER_CHECK_WORDS,
  DAY_PICTURES,
  EXAMPLE_BARS,
  EXAMPLE_SCORE,
  FEED_WALL_IDS,
  NOT_DELIVERING,
  MODEL_PARTS,
  WINNER_TEST,
  answerChecks,
  clockWords,
  daySteps,
  feedWall,
  freeModels,
  inCharge,
  levels,
  modelName,
  ownKeyMakers,
  partLabel,
  partState,
  registryHasEveryPart,
  scoreWeightsInWords,
  sourceCards,
} from '../landing-facts';

const root = process.cwd();
const inPublic = (path: string) => existsSync(join(root, 'public', path));
const everySource = (switches: Parameters<typeof sourceCards>[0]) => sourceCards(switches).flatMap((card) => card.reads.map((read) => read.source));

describe('the six model parts', () => {
  it('names only parts the registry has, each with its slide stored', () => {
    expect(registryHasEveryPart()).toBe(true);
    for (const part of MODEL_PARTS) expect(inPublic(`landing/${part.slide}.webp`), part.slide).toBe(true);
  });

  it('takes each status from the registry once the engine has run', () => {
    for (const part of MODEL_PARTS.filter((p) => p.key !== 'ew-m2-classifier')) expect(partLabel(part.key, 'ran')).toBe(RAN_STAGE_LABEL[part.key]);
    expect(partLabel('ew-m2-classifier', 'ran')).toBe(championWords().label);
    expect(partState('ew-m3-analogue', 'ran')).toBe('example');
  });

  it('says not on where nothing has run, and does not guess when the runs cannot be read', () => {
    for (const part of MODEL_PARTS) {
      expect(partState(part.key, 'not-run')).toBe('off');
      expect(partState(part.key, 'unknown')).toBe('unknown');
    }
  });

  it('never calls the engine "not switched on" on a site where it has run', () => {
    for (const part of MODEL_PARTS) expect(partLabel(part.key, 'ran')).not.toMatch(/not switched on/i);
  });
});

describe('the example score and the test figures', () => {
  it('adds the example bars up to the ring, inside the real weights', () => {
    expect(EXAMPLE_SCORE).toBe(78);
    EXAMPLE_BARS.forEach((bar, index) => expect(bar.points).toBeLessThanOrEqual(SCORE_COMPONENTS[index].max));
    expect(scoreWeightsInWords()).toBe('RSI up to 25 points, MACD up to 30, price location up to 15, trend up to 15 and volume up to 15');
  });

  it("holds the winner test against the registry's own record", () => {
    const record = JSON.parse(readFileSync(join(root, 'lyra-evals/model-registry.json'), 'utf8')).north_star.current;
    expect(WINNER_TEST.lift).toBe(record.value);
    expect(WINNER_TEST.asOf).toBe(record.as_of);
    expect([WINNER_TEST.low, WINNER_TEST.high]).toEqual(record.ci90);
    const table = readFileSync(join(root, 'lyra-evals/MODEL-REGISTRY.md'), 'utf8');
    expect(table).toContain(`${WINNER_TEST.topPct}% doublers vs ${WINNER_TEST.allPct}% random`);
    const champion = MODEL_GROUPS.flatMap((group) => group.entries).find((entry) => entry.key === 'ew-m2-classifier');
    const words = JSON.stringify(champion);
    expect(words).toContain(`${WINNER_TEST.companies} US symbols`);
    expect(words).toContain(`volatility alone scores ${WINNER_TEST.volatilityLift.toFixed(2)}x`);
  });
});

describe('how far it drives itself', () => {
  it('has Messages you off in Solo and on for accounts, and never has Lyra trading', () => {
    const state = (soloMode: boolean, id: string) => levels({ soloMode, run: 'ran' }).find((level) => level.id === id)?.state;
    expect(state(true, 'messages')).toBe('off');
    expect(state(false, 'messages')).toBe('on');
    expect(state(false, 'trades')).toBe('off');
    expect(state(true, 'trades')).toBe('off');
  });

  it('takes Spots big winners from the stored runs', () => {
    const winners = (run: 'ran' | 'not-run' | 'unknown') => levels({ soloMode: false, run }).find((level) => level.id === 'winners')?.state;
    expect(winners('not-run')).toBe('off');
    expect(winners('unknown')).toBe('unknown');
    expect(['on', 'learning']).toContain(winners('ran'));
  });
});

describe('what it reads', () => {
  it('names a switched source only while its switch is on', () => {
    const off = everySource({ finnhub: false, asxFeed: false, worldEvents: false });
    expect(off).not.toContain('EODHD');
    expect(off).not.toContain('Finnhub');
    expect(off).not.toContain('GDELT and Wikipedia');
    const on = everySource({ finnhub: true, asxFeed: true, worldEvents: true });
    expect(on).toEqual(expect.arrayContaining(['EODHD', 'Finnhub', 'GDELT and Wikipedia', 'Yahoo Finance', 'SEC EDGAR', 'OpenFIGI', 'USAspending', 'US Treasury']));
  });

  it('leaves a feed that stores nothing off the wall', () => {
    const names = feedWall().map((mark) => mark.name);
    expect(names).toContain('CNBC');
    expect(names).not.toContain('TechCrunch');
    expect(names).not.toContain('Mining.com');
    expect(names.length).toBe(FEED_WALL_IDS.filter((id) => !NOT_DELIVERING.has(id)).length);
  });

  it('draws only feeds that are in the scout registry, each with its mark stored', () => {
    const registry = readFileSync(join(root, 'content/scout-sources.jsonl'), 'utf8');
    for (const id of FEED_WALL_IDS) expect(registry, id).toContain(`"${id}"`);
    for (const mark of feedWall()) expect(mark.logo ? inPublic(mark.logo.slice(1)) : Boolean(mark.tile), mark.name).toBe(true);
    for (const card of sourceCards({ finnhub: true, asxFeed: true, worldEvents: true })) {
      for (const mark of card.marks) expect(mark.logo ? inPublic(mark.logo.slice(1)) : Boolean(mark.tile), mark.name).toBe(true);
    }
  });
});

describe('Ask Lyra', () => {
  it("reads the free chain's names and hosts from the pool, in the pool's order", () => {
    const chain = freeModels(parsePool(DEFAULT_POOL));
    expect(chain.map((model) => `${model.host.name} ${model.name}`)).toEqual(['Cloudflare Gemma 4', 'Groq Qwen 3.8', 'Groq GPT-OSS 120B', 'Groq GPT-OSS 20B']);
    for (const model of chain) expect(inPublic(model.host.logo!.slice(1)), model.host.name).toBe(true);
  });

  it('gives every candidate model a readable name', () => {
    for (const target of parsePool(MODEL_POOL.candidates.join(','))) expect(modelName(target.model)).toMatch(/^[A-Z][A-Za-z-]* [0-9A-Z.]+( [0-9A-Z]+)?$/);
  });

  it('names every maker a reader can bring a key for, with a stored mark for all but xAI', () => {
    const makers = ownKeyMakers(SUPPORTED_PROVIDERS);
    expect(makers.map((maker) => maker.name)).toEqual(['Claude', 'OpenAI', 'OpenRouter', 'Gemini', 'xAI']);
    expect(makers.filter((maker) => !maker.logo).map((maker) => maker.name)).toEqual(['xAI']);
    for (const maker of makers) if (maker.logo) expect(inPublic(maker.logo.slice(1)), maker.name).toBe(true);
  });

  it('has words for every check the guard engine runs, and no check the engine does not run', () => {
    const checks = answerChecks(STOCK_OPS_GUARDS);
    expect(checks).toHaveLength(STOCK_OPS_GUARDS.length);
    for (const check of checks) expect(ANSWER_CHECK_WORDS[check.id], check.id).toBeTruthy();
    expect(Object.keys(ANSWER_CHECK_WORDS).sort()).toEqual([...STOCK_OPS_GUARDS].sort());
    expect(checks[0].words).toBe('No invented numbers');
  });
});

describe('a day with Lyra', () => {
  const account = (readsOn: boolean) => daySteps({ soloMode: false, readsOn, morning: DEFAULT_SCHEDULE.morning, evening: DEFAULT_SCHEDULE.evening });

  it('prints the reads at the times a new account starts with, only while they are being sent', () => {
    expect(account(true).map((step) => `${step.when} ${step.name}`)).toEqual(['All day Scans', '9:00am Morning read', 'Any time Your price is hit', 'Any time Ask why', '9:00pm Evening read']);
    expect(account(false).map((step) => step.id)).toEqual(['scans', 'alert', 'ask']);
  });

  it('draws no read a new account starts without', () => {
    expect(daySteps({ soloMode: false, readsOn: true, morning: null, evening: '21:00' }).map((step) => step.id)).toEqual(['scans', 'alert', 'ask', 'evening']);
  });

  it('never calls the scan hourly: it runs about twice an hour', () => {
    const words = JSON.stringify([levels({ soloMode: false, run: 'ran' }), sourceCards({ finnhub: true, asxFeed: true, worldEvents: true })]);
    expect(words).not.toMatch(/hourly|every hour/i);
    expect(words).toContain('About twice an hour');
  });

  it('keeps Telegram out of Solo', () => {
    const solo = daySteps({ soloMode: true, readsOn: true, morning: '09:00', evening: '21:00' });
    expect(solo.map((step) => step.id)).toEqual(['scans', 'ask']);
  });

  it('reads a clock in words', () => {
    expect(clockWords('08:45')).toBe('8:45am');
    expect(clockWords('19:15')).toBe('7:15pm');
    expect(clockWords('00:05')).toBe('12:05am');
    expect(clockWords('12:00')).toBe('12:00pm');
  });

  it('stores each sample picture, and says in its words that it is a sample', () => {
    for (const picture of DAY_PICTURES) {
      expect(inPublic(`landing/day/${picture.file}.webp`), picture.file).toBe(true);
      expect(picture.alt).toMatch(/sample/i);
    }
  });
});

describe('you stay in charge', () => {
  it('says where the book is kept, truthfully for Solo and for accounts', () => {
    const book = (soloMode: boolean) => inCharge(soloMode).find((card) => card.id === 'book')!.words.join(' ');
    expect(book(true)).toContain('stays in this browser');
    expect(book(false)).not.toContain('this browser');
    expect(book(false)).toContain('under your account');
  });

  it('has five cards, each with words one tap deeper', () => {
    for (const soloMode of [true, false]) {
      const cards = inCharge(soloMode);
      expect(cards).toHaveLength(5);
      for (const card of cards) expect(card.words.length).toBeGreaterThan(0);
    }
  });
});

describe("the menu's own list", () => {
  it('counts the tools from the menu, with and without the briefing', () => {
    for (const briefingOn of [true, false]) {
      const groups = menuGroups(briefingOn);
      expect(groups.reduce((sum, group) => sum + group.items.length, 0)).toBe(menuPages(briefingOn).length);
    }
    expect(menuPages(true).length - menuPages(false).length).toBe(1);
  });
});
