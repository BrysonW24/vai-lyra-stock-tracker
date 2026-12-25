/**
 * One goal message as a page (goal-message-b-v3.html, frames 2 and 2b), and the list of the ones before it.
 *
 * The figures are the message's own, each with the day it was said for: never "today". What is drawn around them is
 * from daily closes, and a picture that cannot be drawn whole is left out while its words stay. Counts, never a rate.
 * A fall is worded and drawn at the same size as a rise.
 */
import { CalendarOff, Users } from 'lucide-react';
import type { ReactNode } from 'react';
import { EmptyState, HeadlineFigure, HeadlineRow, ListCard, Notice, SourceLine, TickerRow } from '@/components/ScreenKit';
import { AgainstIndexChart, ChartKeys, LinesChart } from '@/components/ScreenKitCharts';
import { ColumnsChart } from '@/components/ScreenKitColumns';
import type { KeptMessage, MessagePictures } from '@/lib/goal-messages/read';
import type { Became, Span } from '@/lib/goal-messages/since';
import type { SaidIdea, SaidLine } from '@/lib/goal-messages/words';
import { dayLabel } from '@/lib/local-day';

const CARD = 'terminal-panel rounded-panel';
const PAD = 'grid gap-[12px] px-[16px] pb-[16px]';
const TITLE = 'px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink';

const signed = (n: number, places = 1): string => {
  const text = Math.abs(n).toFixed(places);
  return `${Number(text) === 0 ? '' : n > 0 ? '+' : '-'}${text}%`;
};
/** "+24%", or "+4.2%" under ten, as the message rounds. */
const rounded = (n: number) => signed(n, Math.abs(n) < 10 ? 1 : 0);
/** "21 Dec": the day without its weekday. */
const shortDay = (day: string) => dayLabel(day).split(' ').slice(1).join(' ');
const ends = ({ from, to }: Span) => [shortDay(from), shortDay(to)];
const sourceOf = ({ source, on }: SaidLine) => (source && on ? `${source}, ${on}` : undefined);

/** A reason or a risk that has no picture, in the message's own words. */
function Said({ line }: { line: SaidLine }) {
  return <HeadlineRow title={line.text} meta={sourceOf(line)} whole />;
}

/** What the price did after the message: the first thing a reader opens an old one for. */
function SinceCard({ became, closeOn }: { became: Became; closeOn: string | null }) {
  return (
    <section className={CARD} data-goal-message="since">
      <h2 className={TITLE}>Since this message</h2>
      <div className={PAD}>
        {became.state === 'known' ? (
          <>
            <HeadlineFigure value={rounded(became.since.pct)} note={`From the ${shortDay(became.since.from)} close to the ${shortDay(became.since.to)} close`} />
            <AgainstIndexChart own={became.since.line} days={ends(became.since)} label={`${rounded(became.since.pct)} from ${shortDay(became.since.from)} to ${shortDay(became.since.to)}`} />
            <p className="text-small text-ink-3">Yahoo Finance, before dividends and costs</p>
          </>
        ) : became.state === 'none_yet' ? (
          <p className="text-sub text-ink-2">No market day has closed since{closeOn ? ` the ${shortDay(closeOn)} close` : ''} yet.</p>
        ) : became.state === 'no_price' ? (
          <p className="text-sub text-ink-2">The message gave no closing price to count from.</p>
        ) : (
          <p className="text-sub text-ink-2">Its prices since then could not be read.</p>
        )}
      </div>
    </section>
  );
}

function Tie({ idea, peer }: { idea: SaidIdea; peer: MessagePictures['peer'] }) {
  if (!idea.tie) return null;
  const { company, how } = idea.tie;
  const together = peer?.together;
  if (!peer || !together) return <div className={PAD}><p className="text-sub text-ink-2">{`Same industry as ${company}, which you ${how}`}</p></div>;
  const { mine, theirs } = together;
  return (
    <div className={PAD}>
      <HeadlineFigure label={`Moved with ${company}`} value={`${together.same} of ${together.of} days`} note={`Same industry, and you ${how} ${peer.symbol}`} />
      <LinesChart
        lines={[{ name: idea.symbol, points: mine.line, slot: 0 }, { name: peer.symbol, points: theirs.line, slot: 1 }]}
        days={ends(mine)}
        label={`${idea.symbol} ${rounded(mine.pct)} and ${peer.symbol} ${rounded(theirs.pct)} from ${shortDay(mine.from)} to ${shortDay(mine.to)}`}
      />
      <ChartKeys label="What each line is" keys={[{ name: idea.symbol, value: rounded(mine.pct), slot: 0 }, { name: peer.symbol, value: rounded(theirs.pct), slot: 1 }]} />
    </div>
  );
}

