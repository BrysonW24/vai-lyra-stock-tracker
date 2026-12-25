'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Ban, ChevronRight, Eye, MessageCircle, SlidersHorizontal } from 'lucide-react';
import { askPastLimit } from '@/components/chat/card-questions';
import { DetailDrawer } from '@/components/DetailDrawer';
import { LogoTile } from '@/components/LogoTile';
import { Action, HeadlineFigure, ICON, KeyValueRow, ListCard, Notice, PlainRow, SourceLine } from '@/components/ScreenKit';
import { RangeBar } from '@/components/ScreenKitPlan';
import { TryAgain } from '@/components/TryAgain';
import { formatWholeMoney } from '@/lib/format';
import { openLauncher } from '@/lib/launcher-events';
import { dayInWords } from '@/lib/local-day';
import { YOUR_MONEY, type NextInput, type PastLimit } from '@/lib/next-rows';

const TITLE = 'Past your limit';

/** "prices Wed 23 Dec · rate 24 Dec": how old the share is. Null when no dated price is behind it. */
const asOf = ({ day, rate }: PastLimit) => [day ? `prices ${dayInWords(day)}` : null, rate ? `rate ${rate}` : null].filter(Boolean).join(' · ') || null;
/** Whose exchange rate two currencies were put together at, where one was used and said whose it is. */
const rateFrom = (flag: PastLimit | undefined) => (flag?.rateFrom ? `Exchange rate: ${flag.rateFrom}` : null);
const holdingFact = ({ symbol, said }: PastLimit) => `${symbol} is ${said}% of your portfolio`;
const pointsWords = (points: string) => `${points} ${points === '1' ? 'point' : 'points'}`;

function Meter({ flag }: { flag: PastLimit }) {
  return (
    <RangeBar
      fills={[{ name: flag.symbol, share: flag.share / 100, tone: 'accent', figure: `${flag.said}%` }]}
      mark={{ at: flag.limit / 100, name: 'Your limit', figure: `${flag.limit}%` }}
      label={`${holdingFact(flag)}, past your limit of ${flag.limit}%`}
    />
  );
}

/** What the flag means: how far past, in money where that can be worked out, and the three places to go. */
function WhatItMeans({ flag, page, onStop, onClose }: { flag: PastLimit; page: Parameters<typeof askPastLimit>[0]; onStop: () => void; onClose: () => void }) {
  const { symbol, money } = flag;
  const whole = (value: number) => formatWholeMoney(value, money?.currency ?? 'unknown');
  const ask = askPastLimit(page, symbol);
  const when = asOf(flag);
  const from = rateFrom(flag);
  return (
    <DetailDrawer open back onClose={onClose} title={`${symbol} and your limit`} subtitle={when ? `${when[0]!.toUpperCase()}${when.slice(1)}` : undefined}>
      <section aria-label="How far past" className="terminal-panel rounded-panel px-4 pb-[8px] pt-[16px]">
        {money ? (
          <HeadlineFigure label="Past your limit by" value={whole(money.past)} note={`${pointsWords(flag.points)} over ${flag.limit}%`} />
        ) : (
          <HeadlineFigure label="Past your limit by" value={flag.points} unit={flag.points === '1' ? 'point' : 'points'} />
        )}
        <div className="mb-[8px] mt-[16px]">
          <Meter flag={flag} />
        </div>
        {money ? (
          <ul>
            <KeyValueRow label="You hold" value={whole(money.held)} />
            <KeyValueRow label="Your limit" second={`${flag.limit}% of ${whole(money.total)}`} value={whole(money.limit)} />
          </ul>
        ) : null}
      </section>
      <SourceLine lines={[...(from ? [{ text: from }] : []), { text: 'Lyra flags this.' }, { text: 'It never trades.' }]} />
      <ListCard label="What you can change">
        <PlainRow icon={SlidersHorizontal} name="Change my limit" second={`Now ${flag.limit}%`} href={YOUR_MONEY} chevron />
        <PlainRow icon={Ban} name={`Stop flagging ${symbol}`} second="Other names are still checked" onClick={onStop} chevron />
        {ask ? (
          <PlainRow
            icon={MessageCircle}
            name="Ask about it"
            onClick={() => {
              onClose();
              openLauncher('chat', ask);
            }}
            chevron
          />
        ) : null}
      </ListCard>
    </DetailDrawer>
  );
}

