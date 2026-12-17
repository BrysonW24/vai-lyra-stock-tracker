import scoutSources from '@/lib/generated/scout-sources.json';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { HOW_IT_WORKS_ANCHOR } from '@/lib/how-it-works-links';
import { SCORE_BANDS_SENTENCE, STRONG_SCORE } from '@/lib/score-bands';
import { SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';
import { Briefcase, ChevronDown, Cpu, Gauge, Layers, ListChecks, Radar, ShieldCheck, Sparkles, Target } from 'lucide-react';

/**
 * In-app "How Lyra Works" explainer - a readable, grounded walk through the decision process:
 * how signals are pulled and scored, how sends are ranked, why the ranking is auditable, and
 * exactly where AI is (and is not) in the loop. The numbers here mirror the code and the full
 * root doc HOW-LYRA-WORKS.md; when a weight changes, change both. No AI, no live data - static.
 */

const SCOUT_FEEDS = scoutSources.filter((source) => source.kind === 'rss').length;

const REPO_DOC = 'https://github.com/BrysonW24/vai-lyra-stock-tracker/blob/main/HOW-LYRA-WORKS.md';

function Section({
  id,
  icon: Icon,
  title,
  children,
}: {
  id?: string;
  icon: typeof Cpu;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <details className="group terminal-panel rounded-panel px-4">
      <summary className="flex min-h-14 cursor-pointer list-none items-center gap-3 py-2 text-body font-semibold text-ink [&::-webkit-details-marker]:hidden">
        <span className="grid size-10 shrink-0 place-items-center rounded-control bg-blue-tint text-blue-info">
          <Icon aria-hidden size={20} />
        </span>
        {title}
        <ChevronDown size={18} aria-hidden className="ml-auto shrink-0 text-ink-3 group-open:rotate-180" />
      </summary>
      {/* Target the body so fragment navigation also opens the disclosure. */}
      <div id={id} className="scroll-mt-36 space-y-2.5 pb-4 text-sub leading-relaxed text-ink-2">{children}</div>
    </details>
  );
}

function Mono({ children }: { children: string }) {
  return (
    <div className="overflow-x-auto rounded-cell border border-line bg-well p-3">
      <pre className="font-mono text-xs leading-relaxed text-ink-2">{children}</pre>
    </div>
  );
}

export function HowLyraWorks() {
  return (
    <div className="space-y-3">
      <div className="rounded-panel bg-blue-tint p-4">
        <p className="text-body font-semibold text-ink">The maths decides. AI explains.</p>
        <p className="mt-1 text-sub text-ink-2">Lyra uses fixed rules to score and rank stocks and choose which alerts to send.</p>
      </div>

      <Section id={HOW_IT_WORKS_ANCHOR.pipeline} icon={Cpu} title="How the scan works">
        <p>
          Data is pulled by ordinary API calls, turned into a score by a fixed formula, ranked by
          a relevance number, routed to your channels by a pure function, then every published
          number is measured against reality so the ranking can be checked and corrected.
        </p>
        <p>
          The scan runs about twice an hour; the score shown is recomputed on daily bars, and alerts
          use the bars the scan stored.
        </p>
        <Mono>{`DATA ─▶ indicators ─▶ SCORE 0-100 ─▶ status/action
       ─▶ your portfolio & watchlist overlays
       ─▶ RELEVANCE rank ─▶ notification ROUTER ─▶ you
                              │
                              ▼
          OUTCOME LOOP: measure forward returns,
          arm human retuning  (the audit trail)`}</Mono>
      </Section>

      <Section id={HOW_IT_WORKS_ANCHOR.score} icon={Gauge} title="How scores work">
        <p>
          Each stock gets an additive <strong className="text-ink">0-100</strong> score from
          five hard-capped blocks. Every rule reads a raw indicator and contributes 0 when its
          input is missing - it is never guessed.
        </p>
        <ul className="space-y-1">
          <li>• RSI (cap 25) - rewards the 35-50 reset band and a rising RSI</li>
          <li>• MACD (cap 30) - rewards a still-negative histogram that is turning up</li>
          <li>• Price location (cap 15) - rewards sitting near the 60-period low</li>
          <li>• Trend (cap 15) - rewards price above / near the 200-day average</li>
          <li>• Volume (cap 15) - rewards participation rising into the move</li>
        </ul>
        <p>
          The score maps to a state:{' '}
          <strong className="text-ink">{SCORE_BANDS_SENTENCE}</strong> A drop of more than 8
          weakens it. It is a dip / early-turn read: a high score means &quot;beaten-down name
          turning up&quot;, not a breakout to new highs.
        </p>
        <p>It is not a price target, and not a rating of the company&apos;s fundamentals.</p>
        <p>
          Today&apos;s scan works each score out on daily bars, while an alert sent during the day reads
          hourly bars, so the two can show different scores for the same name.
        </p>
      </Section>

      <Section icon={ListChecks} title="Which alerts get sent">
        <p>
          Of everything that happens each scan, a relevance number decides what is worth your
          attention. The biggest lever is <strong className="text-ink">you</strong> - a move
          in something you hold or watch outranks a textbook setup in a name you have never looked
          at.
        </p>
        <p>
          A pure 10-rule router then decides deliver / hold / drop from your settings and clock:
          anything below your relevance floor (default 40) is dropped; you are capped at a default
          6 alerts an hour; and quiet-hours or capped alerts are{' '}
          <strong className="text-ink">held, never lost</strong> - late beats lost.
          Safety-critical alerts always get through.
        </p>
      </Section>

      <Section icon={ShieldCheck} title="How to check the ranking">
        <p>
          A formula you cannot check is just a guess with better manners. So every published number
          is measured: each setup is labelled with its real forward return at 1, 5, 20 and 60 days
          - computed from the same candles that scored it, so it is reproducible.
        </p>
        <p>
          The track record shows the measured win rate or says &quot;not yet measured&quot; - it
          never shows a decorative number. The weights are only changed by a person, against those
          measured outcomes. You are
          never asked to trust the weights - you are shown whether they predicted reality.
        </p>
      </Section>

      <Section icon={Radar} title="News, contracts and partnerships">
        <p>
          The scout asks {SCOUT_FEEDS} free news feeds, plus Finnhub where its free key is set,
          and attaches each item to a theme by plain keyword matching. Something is promoted to an idea only when it recurs in{' '}
          <strong className="text-ink">3+ items from 2+ independent sources</strong> inside a
          14-day window - one outlet repeating a story is marketing; several independently is
          signal. Confidence is pure breadth math, never a model&apos;s opinion. An optional AI
          &quot;read&quot; can rephrase the evidence headlines, but the card never depends on it.
        </p>
      </Section>

      <Section icon={Sparkles} title="Where AI helps">
        <p>
          <strong className="text-ink">AI may:</strong> explain a signal in plain English,
          answer questions grounded in your dashboard, and write the optional scout read. Its
          answers are stripped of any number that is not in the underlying data.
        </p>
        <p>
          <strong className="text-ink">AI may not:</strong> compute a score, rank an alert,
          build an order, or touch the notification path. Those are plain code, and a test fails
          the build if any AI route slips past its guard. On this build, AI runs on your own key
          when you add one; it is never required for the signals or the alerts.
        </p>
      </Section>

      <Section icon={Target} title="What’s next for goals">
        <p className="text-xs uppercase tracking-wide text-ink-dim">Design / roadmap</p>
        <p>
          Tell Lyra your goal in plain words - &quot;grow steadily&quot; or &quot;max upside, high
          risk&quot; - and the AI translates that into a ranking policy: which setups to float to
          the top and how to frame them. The AI reasons about the policy once, when you say it; the
          engine then runs that policy for free on every hourly brief. It reshapes what you look at,
          never crossing into &quot;buy this / sell that&quot; - Lyra stays research, not advice.
        </p>
      </Section>

      <Section id={HOW_IT_WORKS_ANCHOR.watchlistPortfolio} icon={Briefcase} title="Your watchlist and portfolio">
        <p>Prices, and how close each one is to your level, come from the latest market prices Lyra can read.</p>
        <p>Each list says when its prices were read: under the list when they share one close, and on each row when they do not.</p>
        <p>On your watchlist, a rule is met when the score reaches your threshold and, if you set a price level, the price is at or under it.</p>
        <p>On an account, alerts go out at {STRONG_SCORE} or more.</p>
        <p>Gain is on what you paid, as if sold today, before tax.</p>
        <p>Prices only, no dividends.</p>
        <p>
          {"Cost basis, average price and gain use each holding's shares and price as the note on its row says: counted in today's shares, used as saved, or left out when Lyra cannot tell."}
        </p>
        <p>On Solo, your watchlist and holdings are saved in this browser.</p>
        <p>Solo sends no alerts.</p>
        <p>On Solo, scores are recomputed from daily prices.</p>
        <p>{SOLO_NOT_SCORED_NOTE}</p>
      </Section>

      <Section icon={Layers} title="Small company research">
        <p>
          Small Caps ranks the small and micro companies in Lyra&apos;s written research, which runs to{' '}
          {RESEARCH_AS_OF} and is not a live feed.
        </p>
        <p>
          Each research score is built from six parts you can open on a name: how directly it fits its
          theme, how hard its step in the supply chain is to replace, the evidence on record, price
          momentum, financial quality and how easy it is to trade.
        </p>
        <p>The theme&apos;s own capital flow and confidence count too, and a penalty for crowding, hype and dilution is taken off.</p>
        <p>
          Only price momentum comes from the scan, and only for a name the scan covers; otherwise that part
          is left out and the rest rescaled, so no score rests on a placeholder.
        </p>
        <p>
          Several signals marks a name where two or more independent kinds of signal meet, such as a
          bottleneck, a government award, an institutional holder or a capital event.
        </p>
      </Section>

      <div className="rounded-panel border border-line bg-chrome p-3 text-center">
        <a
          href={REPO_DOC}
          target="_blank"
          rel="noreferrer"
          className="text-xs font-semibold text-blue-info hover:underline"
        >
          Read the full, code-cited version →
        </a>
        <p className="mt-1 text-xs text-ink-dim">
          Every claim above is grounded in the source and traceable to a file and line.
        </p>
      </div>
    </div>
  );
}