function Evidence({ idea, bars }: { idea: SaidIdea; bars: number[] | null }) {
  const { setups, insiders, why, notes } = idea;
  if (!setups && !insiders && !why.length) return null;
  return (
    <section className={CARD} data-goal-message="evidence">
      {setups ? (
        <div className={`${PAD} pt-[12px]`}>
          <HeadlineFigure label="Setups like this" value={`${setups.rose.toLocaleString('en-AU')} of ${setups.of.toLocaleString('en-AU')} rose`} note={`${setups.days} trading days later, after costs`} />
          {bars ? (
            <ColumnsChart
              columns={bars.map((move, i) => ({ name: `Setup ${i + 1}`, value: move, tone: 'ink' as const }))}
              label={`The ${bars.length} past setups, worst to best: from ${signed(bars[0]!)} to ${signed(bars[bars.length - 1]!)}`}
              format={(value) => `${value}%`}
              foot={[{ says: 'Worst', edge: 0 }, { says: 'Best', edge: bars.length }]}
            />
          ) : null}
          <p className="text-small text-ink-2">{setups.limit}</p>
          {setups.source && setups.on ? <p className="text-small text-ink-3">{`Lyra's ${setups.source}, ${setups.on}`}</p> : null}
        </div>
      ) : null}
      {insiders || why.length ? (
        <ul className={`px-[16px] ${setups ? 'border-t border-line' : ''}`}>
          {insiders ? <HeadlineRow icon={Users} title={`${insiders.people} ${insiders.people === 1 ? 'insider' : 'insiders'} bought`} meta={`Filed since ${insiders.since}${insiders.source ? `, ${insiders.source}` : ''}`} metaWraps value={insiders.bought} /> : null}
          {why.map((line) => <Said key={line.text} line={line} />)}
        </ul>
      ) : null}
      {notes.length ? <div className="border-t border-line px-[16px] py-[12px] text-small text-ink-3">{notes.map((note) => <p key={note}>{note}</p>)}</div> : null}
    </section>
  );
}

function Risks({ idea, run, bars }: { idea: SaidIdea; run: Span | null; bars: boolean }) {
  // The worst setup is the lowest bar. It stays in words when it has no bar, or is the only risk there is.
  const others = idea.wrong.filter((line) => !line.text.startsWith('The worst of '));
  const lines = bars && (idea.run || others.length) ? others : idea.wrong;
  const fell = idea.run !== null && idea.run.pct < 0;
  return (
    <section className={CARD} data-goal-message="risks">
      <h2 className={TITLE}>What could go wrong</h2>
      {idea.run ? (
        <div className={PAD}>
          <HeadlineFigure label={fell ? 'It had been falling' : 'It had already run'} value={rounded(idea.run.pct)} note={`In ${idea.run.days} days, and it ${fell ? 'could keep falling' : 'could give that back'}`} />
          {run ? <AgainstIndexChart own={run.line} days={ends(run)} label={`${rounded(idea.run.pct)} from ${shortDay(run.from)} to ${shortDay(run.to)}`} /> : null}
        </div>
      ) : null}
      {lines.length ? <ul className={`px-[16px] ${idea.run ? 'border-t border-line' : ''}`}>{lines.map((line) => <Said key={line.text} line={line} />)}</ul> : null}
    </section>
  );
}

