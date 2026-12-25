import { Briefcase, Eye, Target } from 'lucide-react';
import { HeadlineRow, ListCard, Notice, PlainRow, SourceLine, TickerRow } from '@/components/ScreenKit';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { HOURLY_SCREEN_LINES } from '@/lib/bar-basis';
import type { FullRow, FullSection } from '@/lib/circle/full-read';

/** The message's order, with the reader's own names where it has them, then what the message leaves out. */
const FIRST = new Set(['new', 'small-caps', 'large-caps', 'government', 'themes']);

function Row({ row }: { row: FullRow }) {
  if (row.kind === 'story') return <HeadlineRow title={row.title} meta={row.meta} metaWraps href={row.url} external />;
  if (row.kind === 'line') return <PlainRow tall name={row.name} value={row.value} tone={row.tone} second={row.second} />;
  return (
    <TickerRow
      symbol={row.symbol}
      company={row.company}
      value={row.value}
      tone={row.tone}
      note={row.note ? <span className="block break-words text-xs text-ink-3">{row.note}</span> : undefined}
      href={`/tickers/${encodeURIComponent(row.symbol)}`}
      prefetch={false}
    />
  );
}

function Section({ section }: { section: FullSection }) {
  return (
    <ListCard title={section.title} foot={section.foot}>
      {section.rows.map((row, index) => (
        <Row key={index} row={row} />
      ))}
      {section.more ? <PlainRow tall chevron name={section.more.label} href={section.more.href} /> : null}
    </ListCard>
  );
}

/** A card that says which prices its scores use is a card that shows a score. */
const scored = (section: FullSection) => section.foot?.includes(HOURLY_SCREEN_LINES[0]!) ?? false;

/** On Solo the reader's names are kept on the device, which the server cannot see: their own pages show them. */
function OnThisDevice() {
  return (
    <ListCard title="Yours on this device">
      <PlainRow name="Portfolio" icon={Briefcase} href="/portfolio" chevron />
      <PlainRow name="Watchlist" icon={Eye} href="/watchlist" chevron />
      <PlainRow name="Today's setups" icon={Target} group="research" href="/radar" chevron />
    </ListCard>
  );
}

export type Yours = { kind: 'account'; sections: FullSection[] } | { kind: 'device' } | { kind: 'signed-out' };

export function FullReadView({ market, boardRead, yours, readAt }: { market: FullSection[]; /** False when the world board could not be read. */ boardRead: boolean; yours: Yours; readAt: string }) {
  const own =
    yours.kind === 'account' ? (
      yours.sections.map((section) => <Section key={section.id} section={section} />)
    ) : yours.kind === 'device' ? (
      <OnThisDevice key="device" />
    ) : (
      <Notice key="sign-in" headline="Sign in to see your own names here." lines={["The day's setups are here too."]} link={{ label: 'Sign in', href: '/auth/login' }} />
    );
  const cards = [
    ...market.filter((section) => FIRST.has(section.id)).map((section) => <Section key={section.id} section={section} />),
    ...(Array.isArray(own) ? own : [own]),
    ...market.filter((section) => !FIRST.has(section.id)).map((section) => <Section key={section.id} section={section} />),
  ];
  const at = new Date(readAt).toLocaleTimeString('en-AU', { timeZone: 'Australia/Sydney', hour: 'numeric', minute: '2-digit' }).replace(/\s/g, '').toLowerCase();
  return (
    <>
      {boardRead ? null : <Notice kind="caution" headline="World markets could not be read just now." lines={['Themes, small caps and the country comparison are missing.', 'Open this page again in a minute.']} />}
      <div className="xl:columns-2 xl:gap-[12px]">
        {cards.map((card) => (
          <div key={card.key} className="mb-[12px] break-inside-avoid">
            {card}
          </div>
        ))}
        {yours.kind === 'account' ? (
          <div className="mb-[12px] break-inside-avoid">
            <ListCard label="Telegram reads">
              <PlainRow tall chevron name="Change or stop the Telegram reads" href="/account/notifications" />
            </ListCard>
          </div>
        ) : null}
      </div>
      {[...market, ...(yours.kind === 'account' ? yours.sections : [])].some(scored) ? <ScoreLabel /> : null}
      <SourceLine source={`Prices: Yahoo Finance daily closes, read ${at} Sydney time`} />
    </>
  );
}
