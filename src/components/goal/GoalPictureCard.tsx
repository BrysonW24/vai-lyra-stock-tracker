import type { ReactNode } from 'react';
import { FallChart } from '@/components/FallPictures';
import { HeadlineFigure, KeyValueRow, ListCard, PlainRow } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import { ChartKeys, ChartOutline, LinesChart } from '@/components/ScreenKitCharts';
import { ColumnKeys, ColumnsChart } from '@/components/ScreenKitColumns';
import { fallScale } from '@/lib/fall-card';
import { shortAmount } from '@/lib/goal-chart';
import { PICTURES_START_HREF } from '@/lib/goal-pictures-row';
import { PICTURE_COUNT, PICTURE_TITLES, type CardPicture, type PictureCard } from '@/lib/goal-picture-cards';

const CARD = 'terminal-panel grid min-w-0 gap-[12px] rounded-panel p-[16px]';
/** The scale's words for each kind of picture. `parts` is the whole of something: all, half, none. */
const SCALE: Record<Extract<CardPicture, { kind: 'columns' }>['scale'], (value: number) => string> = {
  money: (value) => shortAmount(value),
  percent: (value) => `${value}%`,
  count: (value) => String(value),
  parts: (value) => (value >= 100 ? 'All' : value <= 0 ? 'None' : value === 50 ? 'Half' : `${value}%`),
};

/** The address of one of the six cards, or of a limit's card. The page opens on the first, so that one names no card. Nothing of the reader's own is in it. */
export const pictureHref = (card: number) => (card === 1 ? PICTURES_START_HREF : `/goal/pictures?card=${card}`);
export const limitHref = (limit: 'one-share' | 'fall') => `/goal/pictures?limit=${limit}`;

function Picture({ picture, said }: { picture: CardPicture; said: string }) {
  if (picture.kind === 'columns') {
    return <ColumnsChart columns={picture.columns} label={said} format={SCALE[picture.scale]} foot={picture.foot} marks={picture.marks} level={picture.level ?? null} unit={picture.unit} />;
  }
  if (picture.kind === 'lines') {
    return (
      <>
        <LinesChart lines={picture.lines.map(({ name, points }, slot) => ({ name, points, slot }))} days={picture.ends} label={said} format={(value) => shortAmount(value)} />
        <ChartKeys label="The two ways of adding" keys={picture.lines.map(({ name }, slot) => ({ name, slot }))} />
      </>
    );
  }
  return <FallChart picture={{ depths: picture.depths, days: picture.ends, worst: null, limitPct: picture.limitPct, ...fallScale(-picture.limitPct, picture.limitPct, false) }} label={[said]} />;
}

/**
 * One card: its figure, its picture, one line, then what the caller puts under it (Next, Change my limit) and the
 * small print. A card with no picture keeps its words and draws nothing in the picture's place.
 */
export function GoalPictureCard({ card, children }: { card: PictureCard; children?: ReactNode }) {
  return (
    <section aria-label={card.title} data-goal-picture className={CARD}>
      <HeadlineFigure label={card.label} value={card.figure} note={card.note} />
      {card.picture ? <Picture picture={card.picture} said={card.said} /> : null}
      {card.keys.length > 0 ? <ColumnKeys keys={card.keys} label="What the colours mean" /> : null}
      {card.beside.length > 0 ? <ul>{card.beside.map(({ label, value }) => <KeyValueRow key={label} label={label} value={value} />)}</ul> : null}
      {card.line.length > 0 ? <p className="text-body text-ink"><Sentences plain headline={card.line[0]} lines={card.line.slice(1)} /></p> : null}
      {children}
      <p className="text-small text-ink-3"><Sentences plain headline={card.foot[0]} lines={card.foot.slice(1)} /></p>
    </section>
  );
}

/** A card whose figures are still being read: its place is kept at the picture's height. */
export function GoalPictureLoading({ title }: { title: string }) {
  return (
    <section role="status" aria-label={title} className={CARD}>
      <span className="sr-only">Loading {title}</span>
      <ChartOutline tall={176} />
    </section>
  );
}

/** A card whose figures could not be read: it says so, and shows no figure in their place. */
export function GoalPictureFailed({ title, lines, children }: { title: string; lines: string[]; children?: ReactNode }) {
  return (
    <section aria-label={title} className={CARD}>
      <div role="alert" className="grid gap-[4px] text-body text-ink">
        {lines.map((line) => <p key={line}>{line}</p>)}
      </div>
      {children}
    </section>
  );
}

/** The six cards as a list, with the open one marked: beside the card on a laptop. */
export function GoalPictureList({ open }: { open: number | null }) {
  return (
    <ListCard title="Your goal in six pictures">
      {PICTURE_TITLES.map((title, at) => (
        <PlainRow key={title} number={at + 1} name={title} href={pictureHref(at + 1)} picked={open === at + 1} chevron />
      ))}
    </ListCard>
  );
}

/** "3 of 6". */
export const placeWords = (card: number) => `${card} of ${PICTURE_COUNT}`;