/**
 * "Past your limit" on Home (goal-limit-home-card-v3.html): a holding past the most this reader said they want in one
 * name. One fact, one picture and a place to go, and never what to do with the holding. The rules are `pastLimit` in
 * lib/next-rows.ts. With nothing past a limit there is no card.
 *
 * What is put away leaves one row, which shows it again. "Not now" lasts until the holding's share changes, and
 * "Stop flagging" until the reader brings it back.
 */
export function PastYourLimit({ flags, away, place, mode, onNotNow, onStop, onShow }: Pick<NextInput, 'place' | 'mode'> & {
  flags: PastLimit[];
  /** What this reader put away, by the flag's own keys. */
  away: { has: (key: string) => boolean };
  onNotNow: (keys: string[]) => void;
  onStop: (key: string) => void;
  onShow: (keys: string[]) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [moved, setMoved] = useState(0);
  const card = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(null), []);
  // What held the focus is gone, so it goes to what stands in its place.
  useEffect(() => {
    if (moved > 0) card.current?.focus();
  }, [moved]);
  if (flags.length === 0) return null;

  const isAway = (flag: PastLimit) => away.has(flag.key) || away.has(flag.stopKey);
  const [shown, hidden] = [flags.filter((flag) => !isAway(flag)), flags.filter(isAway)];
  const opened = shown.find((flag) => flag.symbol === open);
  const several = shown.length > 1;
  // One rate is behind every share here.
  const from = rateFrom(shown[0]);
  const then = (change: () => void) => () => {
    change();
    setOpen(null);
    setMoved((count) => count + 1);
  };
  const notNow = <Action quiet wide onClick={then(() => onNotNow(shown.map((flag) => flag.key)))}>Not now</Action>;
  const names = hidden.map((flag) => flag.symbol);

  return (
    <div ref={card} tabIndex={-1} data-past-limit className="grid grid-cols-1 gap-[12px] focus:outline-none">
      {shown.length > 0 ? (
        <ListCard
          title={TITLE}
          sub={several ? `${shown.length} holdings` : undefined}
          actions={several ? notNow : (
            // Side by side, and one under the other where the words do not fit.
            <div className="grid grid-cols-[repeat(auto-fit,minmax(130px,1fr))] gap-[12px]">
              <Action quiet wide onClick={() => setOpen(shown[0]!.symbol)}>What it means</Action>
              {notNow}
            </div>
          )}
        >
          {shown.map((flag) => {
            const when = asOf(flag);
            const row = (
              <>
                <LogoTile symbol={flag.symbol} />
                <span className="min-w-0 flex-1">
                  <span className="block break-words text-body font-semibold leading-[1.3] text-ink">{holdingFact(flag)}</span>
                  <span className="mt-[2px] block break-words text-xs text-ink-3">{`Your limit is ${flag.limit}%${when ? ` · ${when}` : ''}`}</span>
                </span>
              </>
            );
            const look = 'flex min-h-[52px] w-full items-center gap-[12px] py-[6px] text-left';
            return (
              <li key={flag.symbol} className="border-b border-line pb-[8px] last:border-b-0">
                {several ? (
                  <button type="button" aria-haspopup="dialog" onClick={() => setOpen(flag.symbol)} className={`${look} transition hover:bg-panel`}>
                    {row}
                    <ChevronRight aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
                  </button>
                ) : (
                  <div className={look}>{row}</div>
                )}
                <div className="pt-[6px]">
                  <Meter flag={flag} />
                </div>
              </li>
            );
          })}
          {from ? <li className="pt-[8px] text-xs text-ink-3">{from}</li> : null}
        </ListCard>
      ) : null}
      {hidden.length > 0 ? (
        <ListCard label="Flags put away">
          <PlainRow
            icon={Eye}
            name={`${hidden.length} ${hidden.length === 1 ? 'flag' : 'flags'} put away`}
            second={`${names.join(', ')} · press to show ${hidden.length === 1 ? 'it' : 'them'} again`}
            onClick={then(() => onShow(hidden.flatMap((flag) => [flag.key, flag.stopKey])))}
            chevron
          />
        </ListCard>
      ) : null}
      {opened ? <WhatItMeans flag={opened} page={{ mode, lookAround: place !== 'account' || undefined }} onStop={then(() => onStop(opened.stopKey))} onClose={close} /> : null}
    </div>
  );
}

/** The holdings did not load, for a reader who has a limit to check them by. */
export function LimitNotChecked() {
  return (
    <ListCard title={TITLE} actions={<TryAgain />}>
      <li className="pt-[8px]">
        <Notice kind="trouble" headline="Your holdings could not be read." lines={['Your limits were not checked.']} />
      </li>
    </ListCard>
  );
}
