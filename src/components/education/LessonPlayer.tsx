'use client';

import Link from 'next/link';
import { Ban, Briefcase, Calculator, CalendarDays, ChartLine, Check, ClipboardList, FlaskConical, History, Landmark, Radar, ReceiptText, Scale, Shapes, Star, Target, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Action, EmptyState, NOTICE_LINK, Notice, PlainRow } from '@/components/ScreenKit';
import { CheckDots, SplitBar } from '@/components/ScreenKitCharts';
import { LessonAnswers, PageHeader } from '@/components/ScreenKitForms';
import { LessonFigure } from '@/components/education/LessonFigure';
import { LessonPictureAnswers, answerMode } from '@/components/education/LessonPictureAnswers';
import { LessonSketch } from '@/components/education/LessonSketch';
import { getModule, getModuleHref, topicNames } from '@/lib/education';
import { TRY_SCREENS, getTrack, lessonHref, shownNumber, trackHref, type Lesson, type LessonCardData, type TryScreen } from '@/lib/lessons';
import { doneInTrack, lessonKey, loadLearnProgress, markLessonDone } from '@/lib/learn-progress';

const BIG = 'text-title font-bold leading-[1.25] tracking-[-0.01em] text-ink';

/** A step for each card, or for each lesson of a track, with the count beside it: under it where a long name leaves no room. */
function Steps({ label, done, of, named = false }: { label: string; done: number; of: number; named?: boolean }) {
  const words = `${done} of ${of}`;
  return (
    <div className="flex flex-wrap items-center gap-x-[8px] gap-y-[4px]">
      <div className="min-w-[120px] flex-1">
        <SplitBar label={`${label} ${words}`} parts={Array.from({ length: of }, (_, step) => ({ name: `${step + 1}`, share: 1, tone: step < done ? 0 : 'off' }))} />
      </div>
      <span aria-hidden className="text-small text-ink-3">{named ? `${label} · ${words}` : words}</span>
    </div>
  );
}

/** Each screen's icon on the Try it row, as the app draws it elsewhere. */
const TRY_ICON: Record<TryScreen, LucideIcon> = {
  practice: History,
  watchlist: Star,
  trades: ReceiptText,
  'paper-bot': FlaskConical,
  calculators: Calculator,
  radar: Radar,
  apple: ChartLine,
  'us-share': ChartLine,
  'apple-more': ChartLine,
  'nvidia-page': ChartLine,
  'nvidia-more': ChartLine,
  charts: ChartLine,
  calendar: CalendarDays,
  'plan-a-trade': ClipboardList,
  'position-size': Calculator,
  dividends: Calculator,
  cybersecurity: Shapes,
  economy: Landmark,
  portfolio: Briefcase,
  'track-record': Target,
  compound: Calculator,
  averaging: Calculator,
  disclaimer: Scale,
  commodities: ChartLine,
  'check-a-trade': ClipboardList,
};

