import { afterEach, describe, it, expect, vi } from 'vitest';
import { buildRun, modelOn, RunStopped, verticalOptions, getModel, RECOMMENDED_CONFIG, LAB_MODELS, type LabConfig, type RunData } from '../lab';
import { DEMO_QUEUE } from '@/lib/emerging-winner/demo';
import type { SignalRow } from '@/types/scanner';
import type { EmergingWinnerResult, EmergingWinnerQueue } from '@/lib/emerging-winner/types';

/**
 * The run engine is the honesty seam of the Model Lab: it must rank real data and report only real
 * counts. These tests pin the invariant - reviewed == candidates in scope (never an invented 428),
 * ranking is by the chosen outcome, and the EW family is always flagged illustrative.
 */

function sig(symbol: string, score: number, over: Partial<SignalRow> = {}): SignalRow {
  return {
    symbol,
    companyName: `${symbol} Inc`,
    score,
    scoreDelta: 0,
    status: 'strong_setup',
    actionState: 'buy_review',
    lifecycleState: 'new_signal',
    signalType: 'oversold_recovery',
    scoreBreakdown: { rsiScore: 20, macdScore: 20, priceLocationScore: 10, trendScore: 10, volumeScore: 5 },
    close: 10,
    priceChange1h: 0,
    priceChange1d: 0,
    rsi: 42,
    previousRsi: 40,
    rsiDelta: 2,
    macdHistogram: -0.1,
    previousMacdHistogram: -0.2,
    histDelta: 0.1,
    macdState: 'improving',
    histogramSlope: 0.1,
    volumeRatio: 1.2,
    distanceFromLow: 5,
    priceVsSma20: 1,
    priceVsSma50: -1,
    priceVsSma200: 2,
    lastAlert: null,
    lastUpdated: '2026-08-01T00:00:00Z',
    explanation: { triggeredBecause: ['reset-band RSI'], missingConfirmation: [], riskNotes: ['thin liquidity'], action: 'buy_review' },
    summary: { rsi: '', macd: '', volume: '', trend: '', price: '' },
    ...over,
  };
}

function ewr(symbol: string, sim: number, archetype: string, over: Partial<EmergingWinnerResult> = {}): EmergingWinnerResult {
  return {
    symbol,
    engine_version: 'emerging-winner-classifier-real-v1',
    generated_at: '2026-08-01T00:00:00Z',
    winner_similarity: sim,
    probability: 0.1,
    ordinal_stage: 2,
    stage_label: 'strong',
    confidence: 'medium',
    completeness: 0.8,
    archetype,
    archetype_confidence: 'medium',
    market_cap: null,
    domain_composite: 60,
    present_traits: [],
    strongest_domains: ['Technical', 'Theme'],
    weakest_domains: ['Capital'],
    missing_domains: [],
    contributions: [{ domain: 'technical', label: 'Technical', contribution: 12 }],
    domains: [{ key: 'technical', label: 'Technical', score: 70, coverage: 'full', reason: '', subsignals: [] }],
    analogues: {
      nearest_winners: [{ name: 'AlphaWave (ref)', archetype, era: '2016', label: 'winner', similarity: 80 }],
      nearest_failures: [],
      winner_similarity: 80,
      failure_similarity: 20,
      winner_failure_ratio: 4,
      present_that_winners_had: [],
      missing_vs_top_winner: [],
      provenance: 'illustrative reference seed',
    },
    outcome_distribution: {
      p_2x_12m: 0.12,
      p_2x_24m: 0.2,
      p_5x_36m: 0.1,
      p_10x_60m: 0.05,
      p_ruin: 0.15,
      survivability: 'medium',
      expected_time_to_catalyst_months: 12,
      expected_max_drawdown_pct: 40,
      provenance: 'coarse distribution',
    },
    risk: { verdict: 'pass', penalty: 0, blocked: false, gates: [{ key: 'liq', label: 'Liquidity', verdict: 'pass', penalty: 0, reasons: [] }] },
    priority_score: 50,
    action: 'deep_research',
    ranking_signals: {},
    surfaced: true,
    timing_state: 'accelerating',
    timing: { timing_state: 'accelerating', timing_score: 60, catalyst_window: 'near', network_state: 'clustered', network_score: 50, network_notes: [], challenger_note: '', provenance: '' },
    risks: ['thin float'],
    ...over,
  };
}

