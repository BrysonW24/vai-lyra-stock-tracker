import { HeadlineFigure, HeadlineRow, KeyValueRow, ListCard, Notice } from '@/components/ScreenKit';
import type { ChartFacts } from '@/lib/world-today/world';
import { FRAMES, TREND_WORDS, recordWords } from '@/lib/world-today/words';
import { dayLabel } from '@/lib/local-day';

const MARK = { up: ['▲', 'text-positive'], flat: ['▬', 'text-ink'], down: ['▼', 'text-negative-soft'] } as const;

function Change({ title, dir, record }: ChartFacts['changes'][number]) {
  const few = !record || record.verdict === 'too_few_cases' || record.rate === null;
  return (
    <section aria-label={title} className="terminal-panel rounded-card px-[16px] py-[12px]">
      <h2 className="text-body font-[650] text-ink">{title}</h2>
      <p className="text-small text-ink-3">{`Was it ${dir === 'up' ? 'higher' : 'lower'} 20 trading days later?`}</p>
      <p className="mt-[8px] text-title font-bold text-ink">{record ? recordWords(record) : 'Too few to say'}</p>
      {few ? (
        record ? <p className="text-small text-ink-3">{`${record.n} ${record.n === 1 ? 'time' : 'times'} in up to ten years`}</p> : null
      ) : (
        <>
          <span role="img" aria-label={`${record.rate}% of the time, against a usual ${record.usual}%`} className="relative my-[8px] block h-[8px] rounded-full bg-well">
            <span className="absolute inset-y-0 left-0 rounded-full bg-blue-info" style={{ width: `${record.rate}%` }} />
            <span className="absolute bottom-[-4px] top-[-4px] w-[2px] bg-ink" style={{ left: `${record.usual}%` }} />
          </span>
          <p className="flex flex-wrap justify-between gap-x-[12px] text-small text-ink-3">
            <span>{`${record.right} of ${record.n} times, ${record.rate}%`}</span>
            <span>{`Usual, ${record.usual}%`}</span>
          </p>
        </>
      )}
    </section>
  );
}

/** One chart's facts, as daily-charts/index.html draws a chart with no line: a late or stuck one shows its last figure and no trend. */
export function ChartPage({ facts }: { facts: ChartFacts }) {
  const { state, day, level, label, move, publisher, trends, changes, gaps, held, line } = facts;
  if (state === 'none' || !day || !level) {
    return <Notice kind="info" headline="No figure yet" lines={['Lyra has not stored a day for this chart.', 'It is left out of every count.']} />;
  }
  const when = dayLabel(day);
  if (state !== 'ok') {
    return (
      <div className="grid gap-[12px]">
        <Notice
          kind="caution"
          headline={state === 'stuck' ? 'This price has stopped moving' : publisher ? `Waiting on ${publisher === 'Yahoo' || publisher === 'Norges Bank' ? '' : 'the '}${publisher.replace(/^The /, '')}` : 'Waiting on a newer figure'}
          lines={state === 'stuck' ? ['The source keeps sending the same one.', 'No trend is shown.'] : [`Last figure is ${when}.`, 'It is left out of every count.']}
        />
        <section className="terminal-panel rounded-card p-[16px]">
          <HeadlineFigure label="Last figure" value={level} note={when} />
        </section>
      </div>
    );
  }
  return (
    <div className="grid gap-[12px] xl:grid-cols-2 xl:items-start xl:gap-[16px]">
      <div className="grid gap-[12px]">
        <section className="terminal-panel rounded-card p-[16px]">
          <HeadlineFigure label={label} value={level} note={move && !move.signed ? `${move.text} in 20 trading days` : undefined} change={move?.signed ? `${move.text} in 20 trading days` : undefined} tone={move?.tone} />
        </section>
        <dl className="grid grid-cols-3 gap-[8px]">
          {FRAMES.map(({ value, label: frame }) => {
            const trend = trends[value];
            return (
              <div key={value} className="terminal-panel flex min-w-0 flex-col-reverse justify-end rounded-card p-[12px]">
                <dt className="text-small text-ink-3">{`${frame}: ${trend ? TREND_WORDS[trend] : 'not known'}`}</dt>
                <dd aria-hidden className={`text-title font-bold ${trend ? MARK[trend][1] : 'text-ink-3'}`}>{trend ? MARK[trend][0] : '·'}</dd>
              </div>
            );
          })}
        </dl>
        {line ? (
          <ListCard label="Its line">
            <HeadlineRow href="/charts" title="See the line" meta={`In Charts, ${line}`} />
          </ListCard>
        ) : null}
      </div>
      <div className="grid gap-[12px]">
        {held ? <Notice kind="info" headline="A big jump, held back" lines={['The contract behind this price may have changed.', 'No turn is counted for this day.']} /> : null}
        {changes.map((change) => <Change key={change.title} {...change} />)}
        {gaps.length ? (
          <ListCard label="Against its own past">
            {gaps.map(({ name, value }) => <KeyValueRow key={name} label={name} value={value} />)}
          </ListCard>
        ) : null}
      </div>
    </div>
  );
}