/** A lesson's short list (learn-lessons-markets-6-10-b-v3.html): each with its small picture, one under another, or in two columns of words. */
function LessonRows({ rows }: { rows: NonNullable<Extract<LessonCardData, { kind: 'picture' }>['rows']> }) {
  if (!rows.some((row) => row.art)) {
    return (
      <dl data-lesson-rows className="grid grid-cols-2 gap-x-[16px] gap-y-[12px] px-[16px] pb-[16px]">
        {rows.map(({ name, second }) => (
          <div key={name} className="min-w-0">
            <dt className="text-body font-semibold text-ink">{name}</dt>
            <dd className="text-small text-ink-2">{second}</dd>
          </div>
        ))}
      </dl>
    );
  }
  return (
    <ul data-lesson-rows className="border-t border-line px-[16px]">
      {rows.map(({ name, second, art }) => (
        <li key={name} className="flex min-h-[52px] items-center gap-[12px] border-b border-line py-[8px] last:border-b-0">
          {/* The words beside it say the same, so the picture is silent. */}
          {art ? <span className="w-[52px] shrink-0"><LessonSketch silent size={art.size} parts={art.parts} label={name} /></span> : null}
          <span className="min-w-0">
            <span className="block text-body font-semibold text-ink">{name}</span>
            <span className="block text-small text-ink-2">{second}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** A whole lesson on one card (learn-lesson-visuals-1-9-b-v3.html): its picture, what it shows, what it cannot say, and a screen to try it on. */
function PictureCard({ card }: { card: Extract<LessonCardData, { kind: 'picture' }> }) {
  const { picture, tryIt } = card;
  const screen = 'says' in tryIt ? null : TRY_SCREENS[tryIt.screen];
  const signs = picture.kind === 'marked' ? picture.signs : undefined;
  return (
    <>
      <section className="terminal-panel rounded-card">
        <div className="px-[16px] pt-[16px]">
          <LessonFigure picture={picture} bare />
        </div>
        {signs ? (
          <ul aria-label="The signs" className="px-[16px]">
            {signs.map(({ name, second }) => <PlainRow key={name} name={name} second={second} lead={<CheckDots quiet passed={1} total={1} />} />)}
          </ul>
        ) : null}
        <div className="p-[16px]">
          <h2 className={BIG}>{card.line}</h2>
          {card.lines.map((text) => <p key={text} className="mt-[8px] text-body text-ink-2">{text}</p>)}
        </div>
        {card.rows ? <LessonRows rows={card.rows} /> : null}
        <ul className="border-t border-line px-[16px]">
          {'says' in tryIt || !screen ? (
            // Nowhere in Lyra to try it: the row says so, with no arrow and nothing to press.
            <PlainRow tall name="Try it" second={'says' in tryIt ? tryIt.says : ''} icon={Ban} />
          ) : (
            <PlainRow tall name="Try it" second={tryIt.does ? `${screen.name}: ${tryIt.does}` : screen.name} icon={TRY_ICON[tryIt.screen]} group={tryIt.group ?? 'practice'} href={screen.href} chevron />
          )}
        </ul>
        {'note' in tryIt && tryIt.note ? <p data-try-note className="px-[16px] pb-[12px] text-small text-ink-2">{tryIt.note.join(' ')}</p> : null}
      </section>
      <p className="text-xs text-ink-3">{picture.caption}</p>
    </>
  );
}

/**
 * One lesson (learn-lesson-v3.html): its cards one at a time under a strip of steps, each idea led by its
 * picture, Next to move on, and the head's back arrow to the card before. A question shows each answer's why and
 * never scores or blocks: the reader may tap another, and Next is always there. The last card is the win. A question
 * answered with pictures ticks the lesson only on the right tap; see `won` below.
 */
export function LessonPlayer({
  trackId,
  trackTitle,
  trackLength,
  n,
  lesson,
  next,
}: {
  trackId: string;
  trackTitle: string;
  trackLength: number;
  n: number;
  lesson: Lesson;
  /** The next lesson in the track, or null after the last. */
  next: { n: number; title: string } | null;
}) {
  const [at, setAt] = useState(0);
  const [picked, setPicked] = useState<Record<number, string>>({});
  const total = lesson.cards.length + 1;
  const card = lesson.cards[at];
  const topic = lesson.topic ? getModule(lesson.topic) : undefined;
  const toTop = () => document.documentElement.scrollTo?.({ top: 0, behavior: 'instant' });
  // The one write of progress: reaching the win card marks this lesson finished on this device.
  const [doneCount, setDoneCount] = useState(n);
  // A question answered with pictures has to be answered right for the tick. A wrong tap can be tried again, and Next
  // and the ways out are always there: going on without the right tap just leaves the lesson unticked.
  const asked = lesson.cards.flatMap((each, place) => (each.kind === 'question' && answerMode(each) !== 'words' ? [{ place, right: each.right }] : []));
  const allRight = asked.length > 0 && asked.every((question) => picked[question.place] === question.right);
  // Once won it stays won: a later wrong tap, made to read its why, takes nothing back. A lesson this device already
  // holds as done is won too, so reading it again never says otherwise.
  const [wonNow, setWonNow] = useState(false);
  const [held, setHeld] = useState(false);
  useEffect(() => {
    setHeld(Boolean(loadLearnProgress().done[lessonKey(trackId, n)]));
  }, [trackId, n]);
  useEffect(() => {
    if (allRight) setWonNow(true);
  }, [allRight]);
  const earned = held || wonNow || allRight || asked.length === 0;
  const open = earned ? undefined : asked.find((question) => picked[question.place] !== question.right);
  // The right tap on a lesson's last card is the win itself: it is ticked there and then, under the reply.
  const wonHere = (wonNow || allRight) && at === lesson.cards.length - 1 && asked.at(-1)?.place === at;
  const won = !open && (at === lesson.cards.length || wonHere);
  const [unsaved, setUnsaved] = useState(false);
  const save = useCallback(() => {
    const progress = markLessonDone(trackId, n);
    const track = getTrack(trackId);
    if (track) setDoneCount(doneInTrack(progress, track));
    // A full or blocked store keeps nothing, so what it holds is read back.
    setUnsaved(!loadLearnProgress().done[lessonKey(trackId, n)]);
  }, [trackId, n]);
  useEffect(() => {
    if (won) save();
  }, [won, save]);
  const go = (to: number) => {
    setAt(to);
    toTop();
  };

  const sub = won ? 'Lesson done' : !card ? 'Not ticked yet' : card.kind === 'question' ? 'Check yourself' : card.kind === 'picture' ? `Lesson ${shownNumber(getTrack(trackId), n)} · ${trackTitle}` : at === 0 ? `${trackTitle} · lesson ${n}` : card.label;
  const win = (
    <>
      {unsaved ? (
        <>
          <Notice kind="caution" headline="Not saved yet" lines={['This device did not keep it, so this lesson may show as not done.']} />
          <Action quiet wide onClick={save}>Try saving again</Action>
        </>
      ) : null}
      <section className="terminal-panel rounded-card">
        <EmptyState icon={Check} group="discover" line={lesson.learned} />
        <div className="px-[16px] pb-[16px]">
          <Steps label={trackTitle} done={doneCount} of={trackLength} named />
        </div>
      </section>
    </>
  );
  return (
    <div className="grid gap-[12px]">
      {at === 0 ? <PageHeader title={lesson.title} sub={sub} backHref={trackHref(trackId)} /> : <PageHeader title={lesson.title} sub={sub} onBack={() => go(at - 1)} />}
      <Steps label="Card" done={won ? total : at + 1} of={total} />
      {!card ? (
        open ? (
          <>
            <Notice kind="info" headline="Not ticked yet" lines={['This lesson is ticked when Check yourself is answered right.']} />
            <Action quiet wide onClick={() => go(open.place)}>Back to Check yourself</Action>
          </>
        ) : (
          win
        )
      ) : card.kind === 'picture' ? (
        <PictureCard card={card} />
      ) : card.kind === 'question' ? (
        <>
          <h2 className={BIG}>{card.line}</h2>
          {answerMode(card) === 'words' ? (
            <LessonAnswers label={card.line} answers={card.answers} right={card.right} picked={picked[at] ?? null} onPick={(value) => setPicked((now) => ({ ...now, [at]: value }))} />
          ) : (
            <LessonPictureAnswers label={card.line} answers={card.answers} right={card.right} on={card.on} picked={picked[at] ?? null} onPick={(value) => setPicked((now) => ({ ...now, [at]: value }))} />
          )}
        </>
      ) : (
        <section className="terminal-panel rounded-card p-[16px]">
          {card.kind === 'idea' && card.picture ? <div className="mb-[8px]"><LessonFigure picture={card.picture} /></div> : null}
          <h2 className={BIG}>{card.line}</h2>
          {card.kind === 'idea' ? (
            card.lines.map((text) => <p key={text} className="mt-[8px] text-body">{text}</p>)
          ) : (
            <ul className="mt-[4px]">
              {card.rows.map((row) => <PlainRow key={row.name} name={row.name} second={row.line} />)}
            </ul>
          )}
        </section>
      )}
      {wonHere ? win : null}
      {card && !wonHere ? (
        <Action block onClick={() => go(at + 1)}>
          Next
        </Action>
      ) : (
        <>
          {next ? (
            <Action block href={lessonHref(trackId, next.n)}>
              Next: {next.title}
            </Action>
          ) : (
            <Action block href={trackHref(trackId)}>
              Back to {trackTitle}
            </Action>
          )}
          <Action quiet wide href="/education">
            Back to Learn
          </Action>
          {topic ? (
            <p className="text-xs text-ink-3">
              <Link href={getModuleHref(topic.id)} className={NOTICE_LINK}>
                Read more: {topicNames(topic.title).short}
              </Link>
            </p>
          ) : null}
        </>
      )}
    </div>
  );
}