function queue(results: EmergingWinnerResult[], demo = true): EmergingWinnerQueue {
  return { queue: results, generated_at: '2026-08-01T00:00:00Z', engine_version: 'emerging-winner-classifier-real-v1', demo, note: '' };
}

function data(over: Partial<RunData> = {}): RunData {
  return {
    signals: [],
    tickers: [],
    ew: queue([]),
    watchlist: [],
    portfolio: [],
    generatedFrom: 'supabase',
    ...over,
  };
}

describe('buildRun - radar family (Oversold Recovery)', () => {
  const cfg: LabConfig = { modelKey: 'oversold', outcomeKey: 'recovery-score', verticals: [], universeKey: 'tracked', ticker: '' };

  it('ranks by score and reports only real counts', () => {
    const d = data({ signals: [sig('AAA', 40), sig('BBB', 80), sig('CCC', 60)] });
    const run = buildRun(cfg, d);
    expect(run.results.map((r) => r.symbol)).toEqual(['BBB', 'CCC', 'AAA']);
    expect(run.summary.reviewed).toBe(3); // never a fabricated universe size
    expect(run.summary.illustrative).toBe(false); // real tracked signals
    expect(run.stages.length).toBe(4);
    expect(run.stages[0].output).toContain('3');
  });

  it('honours a ticker filter', () => {
    const d = data({ signals: [sig('AAA', 40), sig('BBB', 80)] });
    const run = buildRun({ ...cfg, ticker: 'bbb' }, d);
    expect(run.results.map((r) => r.symbol)).toEqual(['BBB']);
    expect(run.summary.reviewed).toBe(1);
  });

  describe('its source line', () => {
    afterEach(() => vi.useRealTimers());
    const from = (signals: SignalRow[], over: Partial<LabConfig> = {}, more: Partial<RunData> = {}) => buildRun({ ...cfg, ...over }, data({ signals, ...more })).summary.source;

    it('gives the close every name in the run was scored to, and says where to look when they differ', () => {
      vi.useFakeTimers({ now: new Date('2026-12-23T23:00:00Z') });
      const [wed, tue] = [sig('AAA', 40, { scoredDay: '2026-12-23' }), sig('BBB', 80, { scoredDay: '2026-12-22' })];
      expect(from([wed, { ...wed, symbol: 'CCC' }])).toBe('Scores: Lyra, on Yahoo Finance prices to the Wed 23 Dec close');
      expect(from([wed, tue])).toBe("Scores: Lyra, on Yahoo Finance prices · each name's day is on its card");
      // Only the names in the run count, not the whole scan.
      expect(from([wed, tue], { ticker: 'aaa' })).toContain('Wed 23 Dec');
    });

    it('claims nothing for a sample, or for a run with no company in it', () => {
      const one = sig('AAA', 40, { scoredDay: '2026-12-23' });
      expect(from([one], {}, { generatedFrom: 'demo' })).toBeUndefined();
      expect(from([one], { ticker: 'zzz' })).toBeUndefined();
    });
  });
});

