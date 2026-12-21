'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Action, HeadlineFigure, KeyValueLine, ListCard, Notice, PlainRow, SourceLine, Tag, TickerRow } from '@/components/ScreenKit';
import { OpeningRow, PageHeader } from '@/components/ScreenKitForms';
import { DataMark } from '@/components/phone/DataLabel';
import { Info, FlaskConical, ArrowRight } from 'lucide-react';
import type {
  EmergingWinnerQueue,
  EmergingWinnerResult,
  EWDomain,
  EWGate,
} from '@/lib/emerging-winner/types';
import { championCautionLine } from '@/lib/models/champion';
import { directionsKnown } from '@/lib/emerging-winner/explanation';
import { runDay, runTime } from '@/lib/emerging-winner/run-time';
import { areaWords, effectWords, isUnclassified, labelWords, missingAreas, nameLine, strengthWord } from '@/lib/emerging-winner/words';


/**
 * Emerging Winner Engine research surface (shadow-live). List-first + progressive disclosure:
 * every candidate is a scannable collapsed row that expands into plain-English sections. The rules
 * this file lives by:
 *   - Provenance loud, before the score. Every card says what it is (illustrative / shadow-live,
 *     trained on a survivor-biased real-outcome corpus) at the TOP, before it prints a resemblance
 *     number.
 *   - No naked jargon. "P(2x·24m)" and "winner similarity" are decoded to plain English; the exact
 *     definition sits one tap away under a "?" toggle, never in the default view.
 *   - Nothing recalculates. Every number is engine-computed and read from the ledger. The AI/UI
 *     phrases; the deterministic engine decides. Research framing only, never buy/sell, never a target.
 *   - The risk half is always reachable, never hidden.
 */

const RISK_STYLE: Record<string, string> = {
  pass: 'bg-positive-tint text-positive',
  review: 'bg-accent-tint text-accent',
  block: 'bg-negative/10 text-negative-soft',
  insufficient: 'bg-line text-ink-3',
};

const RISK_WORD: Record<string, string> = {
  pass: 'gates pass',
  review: 'needs review',
  block: 'blocked',
};

const ACTION_LABEL: Record<string, string> = {
  deep_research: 'Deep research',
  paper_bot_candidate: 'Paper-bot candidate',
  watchlist_candidate: 'Watchlist',
  needs_review: 'Needs review',
};

function pct(n: number): string {
  return `${Math.round(n * 100)}%`;
}

/** One scannable line describing the card, built from the numbers - no jargon. */
function resemblanceWord(sim: number): string {
  if (sim >= 60) return 'Strong resemblance to past winners';
  if (sim >= 40) return 'Moderate resemblance to past winners';
  return 'Weak resemblance to past winners';
}