/** A message with a company in it. `action` is the page's one main button. */
export function IdeaMessage({ idea, pictures, action }: { idea: SaidIdea; pictures: MessagePictures; action: (symbol: string) => ReactNode }) {
  const { became, peer, bars, run } = pictures;
  const { closeOn, priceSource } = idea;
  // With no price of its own, the run is the one figure here from closing prices.
  const [pricesFrom, pricesTo] = closeOn ? [priceSource, closeOn] : [idea.run?.source, idea.run?.on];
  const move = idea.move;
  // "118.40 (currency not known)": the row keeps the figure on one line, so what is said of it goes under.
  const [, figure, about] = /^(.+?)(?: \((.+)\))?$/.exec(idea.price ?? '') ?? [];
  return (
    <>
      <section className={CARD} data-goal-message="idea">
        <h2 className={TITLE}>Worth a look</h2>
        <ul className="px-[16px]">
          <TickerRow
            symbol={idea.symbol}
            company={idea.company}
            value={figure}
            sub={move !== null ? `${signed(move)}${closeOn ? ` on ${shortDay(closeOn)}` : ''}` : undefined}
            tone={move === null || move === 0 ? 'flat' : move > 0 ? 'up' : 'down'}
          />
        </ul>
        {about ? <p className="px-[16px] pb-[12px] text-small text-ink-3">{`Price: ${about}`}</p> : null}
        <Tie idea={idea} peer={peer} />
      </section>
      <SinceCard became={became} closeOn={closeOn} />
      <Evidence idea={idea} bars={bars} />
      <Risks idea={idea} run={run} bars={bars !== null} />
      {action(idea.symbol)}
      <SourceLine words={[pricesFrom && pricesTo ? `Prices: ${pricesFrom}, ${dayLabel(pricesTo)} close` : null, 'Past results do not predict the next one', 'Research, not advice'].filter(Boolean).join(' · ')} />
    </>
  );
}

/** A day with no company, in the message's own words. */
export function PlainMessage({ kind, lines }: { kind: 'unread' | 'words'; lines: string[] }) {
  const rest = kind === 'unread' ? lines.filter((line) => !line.startsWith('Lyra could not look for a company')) : lines;
  return (
    <>
      {kind === 'unread' ? <Notice kind="trouble" headline="Lyra could not look for a company that day." /> : null}
      {rest.length ? (
        <section className={`${CARD} grid gap-[8px] p-[16px]`} data-goal-message="words">
          {rest.map((line, i) => <p key={line} className={i === 0 ? 'text-body font-semibold text-ink' : 'text-sub text-ink-2'}>{line}</p>)}
        </section>
      ) : null}
      <SourceLine />
    </>
  );
}

export function NoMessagesYet() {
  return (
    <section className={CARD}>
      <EmptyState line="No goal messages yet" second="Each one is kept here once it is sent." link={{ label: 'Your goal', href: '/goal' }} />
    </section>
  );
}

const PAGE = '/goal/message';
/** The day of a message, never its company, so no name goes in an address. */
export const messageHref = (day: string) => `${PAGE}?day=${day}`;

/** What became of an idea, in its row: its move and the close it is counted from. */
function outcome(became: Became | undefined): { value?: string; valueNote?: string } {
  if (became?.state === 'known') return { value: rounded(became.since.pct), valueNote: `since ${shortDay(became.since.from)}` };
  if (became?.state === 'none_yet') return { value: 'Not yet', valueNote: 'no close since' };
  return { value: 'Not known', valueNote: became?.state === 'no_price' ? 'no price given' : 'no price read' };
}

export interface PastRow {
  message: KeptMessage;
  /** Left out on a day with no company. */
  became?: Became;
}

/** The other messages, the newest first, each with what its company did since. */
export function PastMessages({ rows }: { rows: PastRow[] }) {
  if (!rows.length) return null;
  const priced = rows.some((row) => row.became?.state === 'known');
  return (
    <ListCard title="Other messages" foot={priced ? ['Each move is from the close its message gave to the last one.', 'Yahoo Finance, before dividends and costs.'] : undefined}>
      {rows.map(({ message: { day, said }, became }) =>
        said.kind === 'idea' ? (
          <HeadlineRow key={day} symbol={said.idea.symbol} title={said.idea.company} meta={dayLabel(day)} href={messageHref(day)} {...outcome(became)} />
        ) : (
          <HeadlineRow key={day} icon={CalendarOff} title={said.kind === 'unread' ? 'Could not look that day' : 'No company that day'} meta={dayLabel(day)} href={messageHref(day)} />
        ),
      )}
    </ListCard>
  );
}
