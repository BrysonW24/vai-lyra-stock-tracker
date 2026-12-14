'use client';

import { useState, type ReactNode } from 'react';
import { RotateCcw, Volume2 } from 'lucide-react';
import { DoneTick, FeedbackSettings, LyraMark, MARK_STATES, Skeleton, SkeletonSwap, useFeedbackSettings, type MarkState } from '@/components/craft/Craft';
import { Action, GroupLabel, ICON, PlainRow, TickerRow } from '@/components/ScreenKit';
import { OpeningRow, Segmented, Sheet } from '@/components/ScreenKitForms';
import { playSound, SOUND_NAMES, type SoundName } from '@/lib/craft/feedback';

const MARK_USE: Record<MarkState, string> = {
  still: 'At rest',
  hello: 'It arrives',
  thinking: 'Lyra is working',
  nod: 'Here is the answer',
  win: 'Something of yours worked',
  sorry: 'Something of Lyra’s did not',
};

const SOUND_USE: Record<SoundName, string> = {
  tap: 'The main button',
  success: 'Saved, added, connected',
  bell: 'An alert turned on',
  sent: 'A question sent',
  error: 'Yours did not go through',
  win: 'Setup finished',
};

const MOTION = [{ value: 'full', label: 'Movement on' }, { value: 'reduce', label: 'Reduced motion' }];

function Moment({ title, note, onReplay, children }: { title: string; note: string; onReplay?: () => void; children: ReactNode }) {
  return (
    <section className="grid content-start gap-3 rounded-panel border border-line bg-panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <p className="text-xs text-ink-3">{note}</p>
        </div>
        {onReplay ? (
          <button type="button" onClick={onReplay} aria-label={`Replay ${title}`} className="lyra-press -mr-2 -mt-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink-2">
            <RotateCcw aria-hidden size={ICON.small} strokeWidth={ICON.stroke} />
          </button>
        ) : null}
      </div>
      {children}
    </section>
  );
}

/** Every craft moment, playable, on the visual library page. Example data only. */
export function CraftShowcase() {
  const [motion, setMotion] = useState('full');
  const [mark, setMark] = useState<{ state: MarkState; turn: number }>({ state: 'still', turn: 0 });
  const [done, setDone] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [size, setSize] = useState('medium');
  const [listTurn, setListTurn] = useState(0);
  const [loaded, setLoaded] = useState(true);
  const { sounds } = useFeedbackSettings();
  const sizes = [{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }];

  return (
    <section aria-labelledby="craft-heading" data-lyra-motion={motion === 'reduce' ? 'reduce' : undefined} className="space-y-3">
      <header className="space-y-2">
        <h2 id="craft-heading" className="text-xl font-semibold text-ink">Motion and sound</h2>
        <p className="text-sm text-ink-2">Nothing here moves a price or a figure.</p>
        <div className="max-w-xs">
          <Segmented label="Motion preview" value={motion} onChange={setMotion} options={MOTION} />
        </div>
      </header>
      <div className="grid gap-3 md:grid-cols-2">
        <Moment title="The Lyra mark" note={MARK_USE[mark.state]}>
          <div className="grid justify-items-center gap-3">
            <LyraMark state={mark.state} playKey={mark.turn} size={72} />
            <div className="flex flex-wrap justify-center gap-2">
              {MARK_STATES.map((state) => (
                <button
                  key={state}
                  type="button"
                  aria-pressed={mark.state === state}
                  onClick={() => setMark((now) => ({ state, turn: now.turn + 1 }))}
                  className={`lyra-press inline-flex min-h-11 items-center rounded-full border px-4 text-sm capitalize ${mark.state === state ? 'border-transparent bg-blue-tint font-semibold text-blue-info' : 'border-line-strong bg-panel text-ink-2'}`}
                >
                  {state}
                </button>
              ))}
            </div>
          </div>
        </Moment>

        <Moment title="Done tick" note="A mark, not the word Done">
          <ul>
            <li className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line">
              <span className="text-base font-semibold text-ink">Names you watch</span>
              <DoneTick done />
            </li>
            <li className="flex min-h-[52px] items-center justify-between gap-3">
              <span className="text-base font-semibold text-ink">Your first holding</span>
              <DoneTick done={done} />
            </li>
          </ul>
          <Action quiet onClick={() => setDone((now) => !now)}>{done ? 'Undo' : 'Mark as done'}</Action>
        </Moment>

        <Moment title="Press" note="Buttons and chips give a little">
          <div className="flex flex-wrap gap-2">
            <Action>Add a name</Action>
            <Action quiet>Not now</Action>
          </div>
          <Segmented label="Text size" value={size} onChange={setSize} options={sizes} />
        </Moment>

        <Moment title="Sheet and opening row" note="Up from the bottom on a phone">
          <Action quiet onClick={() => setSheet(true)}>Open the sheet</Action>
          <Sheet open={sheet} title="Log a trade" onClose={() => setSheet(false)}>
            <p className="text-sm text-ink-2">Example sheet: closing is instant</p>
          </Sheet>
          <ul>
            <OpeningRow name="Why the score fell">Example: RSI rose out of the oversold zone.</OpeningRow>
          </ul>
        </Moment>

        <Moment title="List arriving" note="First six rows, 40ms apart, once" onReplay={() => setListTurn((now) => now + 1)}>
          <ul key={listTurn} className="lyra-list-in">
            <TickerRow symbol="NVDA" company="NVIDIA Corporation" score={78} />
            <TickerRow symbol="ADBE" company="Adobe Inc." score={61} />
            <TickerRow symbol="AMD" company="Advanced Micro Devices" score={34} />
          </ul>
        </Moment>

        <Moment
          title="Skeleton"
          note="Two passes of shine, then the content fades in"
          onReplay={() => {
            setLoaded(false);
            window.setTimeout(() => setLoaded(true), 1800);
          }}
        >
          <SkeletonSwap
            ready={loaded}
            shapes={
              <div className="grid gap-3 py-2">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-5 w-1/2" />
              </div>
            }
          >
            <ul>
              <PlainRow name="NVDA" value="Example" second="Example: score rose 6 to 70" />
            </ul>
          </SkeletonSwap>
        </Moment>

        <Moment title="Sounds" note={sounds ? 'Sounds are on' : 'Off until you turn them on below'}>
          <div className="grid grid-cols-2 gap-2">
            {SOUND_NAMES.map((name) => (
              <button
                key={name}
                type="button"
                disabled={!sounds}
                onClick={() => playSound(name)}
                className="lyra-press flex min-h-11 items-center gap-2 rounded-cell border border-line-strong bg-panel px-3 text-left text-sm text-ink disabled:opacity-60"
              >
                <Volume2 aria-hidden size={ICON.small} strokeWidth={ICON.stroke} className="shrink-0 text-ink-3" />
                <span className="min-w-0">
                  <span className="block font-semibold capitalize">{name}</span>
                  <span className="block text-xs text-ink-3">{SOUND_USE[name]}</span>
                </span>
              </button>
            ))}
          </div>
        </Moment>

        <Moment title="The setting" note="Account, Appearance">
          <GroupLabel>Sound and vibration</GroupLabel>
          <FeedbackSettings />
        </Moment>
      </div>
    </section>
  );
}