/** Compact value formatter for the inspectable sub-signal table. */
function fmtVal(v: number | string | null): string {
  if (v === null) return 'n/a';
  if (typeof v === 'string') return v.replace(/_/g, ' ');
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toFixed(1)}M`;
  if (abs >= 10_000) return `${Math.round(v / 1000)}k`;
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
}

/** A "?" toggle that reveals a one-line plain-English definition on tap. Start simple, expand to complex. */
export function Explain({ label, children }: { label: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-1.5">
      <span>{label}</span>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={open ? 'Hide explanation' : 'What does this mean?'}
        // A 44px button around the 15px dot (row 605); the margin, (44 - 15) / 2, gives the space back.
        className="-m-[14.5px] inline-flex h-11 w-11 shrink-0 items-center justify-center text-ink-3 hover:text-ink-title"
      >
        <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-line">
          <Info size={10} />
        </span>
      </button>
      {open && (
        <span className="mt-1 block w-full text-xs leading-snug text-ink-3">{children}</span>
      )}
    </span>
  );
}

function Bar({ value }: { value: number }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
      <div
        className="h-full rounded-full bg-blue-info"
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

const COVERAGE_STYLE: Record<string, string> = {
  full: 'text-positive/80',
  partial: 'text-accent/80',
  unavailable: 'text-ink-dim',
};

function DomainRow({ domain, effect }: { domain: EWDomain; effect?: number }) {
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sub text-ink-2">
          {areaWords(domain.key, domain.label)}
          {effect !== undefined ? (
            <span className={`ml-1.5 font-mono text-xs tabular-nums ${effect >= 0 ? 'text-positive' : 'text-negative-soft'}`}>
              {effect >= 0 ? `adds ${Math.round(effect)}` : `takes off ${Math.round(Math.abs(effect))}`}
            </span>
          ) : null}
        </span>
        <span className="text-sub tabular-nums text-ink-title">
          {domain.score === null ? (
            <span className="text-ink-3">not yet assessed</span>
          ) : (
            <>
              {Math.round(domain.score)}
              <span className={`ml-1.5 text-xs ${COVERAGE_STYLE[domain.coverage] ?? ''}`}>{domain.coverage}</span>
            </>
          )}
        </span>
      </div>
      {domain.reason && <div className="mt-0.5 text-xs text-ink-3">{domain.reason}</div>}
      {domain.subsignals.length > 0 && (
        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-ink-3">
          {domain.subsignals.map((s) => (
            <span key={s.name}>
              {s.name.replace(/_/g, ' ')} {fmtVal(s.value)}
              {s.score !== null && <span> · {Math.round(s.score)}</span>}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function GateRow({ gate }: { gate: EWGate }) {
  return (
    <div className="py-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sub text-ink-2">{gate.label}</span>
        <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${RISK_STYLE[gate.verdict] ?? ''}`}>
          {gate.verdict}
        </span>
      </div>
      {gate.reasons.length > 0 && (
        <ul className="mt-0.5 space-y-0.5 text-xs text-ink-3">
          {gate.reasons.map((r, i) => (
            <li key={i}>· {r}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** The names an opened result is closest to, three at most. */
const closest = (matches: EmergingWinnerResult['analogues']['nearest_winners']) =>
  matches.slice(0, 3).map((m) => m.name).join(', ');

/** How alike the closest of them is, out of 100. */
const alike = (matches: EmergingWinnerResult['analogues']['nearest_winners']) => Math.round(matches[0]?.similarity ?? 0);

/** "Closest winners": three names and "77 alike". When even the closest rounds to 0, no name is a match, so none is given. */
function ClosestRow({ name, matches }: { name: string; matches: EmergingWinnerResult['analogues']['nearest_winners'] }) {
  if (matches.length === 0) return null;
  return alike(matches) > 0 ? <PlainRow name={name} second={closest(matches)} value={`${alike(matches)} alike`} /> : <PlainRow name={name} value="None alike" />;
}

/** The model's confidence as a word to start a value: "Medium". */
const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

/**
 * A name opened, as explore-emerging-winners.html draws it: likeness to past winners with the areas that
 * drove it, what it looks like, how far to trust it, then Open. The risks, the full scorecard and the
 * rough scenarios wait one tap deeper, a closed row each.
 */
export function OpenedName({ result: d, demo }: { result: EmergingWinnerResult; demo: boolean }) {
  const dist = d.outcome_distribution;
  const directed = directionsKnown(d);
  const drivers = d.contributions.slice(0, 4).map((c) => ({ c, domain: d.domains.find((dom) => dom.key === c.domain) }));
  const effect = new Map(d.contributions.map((c) => [c.domain, c.contribution]));
  const missing = missingAreas(d.missing_domains, d.domains);
  const { nearest_winners: winners, nearest_failures: failures } = d.analogues;
  // Only the names the page prints: with none alike there is no name to explain.
  const references = [winners, failures].some((matches) => alike(matches) > 0 && /\(ref\)/.test(closest(matches)));
  const riskWord = RISK_WORD[d.risk.verdict] ?? d.risk.verdict;
  const gate = d.surfaced ? null : firstFailedGate(d);
  return (
    <div className="space-y-[16px]">
      {/* The list says this beside the name; on its own page it has to be said first, not only in a closed row. */}
      {!d.surfaced ? <Notice kind="caution" headline="Held back by the risk gates" lines={gate ? [`It failed the ${gate.label} gate.`] : []} /> : null}
      <section aria-label="Likeness to past winners" className="terminal-panel rounded-panel px-4 pt-[16px]">
        <HeadlineFigure
          label="Likeness to past winners, out of 100"
          value={String(Math.round(d.winner_similarity))}
          tags={demo ? <DataMark kind="sample" /> : <Tag kind="info">Test run</Tag>}
          note={resemblanceWord(d.winner_similarity)}
        />
        {/* The areas that moved the likeness most: how strong each scored, and which way it moved the likeness. */}
        {drivers.length > 0 ? (
          <ul aria-label="What drove the score" className="mt-[8px]">
            {drivers.map(({ c, domain }) => (
              <PlainRow
                key={c.domain}
                name={areaWords(c.domain, domain?.label ?? c.label)}
                // How much data is in moves the likeness too, but it is not one of the areas, so it has no strength of its own.
                value={domain ? strengthWord(domain.score) : undefined}
                second={directed ? effectWords(c.contribution) : undefined}
                progress={domain?.score == null ? undefined : domain.score / 100}
              />
            ))}
          </ul>
        ) : null}
        {drivers.length > 0 && !directed ? <p className="pb-[12px] pt-[6px] text-xs text-ink-3">This run cannot say which way each area moved the score.</p> : null}
      </section>

      {winners.length > 0 || failures.length > 0 ? (
        <ListCard title="Looks like" foot={['This compares strong and weak areas with each profile, separately from the likeness score.', ...(references ? ['Names marked (ref) are reference profiles, not real companies.'] : [])]}>
          <ClosestRow name="Closest winners" matches={winners} />
          <ClosestRow name="Closest failures" matches={failures} />
        </ListCard>
      ) : null}

      <ListCard title="How far to trust it">
        <PlainRow name="Names like this, later" value="Not measured yet" />
        <PlainRow name="How sure the model is" value={capital(d.confidence)} />
        <PlainRow name="Data the model reads" value={`${Math.round(d.completeness * 100)}% in`} />
        {missing.length > 0 ? <PlainRow name="No data yet for this name" second={missing.join(', ')} /> : null}
      </ListCard>

      <Action wide href={`/tickers/${d.symbol}`}>Open {d.symbol}</Action>

      {/* Not in the render: the rest of what the model holds about the name, one tap deeper. */}
      <ListCard label="More about this name">
        <OpeningRow name="Risks and the risk gates" second={`Risk ${riskWord}`}>
          {d.risks.length > 0 && (
            <ul className="space-y-0.5 text-xs text-ink-2">
              {d.risks.slice(0, 5).map((r, i) => <li key={i}>· {r}</li>)}
            </ul>
          )}
          <div className="mt-2 divide-y divide-line">
            {d.risk.gates.map((g) => <GateRow key={g.key} gate={g} />)}
          </div>
        </OpeningRow>
        <OpeningRow name="Full scorecard" second={`${d.domains.length} areas · ${ACTION_LABEL[d.action] ?? d.action}`}>
          <KeyValueLine label="Stage" value={capital(d.stage_label)} />
          <div className="mb-1 mt-2 text-xs text-ink-3">
            <Explain label="Data completeness">
              How many of the 10 winner domains have real data behind them. A domain with no
              pipeline yet reads &quot;not yet assessed&quot; and is never counted as a weakness.
            </Explain>
          </div>
          <Bar value={d.completeness * 100} />
          <div className="mt-2 divide-y divide-line">
            {d.domains.map((dom) => <DomainRow key={dom.key} domain={dom} effect={directed ? effect.get(dom.key) : undefined} />)}
          </div>
          {/* Likeness to winners over likeness to failures, so it means nothing with no failure alike. */}
          {alike(failures) > 0 ? <p className="mt-1 text-xs text-ink-3">Winner-to-failure likeness {d.analogues.winner_failure_ratio.toFixed(2)}; above 1 is closer to past winners.</p> : null}
          {alike(winners) > 0 && d.analogues.missing_vs_top_winner.length > 0 && (
            <p className="text-xs text-ink-3">The closest winner had what this lacks: {d.analogues.missing_vs_top_winner.map((label) => labelWords(label, d.domains)).join(', ')}.</p>
          )}
        </OpeningRow>
        <OpeningRow name="Rough scenarios" second="Worked out from the score, not a forecast">
          <p className="mb-2 text-xs text-ink-3">
            A coarse distribution derived from the classifier probability and the risk penalty, not a trained
            competing-risk model. A modelled estimate, never a promise.
          </p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <OutlookStat title="Doubles (2x)" sub="within 24 months" value={pct(dist.p_2x_24m)} />
            <OutlookStat title="5x" sub="within 36 months" value={pct(dist.p_5x_36m)} />
            <OutlookStat title="10x" sub="within 60 months" value={pct(dist.p_10x_60m)} />
            <OutlookStat title="Ruin" sub="down 80%+ / delisting" value={pct(dist.p_ruin)} danger />
          </div>
          <p className="mt-1.5 text-xs text-ink-3">
            Survivability {dist.survivability} · expected catalyst ~{dist.expected_time_to_catalyst_months} months ·
            typical drawdown {Math.round(dist.expected_max_drawdown_pct)}%
          </p>
          <p className="mt-1 text-xs text-ink-3">{d.analogues.provenance}</p>
        </OpeningRow>
      </ListCard>
    </div>
  );
}

/** The first gate that held a name back: a block is what keeps it out of the queue; with none, the first gate it did not pass. */
export function firstFailedGate(d: EmergingWinnerResult): EWGate | null {
  const gates = d.risk?.gates ?? [];
  return gates.find((g) => g.verdict === 'block') ?? gates.find((g) => g.verdict !== 'pass') ?? null;
}

/** What the ranking takes into account, named from the signals the run actually had: one that is "unavailable" is not used, so it is not claimed. */
export function rankedByWords(rows: EmergingWinnerResult[]): string {
  const has = (key: string) => rows.some((r) => typeof r.ranking_signals?.[key] === 'number');
  const parts = ['how close the name is to past winners', 'how sure the model is'];
  if (has('catalyst_freshness')) parts.push('how fresh its catalyst is');
  if (has('portfolio_relevance')) parts.push("its place in your book");
  parts.push('its risk checks');
  const last = parts.pop();
  return `Ranked by ${parts.join(', ')} and ${last}.`;
}
const UNTYPED_WORDS = "Where no type is shown, Lyra's rules didn't find one.";

/** One ranked name, as the render draws it: a kit row that opens the name's own page, ending on its priority. */
function NameRow({ result: d, name, demo }: { result: EmergingWinnerResult; name?: string; demo: boolean }) {
  const gate = d.surfaced ? null : firstFailedGate(d);
  return (
    <TickerRow
      symbol={d.symbol}
      company={nameLine(d.archetype, name)}
      // A held-back name shows no figure: the engine stores 0 for it, which would read as the worst score, and its
      // row already says Held back.
      score={d.surfaced ? d.priority_score : undefined}
      sub={d.surfaced ? 'priority' : undefined}
      href={`/emerging-winners/${encodeURIComponent(d.symbol)}`}
      // Up to 200 rows, each a page that reads the whole run: nothing is fetched before the reader chooses.
      prefetch={false}
      note={
        !d.surfaced || demo ? (
          <>
            {gate ? <span className="block break-words text-xs text-ink-2">Failed the {gate.label} gate</span> : null}
            <span className="mt-1 flex flex-wrap gap-1">
              {!d.surfaced ? <Tag kind="caution">Held back</Tag> : null}
              {demo ? <DataMark kind="sample" /> : null}
            </span>
          </>
        ) : undefined
      }
    />
  );
}

function OutlookStat({ title, sub, value, danger }: { title: string; sub: string; value: string; danger?: boolean }) {
  return (
    <div className="rounded-cell bg-well p-2 text-center">
      <div className={`text-base font-semibold ${danger ? 'text-negative-soft' : 'text-ink'}`}>{value}</div>
      <div className="text-xs text-ink-2">{title}</div>
      <div className="text-xs text-ink-3">{sub}</div>
    </div>
  );
}

/** What the model is trained on, its tested evidence and what is still illustrative: the truth, plainly. */
export function TrainedOnWords({ demo }: { demo: boolean }) {
  return (
    <div className="space-y-3 text-[12.5px] leading-relaxed text-ink-2">
      <p>
        <span className="font-semibold text-ink">Today: real historical outcomes, with a known
        bias.</span>{' '}
        The winner classifier (champion emerging-winner-classifier-real-v1) is a calibrated logistic
        trained on a point-in-time backtest corpus: 991 US symbols, 27,420 quarterly rows (2016-2025),
        matured 12-month first-touch labels, and EDGAR facts as-of entry dates. The corpus is
        survivor-biased - delisted names are absent - so precision is an optimistic bound, and curated
        names were quarantined from training. Every card still shows which domains drove the call:
        same inputs, same output, no black box.
      </p>
      <p>
        <span className="font-semibold text-ink">The backtest evidence, exactly.</span>{' '}
        The current exam is generation 3 (3 Aug 2026), on an untouched one-shot holdout: 1.69x lift at top-5% (90%
        range 1.39 to 2.10) and calibration error 0.084. Read it with three things: picking by volatility alone
        scores 1.40x; the sample leaves out delisted companies; and a challenger that scored 2.13x was refused
        because its lead over the champion was not clear of chance.
      </p>
      <p>
        <span className="font-semibold text-ink">What is still illustrative or missing.</span>{' '}
        The analogue library is unchanged: names marked &quot;(ref)&quot; are illustrative reference
        archetypes, not real tickers, until the real point-in-time snapshot store lands. The deep
        domains (government contracts, insider flow and sponsorship, adoption) are still unwired, so
        coverage is partial and reads &quot;not yet assessed&quot; rather than a guessed value. And
        nothing is promoted: the worst quarterly cohort precision is still weak and the
        live-calibration gate has no matured ledger pairs yet, so nothing here is surfaced as truth,
        advice, or a price target.
      </p>
      <p className="text-ink-3">
        {demo
          ? 'You are viewing illustrative output: the engine is built, not switched on. Every card is sample data generated by the real engine.'
          : 'You are viewing beta output: real scores logged to an immutable ledger, not surfaced as truth until they earn it.'}
      </p>
      <Link href="/models" className="inline-flex min-h-11 md:min-h-7 md:[@media(pointer:coarse)]:min-h-11 items-center gap-1 text-sm text-blue-info hover:text-blue-focus">
        See the full six-model stack and each model&apos;s stage <ArrowRight size={13} />
      </Link>
    </div>
  );
}

/** Names shown before "Show all": the first screen is a short ranked list, not 40 open cards (uplift, mockup explore-emerging-winners). */
const TOP = 6;

export function EmergingWinnerView({ queue, names = {} }: { queue: EmergingWinnerQueue; names?: Record<string, string> }) {
  const ranked = [...queue.queue.filter((r) => r.surfaced), ...queue.queue.filter((r) => !r.surfaced)];
  // Kept in the address, so Back from a name's page returns to the whole list, not to its first six.
  const [all, setAll] = useState(useSearchParams()?.get('all') === '1');
  const showAll = () => {
    setAll(true);
    window.history.replaceState(null, '', '/emerging-winners?all=1');
  };
  // The names the risk gates held back come after every ranked name, so they show only when the whole list does:
  // the heading then counts all of them, never just the few that fit.
  const passed = ranked.filter((r) => r.surfaced).length;
  // With nobody past the gates the held-back names are the whole list, so they show straight away.
  const fits = all || ranked.length <= TOP || passed === 0;
  const shown = fits ? ranked : ranked.filter((r) => r.surfaced).slice(0, TOP);
  const surfaced = shown.filter((r) => r.surfaced);
  const blocked = shown.filter((r) => !r.surfaced);
  const when = queue.generated_at ? runTime(queue.generated_at) : null;
  const row = (r: EmergingWinnerResult) => <NameRow key={r.symbol} result={r} name={names[r.symbol]} demo={queue.demo} />;

  return (
    <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
      <PageHeader title="Rising names" sub="Small companies that resemble past winners" />

      {/* First on the screen, until the model has earned more: this is a model under test, not a live pick list. */}
      {queue.demo ? (
        <Notice kind="caution" icon={FlaskConical} headline="Illustrative examples" lines={['These names are sample output from the engine, not a live run.']} />
      ) : (
        // runTime names its zone and locale, so the server and the browser print the same date.
        <Notice
          kind="caution"
          icon={FlaskConical}
          headline="A test run"
          lines={[
            'The model scores small companies on weekday nights while it is still being tested.',
            when ? `This list is its run of ${when}.` : 'This list is its latest run.',
            // A newer run had no complete result, so this is the whole run before it.
            ...(queue.passedOver
              ? [`A newer run, started ${runTime(queue.passedOver.runAt)}, has no complete result yet.`, 'This is the one before it.']
              : []),
            // Read from the model's own file, so it changes when the model does. Above the ranking, in sight.
            ...(ranked.length > 0 ? [championCautionLine()] : []),
          ]}
        />
      )}

      {ranked.length > 0 && (
        <section className="terminal-panel rounded-panel p-[16px]">
          <HeadlineFigure
            label="Ranked in this run"
            value={String(ranked.length)}
            note={passed === ranked.length ? 'All past the risk gates' : `${passed} past the risk gates, ${ranked.length - passed} held back`}
          />
        </section>
      )}

      {ranked.length === 0 && <p className="text-sub text-ink-2">No candidates in the current run.</p>}
      {ranked.length > 0 && passed === 0 && (
        <div className="text-sub text-ink-2">
          <p>No name passed the risk gates in this run.</p>
          <p>The {ranked.length === 1 ? 'name' : `${ranked.length} names`} held back {ranked.length === 1 ? 'is' : 'are'} below.</p>
        </div>
      )}

      {surfaced.length > 0 && <ul className="terminal-panel rounded-panel px-4" aria-label="Ranked names">{surfaced.map(row)}</ul>}

      {blocked.length > 0 && (
        <>
          <h2 className="pt-2 text-sub font-semibold text-ink-2">Filtered out by the risk gates ({blocked.length})</h2>
          <ul className="terminal-panel rounded-panel !border-dashed border-line-strong px-4" aria-label="Held back by the risk gates">{blocked.map(row)}</ul>
        </>
      )}

      {!fits && (
        <Action quiet wide onClick={showAll}>
          Show all {ranked.length}
        </Action>
      )}

      {/* Not in the render: how the list is ranked and what the model learned from, one tap deeper. */}
      <ListCard label="More about this list">
        {ranked.length > 0 ? (
          <OpeningRow name="How the list is ranked">
            <div className="space-y-1 text-sub text-ink-2">
              <p>{rankedByWords(ranked)}</p>
              {ranked.some((r) => isUnclassified(r.archetype)) ? <p>{UNTYPED_WORDS}</p> : null}
            </div>
          </OpeningRow>
        ) : null}
        <OpeningRow name="What the model is trained on">
          <TrainedOnWords demo={queue.demo} />
        </OpeningRow>
      </ListCard>

      {/* Plain words only: the engine's version id ("emerging-winner-engine-v1-shadow-live") is for the run log, not the page. */}
      {queue.engine_version && (
        <SourceLine words={queue.demo ? 'Emerging Winner model, sample output' : `Emerging Winner model, test run${queue.generated_at ? ` ${runDay(queue.generated_at)}` : ''}`} href="/models" />
      )}
    </div>
  );
}