describe('buildRun - EW family (Emerging Winner)', () => {
  const cfg: LabConfig = { modelKey: 'emerging', outcomeKey: 'composite', verticals: [], universeKey: 'tracked', ticker: '' };

  it('drops the sample label only for a finished stored run, and gives that run its day', () => {
    const names = [ewr('AIX', 88, 'AI Infrastructure Enabler')];
    const stored = { ...queue(names, false), generated_at: '2026-12-18T20:00:00Z' };
    for (const modelKey of ['emerging', 'analogue', 'risk-gate']) {
      const { summary } = buildRun({ ...cfg, modelKey }, data({ ew: stored }));
      expect(summary).toMatchObject({ illustrative: false, ranOn: '19 Dec' });
      expect(summary.universeLabel).toContain('Companies in the latest finished run');
      expect(summary.source).toBe('Run on 19 Dec · Prices and market value: Yahoo Finance');
    }
    // The example library stays named as one, on a real run too.
    expect(modelOn(getModel('analogue'), stored).universeNote).toContain('illustrative library');
    const samples = [
      { ...stored, demo: true },
      { ...stored, demo: undefined as unknown as boolean },
      { ...stored, unavailable: true },
      { ...stored, empty: { reason: 'no_run' as const } },
      { ...stored, generated_at: null },
      { ...stored, generated_at: 'soon' },
    ];
    for (const ew of samples) {
      const { summary } = buildRun(cfg, data({ ew }));
      expect(summary.illustrative).toBe(true);
      expect(summary.ranOn).toBeUndefined();
      expect(summary.source).toBeUndefined();
      expect(modelOn(getModel('emerging'), ew)).toBe(getModel('emerging'));
    }
  });

  it('ranks by resemblance and flags the bundled set illustrative', () => {
    const d = data({ ew: queue([ewr('QBIT', 55, 'Quantum Infrastructure'), ewr('AIX', 88, 'AI Infrastructure Enabler')]) });
    const run = buildRun(cfg, d);
    expect(run.results.map((r) => r.symbol)).toEqual(['AIX', 'QBIT']);
    expect(run.summary.illustrative).toBe(true);
    expect(run.stages.length).toBe(6); // the six-model pipeline
    expect(run.summary.reviewed).toBe(2);
  });

  it('says "surfaced" is not a quality bar when weak names are listed (TCNO at 3)', () => {
    const d = data({ ew: queue([ewr('AIX', 88, 'AI Infrastructure Enabler'), ewr('TCNO', 3, 'Quantum Infrastructure', { stage_label: 'weak' })]) });
    const run = buildRun(cfg, d);
    expect(run.results.map((r) => r.symbol)).toEqual(['AIX', 'TCNO']);
    expect(run.summary.notes?.join(' ')).toContain('1 of the 2 surfaced rate weak');
    expect(run.summary.surfaced).toBe(2);
    const strong = data({ ew: queue([ewr('AIX', 88, 'AI Infrastructure Enabler')]) });
    expect(buildRun(cfg, strong).summary.notes?.join(' ') ?? '').not.toContain('rate weak');
  });

  it('names the six steps in plain words, with no model codes', () => {
    const run = buildRun(cfg, data({ ew: queue([ewr('AIX', 88, 'AI Infrastructure Enabler')]) }));
    expect(run.stages.map((s) => s.label)).toEqual(['Domain scores', 'Winner classifier', 'Past look-alikes', 'Type and ranking', 'Risk gates', 'Timing and network']);
  });

  it('states the real-v1 training truth in the M2 stage, with the survivor-biased caveat', () => {
    const d = data({ ew: queue([ewr('AIX', 88, 'AI Infrastructure Enabler')]) });
    const run = buildRun(cfg, d);
    const m2 = run.stages.find((s) => s.id === 'm2');
    expect(m2?.output).toContain('real-v1');
    expect(m2?.output).toContain('trained on real outcomes');
    expect(m2?.logs?.[0]).toMatch(/trained on real historical outcomes/);
    expect(m2?.logs?.[0]).toMatch(/survivor-biased/);
  });

  it('filters by vertical/archetype', () => {
    const d = data({ ew: queue([ewr('QBIT', 55, 'Quantum Infrastructure'), ewr('AIX', 88, 'AI Infrastructure Enabler')]) });
    const run = buildRun({ ...cfg, verticals: ['Quantum'] }, d);
    expect(run.results.map((r) => r.symbol)).toEqual(['QBIT']);
  });

  it('surfaces real gate stats in the risk stage', () => {
    const blocked = ewr('BAD', 30, 'Speculative narrative', {
      risk: { verdict: 'block', penalty: 50, blocked: true, gates: [{ key: 'liq', label: 'Liquidity', verdict: 'block', penalty: 50, reasons: ['thin'] }] },
    });
    const d = data({ ew: queue([ewr('AIX', 88, 'AI Infrastructure Enabler'), blocked]) });
    const run = buildRun(cfg, d);
    const gateStage = run.stages.find((s) => s.id === 'm5');
    expect(gateStage?.state).toBe('warning');
    expect(gateStage?.output).toContain('block');
    expect(run.summary.passed).toBe(1); // one non-blocked
  });
});

