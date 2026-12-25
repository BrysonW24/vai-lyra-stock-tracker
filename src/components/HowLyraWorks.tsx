import type { ReactNode } from 'react';
import scoutSources from '@/lib/generated/scout-sources.json';
import { MIN_SAMPLE_FOR_CONFIDENCE, WIN_THRESHOLD_PCT } from '@/lib/track-record';
import { MIN_SPELLS } from '@/lib/score-test';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { HOW_IT_WORKS_ANCHOR } from '@/lib/how-it-works-links';
import { SCORE_BANDS_SENTENCE, STRONG_SCORE, WATCH_SCORE } from '@/lib/score-bands';
import { SOLO_NOT_SCORED_NOTE } from '@/lib/solo-not-scored';
import { MAX_PORTFOLIO_HEAT_PCT } from '@/lib/edge/trade-plan';
import { ONE_NAME_PCT } from '@/lib/size-limit';
import { BROKER_STEPS } from '@/components/portfolio/BrokerSteps';
import { Action, GroupLabel, ICON, IconTile, kitLabelClass, NumberTile, PlainRow, Tag } from '@/components/ScreenKit';
import { StatTiles } from '@/components/ScreenKitCards';
import { ChartKeys, SplitBar } from '@/components/ScreenKitCharts';
import { ExampleBar, MarksInOrder, MayAndMayNot, ScoreScale, SixSteps } from '@/components/HowLyraWorksPictures';
import { GitHubMark } from '@/components/GitHubMark';
import { HowFeedbackWorks } from '@/components/feedback/HowFeedbackWorks';
import { HowItWorksHashOpener } from '@/components/HowItWorksHashOpener';
import { BriefcaseBusiness, Calculator, Check, ChevronDown, Compass, Database, File, Flag, Lock, PencilLine, Send, Shield, Sparkles, Sprout, Target, Users, type LucideIcon } from 'lucide-react';

/**
 * In-app "How Lyra works", as account-how-it-works-v3.html draws it: the one rule and the six steps as a
 * picture, then one row per section in three named groups, one open at a time and all closed on arrival. A
 * closed row is an icon and a name; opened, it says its second line, then a picture or a few numbers and at
 * most a few short lines. Everything else a section says is one tap further, under "More detail". The numbers
 * mirror the code and the root doc HOW-LYRA-WORKS.md; when a weight changes, change both. No AI, no live data.
 * The rows are native disclosures; one small client piece opens the row a link points at (#pipeline, #score,
 * #watchlist-portfolio, #plan), since Safari may not.
 */

const SCOUT_FEEDS = scoutSources.filter((source) => source.kind === 'rss').length;

const REPO_DOC = 'https://github.com/BrysonW24/lyra-stock-intelligence/blob/main/HOW-LYRA-WORKS.md';

/** Same `name` on every section: the browser keeps one open at a time. */
const GROUP_NAME = 'how-lyra-works';

/** The five score parts and their caps, as the score section states them. */
const SCORE_PARTS: [label: string, cap: number][] = [
  ['MACD', 30],
  ['RSI', 25],
  ['Price', 15],
  ['Trend', 15],
  ['Volume', 15],
];
function Section({
  id,
  icon,
  title,
  second,
  children,
  detail,
}: {
  id?: string;
  icon: LucideIcon;
  title: string;
  /** Said once the row is open. */
  second?: string;
  children: ReactNode;
  /** The rest of what the section says, one tap further. */
  detail?: ReactNode;
}) {
  return (
    // A browser may open the row a link points at before React loads, so `open` can differ from the
    // server's HTML; that is expected, not a fault.
    <details name={GROUP_NAME} className="group border-b border-line last:border-b-0" suppressHydrationWarning>
      <summary className="flex min-h-[52px] cursor-pointer list-none items-center gap-3 py-1.5 [&::-webkit-details-marker]:hidden">
        <IconTile icon={icon} row />
        <span className="flex min-w-0 flex-1 flex-col justify-center">
          <span className="text-[16px] font-semibold leading-6 text-ink">{title}</span>
          {second ? <span className="hidden text-small text-ink-3 group-open:block">{second}</span> : null}
        </span>
        <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3 group-open:rotate-180" />
      </summary>
      {/* Target the body so fragment navigation also opens the disclosure. */}
      <div id={id} className="scroll-mt-36 space-y-[8px] pb-[12px] pt-[4px] text-sub leading-relaxed text-ink-2">
        {children}
        {detail ? (
          <details className="group/more">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1 text-sub font-medium text-blue-info [&::-webkit-details-marker]:hidden">
              More detail
              <ChevronDown aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="group-open/more:rotate-180" />
            </summary>
            <div className="space-y-2.5 text-sub leading-relaxed text-ink-2">{detail}</div>
          </details>
        ) : null}
      </div>
    </details>
  );
}

