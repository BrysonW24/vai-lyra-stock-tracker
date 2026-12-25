'use client';

import { Action, KeyValueRow, ListCard, Notice, PlainRow, Tag } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { ScoreLabel } from '@/components/track-record/ScoreLabel';
import { sharePrice } from './PaperAccountPanel';
import type { BotRun, Check, Verdict } from './paper-bot-types';

const Dot = ({ risk = false }: { risk?: boolean }) => <span aria-hidden className={`h-[10px] w-[10px] rounded-full ${risk ? 'bg-accent' : 'bg-positive'}`} />;

/** "6.3%". A small part is never called 0%. */
const percentWords = (percent: number) => (percent < 0.1 ? 'under 0.1%' : `${percent.toFixed(1)}%`);

/** The reader's own stop and what is lost at it. The stop is a note: the price can fall straight past it, and nothing sells there. */
export function LostAtStop({ run }: { run: BotRun }) {
  const { ifWrong, intent } = run;
  if (!ifWrong) return null;
  return (
    <>
      <KeyValueRow label="Your stop" value={sharePrice(ifWrong.stopPrice, ifWrong.currency)} second="A note only: Lyra does not sell for you" />
      <KeyValueRow label="Lost if sold at your stop" value={sharePrice(ifWrong.loss, ifWrong.currency)} second={`${intent?.quantity} × ${sharePrice(ifWrong.perShare, ifWrong.currency)}, before fees`} />
    </>
  );
}

/** What the AI read said. It ties no reason to a source, so the sources it names sit together under the reasons. */
export function ReadLines({ verdict }: { verdict?: Verdict }) {
  const parts = [
    { label: verdict?.citations?.length ? 'Reasons' : 'Reasons, no source given', lines: verdict?.reasons },
    { label: 'Not read', lines: verdict?.missingEvidence },
    { label: 'Sources for the read', lines: verdict?.citations },
  ];
  return parts.map(({ label, lines }) => lines?.length ? (
    <div key={label}>
      <p className="text-ink-3">{label}</p>
      {lines.map((line, i) => <p key={i}>{line}</p>)}
    </div>
  ) : null);
}

/** A check as sentences: some carry on from their label ("at 20% of it"), others stand alone. */
function checkLines({ label, detail }: Check): string[] {
  if (detail && /^[a-z]/.test(detail)) return [`${label} ${detail}`];
  return [`${label.replace(/\.$/, '')}.`, ...(detail ? [detail] : [])];
}

/** An order the risk check stopped: why, then what was lost at the reader's stop. There is nothing to approve. */
export function PracticeStopped({ run }: { run: BotRun }) {
  return (
    <section aria-label="Practice trade checks" className="space-y-3">
      <Notice kind="trouble" headline="Risk check stopped it." lines={run.report?.blocking?.flatMap(checkLines)} />
      {run.report?.warnings?.map((check) => <Notice key={check.id} kind="caution" headline={`${check.label} ${check.detail ?? ''}`.trim()} />)}
      {run.ifWrong ? <ListCard title="If it goes wrong" titleLook="label"><LostAtStop run={run} /></ListCard> : null}
    </section>
  );
}

/**
 * The approve step of a practice trade, above its button: why, what is lost at the reader's own stop, and how much of
 * the practice account it takes (mockups/practice-stop-v3.html). Every figure is the server's.
 * Lyra never picks a stop: with none typed it says nothing limits the loss.
 */
export function PracticeApprove({ run, symbol, tour, unsaved, onAddStop }: { run: BotRun; symbol: string; tour: boolean; unsaved: boolean; /** Left out while an approval is being checked. */ onAddStop?: () => void }) {
  const { evidence, ifWrong, accountShare, verdict, intent, report } = run;
  return (
    <section aria-label="Practice trade checks" className="space-y-3">
      <ListCard title="Why Lyra proposes it" titleLook="label" foot={evidence?.count ? ['Past results do not predict the next one.'] : undefined}>
        {evidence?.reasons?.map(({ fact, from }) => <PlainRow key={fact} tall lead={<Dot />} name={fact} second={from} />)}
        {evidence?.count ? <PlainRow tall lead={<Dot />} name={evidence.count.fact} second={evidence.count.from} /> : null}
        {evidence?.reasons?.length === 0 ? <PlainRow tall name="Nothing unusual in its volume, 60-day low or 50-day average" second={evidence.scan ?? "Lyra's scan"} /> : null}
        {evidence?.reasons === null ? <PlainRow tall name="Its daily prices were not read" second="Lyra could not check its volume, 60-day low or 50-day average" /> : null}
        {evidence ? <PlainRow tall lead={<Dot risk />} name={evidence.risk.fact} second={evidence.risk.from} /> : null}
        {!evidence && !tour ? <PlainRow tall name="The evidence was not read" second="Lyra could not check why, or what could go wrong" /> : null}
        <OpeningRow name="Lyra’s read" second={verdict?.readiness?.replaceAll('_', ' ') ?? 'Evidence missing'}>
          {verdict?.confidence != null && <p>Confidence {Math.round(verdict.confidence * 100)}%</p>}
          <ReadLines verdict={verdict} />
          <p>The server checks the order again before a practice fill.</p>
        </OpeningRow>
      </ListCard>
      {evidence?.count ? <ScoreLabel /> : null}
      <ListCard title="If it goes wrong" titleLook="label">
        {ifWrong ? <LostAtStop run={run} /> : (
          <li className="space-y-2 py-3">
            <Notice kind="caution" headline="No stop set." lines={['Nothing here limits the loss.']} />
            {!tour && <Action quiet disabled={!onAddStop} onClick={onAddStop}>Add a stop</Action>}
            {!tour && <p className="text-center text-xs text-ink-3">Back to the order, nothing lost</p>}
          </li>
        )}
        {accountShare ? (
          <PlainRow
            tall
            name={`${intent?.symbol ?? symbol} in your account`}
            value={`${percentWords(accountShare.percent)} · limit ${accountShare.limit}%`}
            progress={accountShare.percent / accountShare.limit}
            progressTone="accent"
          />
        ) : null}
        <li className="flex flex-wrap gap-2 py-3">
          <Tag kind="good">Order built by code</Tag>
          <Tag kind="good">Risk check passed</Tag>
        </li>
      </ListCard>
      {report?.warnings?.map((check) => <Notice key={check.id} kind="caution" headline={`${check.label} ${check.detail ?? ''}`.trim()} />)}
      {unsaved && <p className="text-sub text-ink-2">This fill will not be saved: you are not signed in.</p>}
    </section>
  );
}