describe('buildRun - EW controls (market / cap / focus / curated list)', () => {
  const base: LabConfig = { modelKey: 'emerging', outcomeKey: 'composite', verticals: [], universeKey: 'tracked', ticker: '' };
  const dom = (key: string, label: string, score: number | null, coverage: 'full' | 'unavailable' = 'full') => ({
    key,
    label,
    score,
    coverage,
    reason: '',
    subsignals: [],
  });

  it('threads real market cap onto the result', () => {
    const d = data({ ew: queue([ewr('MC', 60, 'AI Infrastructure Enabler', { market_cap: 1_500_000_000 })]) });
    const run = buildRun(base, d);
    expect(run.results[0].marketCap).toBe(1_500_000_000);
  });

  it('filters by market-cap band and excludes unknown-cap names from a specific band', () => {
    const d = data({
      ew: queue([
        ewr('MIC', 50, 'AI', { market_cap: 100e6 }),
        ewr('MID', 90, 'AI', { market_cap: 5e9 }),
        ewr('UNK', 70, 'AI', { market_cap: null }),
      ]),
    });
    const run = buildRun({ ...base, capBand: 'micro' }, d);
    expect(run.results.map((r) => r.symbol)).toEqual(['MIC']);
    expect(run.summary.notes?.some((n) => /Micro/.test(n))).toBe(true);
  });

  it('returns an honest empty set with a note for a non-US market', () => {
    const d = data({ ew: queue([ewr('AIX', 88, 'AI Infrastructure Enabler', { market_cap: 2e9 })]) });
    const run = buildRun({ ...base, market: 'kr' }, d);
    expect(run.results.length).toBe(0);
    expect(run.summary.notes?.some((n) => /international dataset/.test(n))).toBe(true);
  });

  it('runs US data for the global market with an expansion note', () => {
    const d = data({ ew: queue([ewr('AIX', 88, 'AI Infrastructure Enabler', { market_cap: 2e9 })]) });
    const run = buildRun({ ...base, market: 'global' }, d);
    expect(run.results.map((r) => r.symbol)).toEqual(['AIX']);
    expect(run.summary.notes?.some((n) => /Global markets/.test(n))).toBe(true);
  });

  it('re-ranks by focus domains, overriding the outcome sort', () => {
    const a = ewr('AAA', 40, 'AI', { domains: [dom('technical', 'Technical', 20), dom('theme', 'Theme', 90)] });
    const b = ewr('BBB', 95, 'AI', { domains: [dom('technical', 'Technical', 95), dom('theme', 'Theme', 10)] });
    const d = data({ ew: queue([a, b]) });
    // Without focus, BBB (higher resemblance) leads.
    expect(buildRun(base, d).results.map((r) => r.symbol)).toEqual(['BBB', 'AAA']);
    // Focused on Theme, AAA (strong theme) leads despite lower resemblance.
    const focused = buildRun({ ...base, domainFocus: ['theme'] }, d);
    expect(focused.results.map((r) => r.symbol)).toEqual(['AAA', 'BBB']);
    expect(focused.summary.focusLabels).toEqual(['Theme']);
  });

  it('honours a curated multi-ticker list', () => {
    const d = data({ ew: queue([ewr('AAA', 50, 'AI'), ewr('BBB', 60, 'AI'), ewr('CCC', 70, 'AI')]) });
    const run = buildRun({ ...base, ticker: 'aaa, bbb' }, d);
    expect(run.results.map((r) => r.symbol).sort()).toEqual(['AAA', 'BBB']);
  });
});