/** One named group of sections in its own card. */
function Group({ id, name, children }: { id: string; name: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-[8px]">
      <GroupLabel id={id}>{name}</GroupLabel>
      <div className="terminal-panel rounded-panel px-4">{children}</div>
    </section>
  );
}

/** Says a picture's bars and marks stand for nobody's figures. */
function Example({ children }: { children: ReactNode }) {
  return <p className="text-small text-ink-3">{children}</p>;
}

/** The first broker on the import screen, and the one most readers here use: its steps are given in full. */
const COMMSEC = BROKER_STEPS[0];

const IMPORT_STEPS = [
  'On Portfolio, choose Add holding, then Import from a broker',
  'Choose your files: CSV, Excel or PDF, every year you traded',
  'Tick the holdings to keep, then Save',
];

/** The size-limit picture: how much of the holdings the whole bar stands for, and an example before and after a buy. */
const LIMIT_BAR = { whole: ONE_NAME_PCT * 1.25, before: ONE_NAME_PCT * 0.6, after: ONE_NAME_PCT * 0.9 };

export function HowLyraWorks({ feedback = false }: { /** Feedback becomes a GitHub issue here, so the page says how that works, first. */ feedback?: boolean } = {}) {
  return (
    <div className="space-y-[12px]">
      <HowItWorksHashOpener group={GROUP_NAME} />
      <section aria-label="The rule" className="terminal-panel rounded-panel p-4 xl:max-w-[520px]">
        <p className={kitLabelClass}>How Lyra works</p>
        <p className="mt-[2px] text-[34px] font-bold leading-[1.1] tracking-[-0.02em] text-ink">The maths decides.</p>
        <p className="mt-[2px] text-body font-semibold text-blue-info">AI explains.</p>
        <div className="mt-[12px]">
          <SixSteps />
        </div>
      </section>

      <section aria-label="Sections" className="grid gap-[12px] xl:grid-cols-3 xl:items-start">
        <Group id="how-lyra-decides" name="How Lyra decides">
          {feedback ? (
            <Section id={HOW_IT_WORKS_ANCHOR.feedback} icon={PencilLine} title="How feedback works" second="Write it, see it, post it">
              <HowFeedbackWorks />
              <ul>
                <PlainRow icon={GitHubMark} name="Your feedback" second="Open or closed, with the link" href="/feedback" chevron />
              </ul>
            </Section>
          ) : null}
          <Section
            id={HOW_IT_WORKS_ANCHOR.pipeline}
            icon={Database}
            title="Where the data goes"
            second="Data, score, rank, send, check"
            detail={
              <>
                <p>Lyra uses fixed rules to score and rank stocks and choose which alerts to send.</p>
                <p>
                  Data is pulled by ordinary API calls, turned into a score by a fixed formula, ranked by
                  a relevance number, routed to your channels by a pure function, then every published
                  number is measured against reality so the ranking can be checked and corrected.
                </p>
                <p>
                  The scan runs about twice an hour; the score shown is recomputed on daily bars, and alerts
                  use the bars the scan stored.
                </p>
              </>
            }
          >
            <SixSteps />
            <p>Plain code at every step.</p>
            <p>The scan runs about twice an hour.</p>
            <p>On Solo, scores are recomputed from daily prices.</p>
            <p>Each score is measured against what happened next.</p>
          </Section>

          <Section
            id={HOW_IT_WORKS_ANCHOR.score}
            icon={Target}
            title="How the score is built"
            second="Five parts, 100 points"
            detail={
              <>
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
              </>
            }
          >
            <SplitBar label={`The 100 points: ${SCORE_PARTS.map(([name, cap]) => `${name} ${cap}`).join(', ')}`} parts={SCORE_PARTS.map(([name, share], tone) => ({ name, share, tone }))} />
            <ChartKeys label="The five parts and their caps" keys={SCORE_PARTS.map(([name, cap], slot) => ({ name, value: String(cap), slot }))} />
            <ScoreScale watch={WATCH_SCORE} strong={STRONG_SCORE} />
            <p>
              <strong className="text-ink">{WATCH_SCORE}</strong> is worth watching.
            </p>
            <p>
              <strong className="text-ink">{STRONG_SCORE}</strong> is a strong setup.
            </p>
            <p>A high score is a fallen share turning up, not a breakout.</p>
          </Section>

          <Section
            id={HOW_IT_WORKS_ANCHOR.sent}
            icon={Send}
            title="What gets sent"
            second="Yours first, 6 an hour by default"
            detail={
              <>
                <p>What you hold or watch comes first.</p>
                <p>Below relevance 40 is dropped, by default.</p>
                <p>At most 6 alerts an hour, by default.</p>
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
                <p>Messages, in Account, lists your last 100 account messages.</p>
                <p>Direct Telegram deliveries stay in your chat.</p>
                <p>The morning guide and the evening briefing go straight to Telegram and are not listed there.</p>
              </>
            }
          >
            <StatTiles
              tiles={[
                { figure: '1st', label: 'What you hold or watch' },
                { figure: '40', label: 'Lowest relevance' },
                { figure: '6', label: 'Alerts an hour' },
              ]}
            />
            <p>40 and 6 are the defaults.</p>
            <p>Quiet hours hold alerts, and none are lost.</p>
            <p>Safety alerts always arrive.</p>
          </Section>

          <Section
            id={HOW_IT_WORKS_ANCHOR.trackRecord}
            icon={Shield}
            title="Why trust the ranking"
            second="Every score is checked later"
            detail={
              <>
                <p>A setup counts as a win when it closed more than {WIN_THRESHOLD_PCT}% above that price, Lyra&apos;s estimate for trading costs.</p>
                <p>The track record shows the measured win rate, or says &quot;Not measured yet&quot;.</p>
                <p>Under {MIN_SAMPLE_FOR_CONFIDENCE} results, it shows how many rose and no rate.</p>
                <p>&quot;Measured since&quot; is the day of the first strong setup it counts.</p>
                <p>Against the market counts each stock once in each four-week stretch and takes off trading costs.</p>
                <p>To pass, Strong setups must beat both the average scanned stock and the Nasdaq-100, in rising and in falling markets.</p>
                <p>
                  A formula you cannot check is just a guess with better manners. So every published number
                  is measured: each setup is labelled with its real forward return at 1, 5, 20 and 60 days
                  - computed from the same candles that scored it, so it is reproducible.
                </p>
                <p>
                  The track record shows the measured win rate or says &quot;Not measured yet&quot; - it
                  never shows a decorative number. The weights are only changed by a person, against those
                  measured outcomes. You are
                  never asked to trust the weights - you are shown whether they predicted reality.
                </p>
                <p>One stock can give several signals as its score is re-read, so the counts overlap and are not that many separate trades.</p>
                <p>The list of every signal keeps the first one of each trading day for a name in a band, so it is shorter than the counts.</p>
                <p>A day is a trading day on the stock&apos;s own exchange, read at the hour the signal was made.</p>
                <p>
                  Against the market compares Strong setups with what the average stock Lyra scans, and a fund that follows
                  the Nasdaq-100, did over the same hours.
                </p>
                <p>It uses prices only, with no dividends.</p>
                <p>Setups come in bunches, so each four weeks counts as one stretch, and Lyra gives no verdict on fewer than {MIN_SPELLS}.</p>
                <p>The bars by score count how many Strong setups beat that average stock after 20 trading days and 0.3% in costs.</p>
                <p>Setups on one day move together, so the true range around each count is wider than the one drawn.</p>
              </>
            }
          >
            <MarksInOrder
              label="Checked 1, 5, 20 and 60 trading days after the setup fired"
              marks={[
                { name: 'Fired', at: 0, from: true },
                { name: '1', at: 0.15 },
                { name: '5', at: 0.32 },
                { name: '20', at: 0.6 },
                { name: '60 days', at: 1 },
              ]}
            />
            <p>Every setup is checked after 1, 5, 20 and 60 trading days, from the price at the close of the hour it fired.</p>
            <p>A win closed more than {WIN_THRESHOLD_PCT}% above that price.</p>
            <p>Only a person changes the weights.</p>
          </Section>

          <Section
            icon={Compass}
            title="The scout"
            second="3 items, 2 sources, 14 days"
            detail={
              <p>
                The scout asks {SCOUT_FEEDS} free news feeds, plus Finnhub where its free key is set,
                and attaches each item to a theme by plain keyword matching. Something is promoted to an idea only when it recurs in{' '}
                <strong className="text-ink">3+ items from 2+ independent sources</strong> inside a
                14-day window - one outlet repeating a story is marketing; several independently is
                signal. Confidence is pure breadth math, never a model&apos;s opinion. An optional AI
                &quot;read&quot; can rephrase the evidence headlines, but the card never depends on it.
              </p>
            }
          >
            <StatTiles
              tiles={[
                { figure: '3', label: 'items' },
                { figure: '2', label: 'sources' },
                { figure: '14', label: 'days' },
              ]}
            />
            <p>An idea needs 3 items from 2 sources within 14 days.</p>
            <p>Reads {SCOUT_FEEDS} news feeds, and sorts each item into a theme by keyword.</p>
            <p>Confidence is a count, not an opinion.</p>
          </Section>

          <Section
            icon={Sparkles}
            title="What AI may do"
            second="Explains. Never scores."
            detail={
              <>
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
              </>
            }
          >
            <MayAndMayNot />
            <p className="font-semibold text-ink">It never invents a number.</p>
            <p>Any number not in the data is removed.</p>
          </Section>
        </Group>

        <Group id="your-portfolio-and-trades" name="Your portfolio and trades">
          <Section
            icon={Flag}
            title="Your goal"
            second="A target amount and your pace"
            detail={
              <p>
                Tell Lyra your goal in plain words - &quot;grow steadily&quot; or &quot;max upside, high
                risk&quot; - and the AI translates that into a ranking policy: which setups to float to
                the top and how to frame them. The AI reasons about the policy once, when you say it; the
                engine then runs that policy for free on every hourly brief. It reshapes what you look at,
                never crossing into &quot;buy this / sell that&quot; - Lyra stays research, not advice.
              </p>
            }
          >
            <ExampleBar
              label="An example: a bar towards a target, with a mark for where being on pace would be"
              fill={0.42}
              marks={[0.66]}
              words={[{ text: 'Now', at: 0.42 }, { text: 'On pace', at: 0.66 }, { text: 'Target', at: 1 }]}
            />
            <Example>An example, not your goal.</Example>
            <p>With an account, you can set a target amount and see your pace on Home.</p>
            <div className="space-y-[4px]">
              <Tag kind="caution">Planned</Tag>
              <p>Tell Lyra your goal in plain words.</p>
              <p>Lyra will reorder what you see to match.</p>
              <p>It never says buy or sell.</p>
            </div>
          </Section>

          <Section id={HOW_IT_WORKS_ANCHOR.watchlistPortfolio} icon={BriefcaseBusiness} title="Your watchlist and portfolio" second="Prices, levels and gains"
            detail={
              <>
                <p>Each list says when its prices were read: under the list when they share one close, and on each row when they do not.</p>
                <p>On your watchlist, a rule is met when the score reaches your threshold and, if you set a price level, the price is at or under it.</p>
                <p>On an account, alerts go out at {STRONG_SCORE} or more.</p>
                <p>Your plan level on a holding is the price where you would look at it again.</p>
                <p>With a range, Lyra says whether the price is above it, below it or inside it.</p>
                <p>
                  {"Cost basis, average price and gain use each holding's shares and price as the note on its row says: counted in today's shares, used as saved, or left out when Lyra cannot tell."}
                </p>
                <p>Saving a name keeps its score and price at that moment, on this device only.</p>
                <p>A saved name says its price is not checked when Lyra could not read its share splits, because a split can look like a fall.</p>
                <p>On Solo, your watchlist and holdings are saved in this browser.</p>
                <p>Solo sends no alerts.</p>
                <p>On Solo, scores are recomputed from daily prices.</p>
                <p>{SOLO_NOT_SCORED_NOTE}</p>
              </>
            }
          >
            <ExampleBar
              label="An example: a price a little above the level you set"
              marks={[0.35, 0.62]}
              words={[{ text: 'Your level', at: 0.35 }, { text: 'Price now', at: 0.62 }]}
            />
            <Example>An example, not one of your names.</Example>
            <p>Prices, and how close each one is to your level, come from the latest market prices Lyra can read.</p>
            <p>Gain is on what you paid, as if sold today, before tax.</p>
            <p>Prices only, no dividends.</p>
          </Section>

          <Section id={HOW_IT_WORKS_ANCHOR.brokerImport} icon={File} title="Import from a broker" second="Your trades, from the broker's own file"
            detail={
              <>
                <p>Lyra reads CommSec, Stake and Interactive Brokers files, and other files by their column names.</p>
                <p>A file can be CSV, Excel or PDF, and you can choose several at once.</p>
                <p>Choose every year you traded, so sales and earlier purchases are counted.</p>
                <p>To get your file from {COMMSEC.broker}:</p>
                <ol aria-label={`Getting your file from ${COMMSEC.broker}`} className="list-decimal space-y-1 pl-5">
                  {COMMSEC.steps.map((step) => <li key={step}>{step}</li>)}
                </ol>
                <p>The import screen lists the same steps for Stake and Interactive Brokers.</p>
                <p>Its share codes are looked up for share splits, with no quantity, price or date.</p>
                <p>You see every holding the file makes before anything is saved, and you tick the ones to keep.</p>
                <p>When you press Save in an account, the names you tick are sent, with their sales in this file.</p>
                <p>On Solo, holdings are saved in this browser and sales are not saved.</p>
                <p>Check each row against your broker before you rely on it.</p>
                <p>For tax, use your broker&apos;s own statements.</p>
              </>
            }
          >
            <ol aria-label="Importing, in order" className="grid gap-[8px] text-ink">
              {IMPORT_STEPS.map((step, place) => (
                <li key={step} className="grid grid-cols-[36px_minmax(0,1fr)] items-center gap-[12px]">
                  <NumberTile n={place + 1} />
                  {step}
                </li>
              ))}
            </ol>
            <p className="grid grid-cols-[16px_minmax(0,1fr)] gap-[8px]">
              <Lock aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="mt-[2px]" />
              Your file is read on this device and is never uploaded.
            </p>
          </Section>

          <Section id={HOW_IT_WORKS_ANCHOR.tradeCheck} icon={Check} title="Check a trade first" second="Its cost, its size and your tax date"
            detail={
              <>
                <p>On Portfolio, open Check a trade first.</p>
                <p>Choose Buying or Selling, then type the ticker, the shares and the price per share.</p>
                <p>It shows the share of your holdings that name is now, and what it would become.</p>
                <p>When a buy would take one name over your size limit, it says so.</p>
                <p>That is the maximum position size you chose in setup, or {ONE_NAME_PCT}% of your holdings if you chose none.</p>
                <p>For a sale, it shows the cost to sell, and the gain or loss on those shares after that cost and before tax.</p>
                <p>It also gives the date your shares reach 12 months, which capital gains tax counts.</p>
                <p>The 50% discount at 12 months covers only gain made before 1 July 2027.</p>
                <p>Gain made from that day is adjusted for inflation instead.</p>
                <p>A minimum tax of 30% can also apply to that gain.</p>
                <p>That is from the Australian Taxation Office&apos;s page on the change, updated 18 Dec 2026.</p>
                <p>Lyra is not a tax adviser.</p>
                <p>You can write why you are making the trade.</p>
                <p>That reason is kept on this device and offered when you log the trade.</p>
                <p>Costs are Lyra&apos;s estimate for a small account, not your broker&apos;s quote.</p>
                <p>It is research, not advice.</p>
              </>
            }
          >
            {([['This name now', LIMIT_BAR.before], ['After this buy', LIMIT_BAR.after]] as const).map(([name, share]) => (
              <div key={name}>
                <p aria-hidden className="text-ink">{name}</p>
                <ExampleBar label={`${name}: an example under the size limit`} fill={share / LIMIT_BAR.whole} marks={[ONE_NAME_PCT / LIMIT_BAR.whole]} />
              </div>
            ))}
            <Example>An example: the mark is your size limit, {ONE_NAME_PCT}% if you chose none.</Example>
            <p>Lyra shows what you pay or get, and about what it costs to buy and later sell.</p>
            <p>The check logs nothing and places no order.</p>
          </Section>

          <Section id={HOW_IT_WORKS_ANCHOR.plan} icon={Calculator} title="Plan a trade" second="Sizing from your own numbers"
            detail={
              <>
                <p>Account size is your whole account: your cash and what you already hold.</p>
                <p>At risk if the stop is hit is the share of the account you would lose.</p>
                <p>Most in one name is the most of the account one position may take.</p>
                <p>With a $10,000 account and 1% at risk, the risk budget is $100, and the cost to buy and sell counts towards it.</p>
                <p>The plan only spends cash, the account less what you hold, so the book is never more than 100% invested.</p>
                <p>Invested across your book is what you hold plus this plan, as a share of the account.</p>
                <p>Over {MAX_PORTFOLIO_HEAT_PCT}%, the plan says so.</p>
                <p>With no cash saved, the plan uses an example amount and counts only this plan.</p>
                <p>The size is an example from your numbers.</p>
                <p>Costs and the price you actually get can differ.</p>
              </>
            }
          >
            <MarksInOrder label="The stop is below your entry and the target is above it" marks={[{ name: 'Stop', at: 0 }, { name: 'Entry', at: 0.45, from: true }, { name: 'Target', at: 1 }]} />
            <p>Stop is the price below your entry where the plan ends at a loss.</p>
            <p>Target is the price above it where the plan ends at a gain.</p>
            <p>Both are optional.</p>
            <p>Copying the size never places an order.</p>
          </Section>
        </Group>

        <Group id="research" name="Research">
          <Section id={HOW_IT_WORKS_ANCHOR.insiders} icon={Users} title="Insider trades" second="What each SEC filing shows"
            detail={
              <>
                <p>Solo has no insider records.</p>
                <p>The 30 days are counted by filing date and end on the scan date.</p>
                <p>Records with incomplete details are left out.</p>
                <p>Company expansion reports are not connected yet.</p>
              </>
            }
          >
            <p>Lyra checks up to six recent Form 4 filings per company in the Rising names scan.</p>
            <p>Each row is one reported purchase or sale.</p>
            <p>The filing alone cannot tell you why someone traded.</p>
            <div className="grid gap-[8px] pt-[6px]">
              <Action href="/filings" quiet wide>Company filings</Action>
              <Action href="/investors" quiet wide>Well-known investors</Action>
            </div>
          </Section>

          <Section
            icon={Sprout}
            title="Small company research"
            second={`Written research to ${RESEARCH_AS_OF}`}
            detail={
              <>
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
              </>
            }
          >
            <p>
              Small Caps ranks the small and micro companies in Lyra&apos;s written research, which runs to{' '}
              {RESEARCH_AS_OF} and is not a live feed.
            </p>
          </Section>
        </Group>
      </section>

      <Action quiet wide href={REPO_DOC} external>
        Read the full version
      </Action>
      <p className="text-small leading-relaxed text-ink-3">Research only, not financial advice.</p>
    </div>
  );
}