describe('buildRun - EW outcomes, step logs, small-cap universe', () => {
  const base: LabConfig = { modelKey: 'emerging', outcomeKey: 'composite', verticals: [], universeKey: 'tracked', ticker: '' };
  const dist = (over: Partial<EmergingWinnerResult['outcome_distribution']>) => ({
    p_2x_12m: 0.1,
    p_2x_24m: 0.2,
    p_5x_36m: 0.1,
    p_10x_60m: 0.05,
    p_ruin: 0.2,
    survivability: 'medium',
    expected_time_to_catalyst_months: 12,
    expected_max_drawdown_pct: 40,
    provenance: 'coarse',
    ...over,
  });

  it('ranks by Double (2x) within 12 months', () => {
    const a = ewr('AAA', 40, 'AI', { outcome_distribution: dist({ p_2x_12m: 0.4 }) });
    const b = ewr('BBB', 90, 'AI', { outcome_distribution: dist({ p_2x_12m: 0.1 }) });
    const run = buildRun({ ...base, outcomeKey: 'double-12m' }, data({ ew: queue([a, b]) }));
    expect(run.results.map((r) => r.symbol)).toEqual(['AAA', 'BBB']);
    expect(run.results[0].headlineLabel).toBe('P(2x·12m)');
  });

  it('ranks lowest ruin risk first', () => {
    const a = ewr('SAFE', 50, 'AI', { outcome_distribution: dist({ p_ruin: 0.05 }) });
    const b = ewr('RISKY', 80, 'AI', { outcome_distribution: dist({ p_ruin: 0.6 }) });
    const run = buildRun({ ...base, outcomeKey: 'lowest-ruin' }, data({ ew: queue([a, b]) }));
    expect(run.results.map((r) => r.symbol)).toEqual(['SAFE', 'RISKY']);
  });

  it('ranks fastest to catalyst first', () => {
    const a = ewr('SOON', 50, 'AI', { outcome_distribution: dist({ expected_time_to_catalyst_months: 5 }) });
    const b = ewr('LATER', 80, 'AI', { outcome_distribution: dist({ expected_time_to_catalyst_months: 30 }) });
    const run = buildRun({ ...base, outcomeKey: 'fastest-catalyst' }, data({ ew: queue([a, b]) }));
    expect(run.results.map((r) => r.symbol)).toEqual(['SOON', 'LATER']);
  });

  it('gives every step inspectable high-level logs', () => {
    const run = buildRun(base, data({ ew: queue([ewr('AIX', 80, 'AI Infrastructure Enabler', { market_cap: 1e9 })]) }));
    expect(run.stages.length).toBe(6);
    expect(run.stages.every((s) => (s.logs?.length ?? 0) > 0)).toBe(true);
  });

  it('treats the small + micro universe as a real sub-$2B cap filter', () => {
    const small = ewr('SM', 60, 'AI', { market_cap: 500e6 });
    const big = ewr('BIG', 90, 'AI', { market_cap: 5e9 });
    const noCap = ewr('NC', 70, 'AI', { market_cap: null });
    const run = buildRun({ ...base, universeKey: 'small-micro' }, data({ ew: queue([small, big, noCap]) }));
    expect(run.results.map((r) => r.symbol)).toEqual(['SM']);
  });
});

describe('lab metadata', () => {
  it('exposes exactly four models and a runnable recommended default', () => {
    expect(LAB_MODELS.map((m) => m.key)).toEqual(['oversold', 'emerging', 'analogue', 'risk-gate']);
    const model = getModel(RECOMMENDED_CONFIG.modelKey);
    const outcome = model.outcomes.find((o) => o.key === RECOMMENDED_CONFIG.outcomeKey);
    expect(outcome?.runnable).toBe(true);
  });

  it('counts matching candidates per vertical chip', () => {
    const d = data({ ew: queue([ewr('QBIT', 55, 'Quantum Infrastructure'), ewr('Q2', 60, 'Quantum Infrastructure')]) });
    const opts = verticalOptions(getModel('emerging'), d);
    expect(opts.find((o) => o.label === 'Quantum')?.count).toBe(2);
    expect(opts.find((o) => o.label === 'Robotics')?.count).toBe(0);
  });
});

describe('buildRun - a run that stops', () => {
  const sample = (queue: unknown[]) => ({ signals: [], tickers: [], ew: { ...DEMO_QUEUE, queue }, watchlist: [], portfolio: [], generatedFrom: 'demo' }) as unknown as RunData;
  const without = (part: string) => DEMO_QUEUE.queue.map((r, i) => (i === 0 ? { ...r, [part]: undefined } : r));
  const stopped = (config: LabConfig, data: RunData): RunStopped => {
    try {
      buildRun(config, data);
    } catch (error) {
      if (error instanceof RunStopped) return error;
      throw error;
    }
    throw new Error('the run finished');
  };

  it.each([
    ['domains', 1, 'Domain scores', null],
    ['analogues', 3, 'Past look-alikes', 3],
    ['risk', 5, 'Risk gates', 3],
    ['timing_state', 6, 'Timing and network', 3],
  ])('with no %s stored for one company, it stops at step %i, %s', (part, at, label, reviewed) => {
    const run = stopped(RECOMMENDED_CONFIG, sample(without(part)));
    expect([run.at, run.steps[run.at - 1]!.label, run.reviewed]).toEqual([at, label, reviewed]);
    expect(run.done.map((s) => s.id)).toEqual(run.steps.slice(0, at - 1).map((s) => s.id));
  });

  it('names the step on the radar too', () => {
    const signals = [sig('AAA', 60), sig('BBB', 50, { explanation: undefined })];
    const run = stopped({ ...RECOMMENDED_CONFIG, modelKey: 'oversold', outcomeKey: 'recovery-score', universeKey: 'tracked' }, { ...sample([]), signals });
    expect([run.at, run.steps.length, run.reviewed]).toEqual([4, 4, 2]);
  });

  it('points to no card in its source line, as a stopped run draws none', () => {
    const days = ['2026-12-23', '2026-12-22'];
    const signals = [sig('AAA', 60, { scoredDay: days[0] }), sig('BBB', 50, { scoredDay: days[1], explanation: undefined })];
    const run = stopped({ ...RECOMMENDED_CONFIG, modelKey: 'oversold', outcomeKey: 'recovery-score', universeKey: 'tracked' }, { ...sample([]), signals, generatedFrom: 'supabase' });
    expect(run.about.source).toBe('Scores: Lyra, on Yahoo Finance prices');
  });

  it('names the highest resemblance, whatever the list is ranked by', () => {
    const top = [...DEMO_QUEUE.queue].sort((a, b) => b.winner_similarity - a.winner_similarity)[0]!.symbol;
    for (const { key } of getModel('emerging').outcomes) {
      const run = buildRun({ ...RECOMMENDED_CONFIG, universeKey: 'tracked', outcomeKey: key }, sample(DEMO_QUEUE.queue));
      expect(run.stages[1]!.logs!.join(' ')).toContain(`Highest resemblance: ${top} at`);
    }
  });
});
