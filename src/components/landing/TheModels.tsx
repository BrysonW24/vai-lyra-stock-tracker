import { BrandHeroGlass } from '@/components/BrandHeroGlass';
import { DataMark } from '@/components/phone/DataLabel';
import type { EngineRunState } from '@/lib/emerging-winner/load';
import { championRead } from '@/lib/models/champion';
import { FullSizePicture } from './FullSizePicture';
import { OpensSheet } from './OpensSheet';
import {
  ALL_STOCKS_BAR_PCT,
  EXAMPLE_BARS,
  EXAMPLE_SCORE,
  MODEL_PARTS,
  MODEL_RESULTS_URL,
  PART_STATE_WORDS,
  WINNER_TEST,
  partLabel,
  partState,
  recoveryScoreLabel,
  scoreWeightsInWords,
  type PartState,
} from './landing-facts';
import { writtenDay } from '@/lib/local-day';
import { GLASS, H2, INK, INK_2, SECTION, SheetLines, Status, STATUS_COLOUR } from './landing-style';

const CARD = `${GLASS} block w-full p-[22px]`;
/** The two cards' titles: each is the card's heading and its sheet's. */
const SCORE_TITLE = 'Turning up?';
const WINNER_TITLE = 'The next big winner?';
const CARD_TITLE = `text-[20px] font-bold tracking-[-0.01em] ${INK}`;
const times = (n: number) => `${n.toFixed(2)}×`;
const pct = (n: number) => `${n.toFixed(1)}%`;

/** A picture inside a sheet, stored already compressed and fetched only when the sheet is opened, with its words as text under it. A press opens it full size. */
function SheetPicture({ title, file, width, height, alt, caption }: { title: string; file: string; width: number; height: number; alt: string; caption: string }) {
  return (
    <figure className="mt-4">
      <FullSizePicture title={title} src={`/landing/${file}.webp`} alt={alt} width={width} height={height} />
      <figcaption className="mt-2 text-xs text-ink-3">{caption}</figcaption>
    </figure>
  );
}

function Ring({ score, className }: { score: number; className: string }) {
  const round = 2 * Math.PI * 42;
  return (
    <svg aria-hidden viewBox="0 0 100 100" className={`${className} ${INK}`}>
      <circle cx="50" cy="50" r="42" fill="none" stroke="#1E63FF" strokeOpacity=".16" strokeWidth="10" />
      <circle cx="50" cy="50" r="42" fill="none" stroke="#1E63FF" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${((score / 100) * round).toFixed(3)} ${round.toFixed(0)}`} transform="rotate(-90 50 50)" />
      <text x="50" y="60" textAnchor="middle" fontSize="30" fontWeight="700" fill="currentColor">
        {score}
      </text>
    </svg>
  );
}

/**
 * "The models": the recovery score every stock gets, the test of the part that looks for big winners,
 * and the six parts of that engine with each one's real status. Statuses are worked out from the model
 * registry and this site's stored runs (landing-facts.ts). Each card opens its words and its picture
 * one tap deeper; the six design slides and the two score cards are fetched only then.
 */
export function TheModels({ run }: { run: EngineRunState }) {
  const winner = partState('ew-m2-classifier', run);
  const champion = championRead();
  // The model's own pass test is a second, stricter test on earlier years: it decides Learning or Running.
  const passTest = champion.passed
    ? "It has also cleared Lyra's own pass test on earlier years."
    : `It reads Learning because, in Lyra's own pass test on earlier years, it scored ${champion.lift.toFixed(2)} times against the ${champion.minLift.toFixed(2)} it needs.`;
  const states = MODEL_PARTS.map((part) => partState(part.key, run));
  const key = (['running', 'learning', 'example', 'off', 'unknown'] as PartState[]).filter((state) => states.includes(state));
  return (
    <section aria-labelledby="welcome-models" className={SECTION}>
      <h2 id="welcome-models" className={`mb-[18px] ${H2}`}>
        The models
      </h2>

      <div className="grid gap-[14px] lg:grid-cols-2 lg:items-center lg:gap-[22px]">
        <div className="hidden lg:block">
          <BrandHeroGlass />
        </div>
        <OpensSheet
          title="The recovery score"
          className={CARD}
          sheet={
            <>
              <SheetLines
                lines={[
                  'Every stock Lyra scans gets a recovery score from 0 to 100.',
                  `Five checks add up to it: ${scoreWeightsInWords()}.`,
                  'A high score means a stock that fell is starting to turn up, not that it will keep rising.',
                  `The ${EXAMPLE_SCORE} on the page is an example with made-up figures.`,
                ]}
              />
              <SheetPicture
                title="The recovery score"
                file="recovery-score"
                width={1200}
                height={1560}
                alt="An example recovery score card: a score in a ring, and a bar for each of the five checks that add up to it."
                caption="An example card with made-up figures."
              />
            </>
          }
        >
          <span className="mb-4 flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span className={CARD_TITLE}>{SCORE_TITLE}</span>
              <DataMark kind="example" />
            </span>
            <Status kind="on">{recoveryScoreLabel()}</Status>
          </span>
          <span className="grid grid-cols-[112px_1fr] items-center gap-4 lg:grid-cols-[150px_1fr] lg:gap-6">
            <Ring score={EXAMPLE_SCORE} className="h-[112px] w-[112px] lg:h-[150px] lg:w-[150px]" />
            <span className="sr-only">Example score {EXAMPLE_SCORE} out of 100</span>
            <span className="block">
              {EXAMPLE_BARS.map((bar) => (
                <span key={bar.label} className={`grid grid-cols-[58px_1fr] items-center py-[5px] text-[14px] ${INK}`}>
                  <span>{bar.label}</span>
                  <span aria-hidden className="block h-[10px] overflow-hidden rounded-[9px] bg-[#1E63FF]/10">
                    <span className="block h-full rounded-[9px]" style={{ width: `${bar.pct}%`, background: bar.colour }} />
                  </span>
                </span>
              ))}
            </span>
          </span>
        </OpensSheet>
      </div>

      <div className="mt-[14px] grid gap-[14px] lg:mt-[22px] lg:grid-cols-2 lg:items-stretch lg:gap-[22px]">
        <OpensSheet
          title={WINNER_TITLE}
          className={CARD}
          sheet={
            <>
              <p className="mb-3">
                <Status kind={winner} sheet>{partLabel('ew-m2-classifier', run)}</Status>
              </p>
              <SheetLines
                lines={[
                  `In a test on 2024 and 2025, ${pct(WINNER_TEST.topPct)} of the model's top 5% of stocks doubled within a year.`,
                  `Across all the stocks tested, ${pct(WINNER_TEST.allPct)} doubled.`,
                  `That is ${WINNER_TEST.lift.toFixed(2)} times as often, with a likely range of ${WINNER_TEST.low.toFixed(2)} to ${WINNER_TEST.high.toFixed(2)}.`,
                  `The data covers ${WINNER_TEST.companies} US companies, and the 2024 and 2025 results were kept back from the model while it learned.`,
                  `Picking the most volatile stocks alone scored ${WINNER_TEST.volatilityLift.toFixed(2)} times.`,
                  'The model did not clearly beat that.',
                  'The data leaves out companies that were delisted, so the real figure is likely lower.',
                  passTest,
                  'Past results do not show what a stock will do.',
                ]}
              />
              <SheetPicture
                title={WINNER_TITLE}
                file="winner-backtest"
                width={1200}
                height={1560}
                alt="The test result as a card: how often the model's top picks doubled within a year, beside how often all the stocks tested did."
                caption="The same test, as a card."
              />
              <p className="mt-3 text-sub">
                <a href={MODEL_RESULTS_URL} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center font-medium text-blue-info hover:underline">
                  See the model results on GitHub
                </a>
              </p>
            </>
          }
        >
          <span className="mb-4 flex items-center justify-between gap-3">
            <span className={CARD_TITLE}>{WINNER_TITLE}</span>
            <Status kind={winner}>{PART_STATE_WORDS[winner]}</Status>
          </span>
          <span className="flex h-[150px] justify-center gap-[54px]">
            {[
              { label: 'All stocks', figure: '1×', height: ALL_STOCKS_BAR_PCT, fill: '#b9c9e2' },
              { label: "Lyra's top 5%", figure: times(WINNER_TEST.lift).replace('.00', ''), height: 100, fill: 'linear-gradient(180deg,#8b6be0,#1E63FF)' },
            ].map((bar) => (
              <span key={bar.label} className="grid h-full grid-rows-[1fr_auto_auto] justify-items-center text-center">
                <span aria-hidden className="w-[72px] self-end rounded-[12px_12px_4px_4px]" style={{ height: `${bar.height}%`, background: bar.fill }} />
                <b className={`text-[20px] font-bold leading-[1.3] ${INK}`}>{bar.figure}</b>
                <span className={`text-[13px] leading-[1.4] ${INK_2}`}>{bar.label}</span>
              </span>
            ))}
          </span>
          <span className={`mt-2 block text-center text-[13px] leading-[1.4] ${INK_2}`}>
            How often a stock doubled in a year, in a backtest of 2024 and 2025
            <span className="block">Lyra&apos;s own test, {writtenDay(WINNER_TEST.asOf)}</span>
          </span>
        </OpensSheet>

        <div className={`${GLASS} p-[22px]`}>
          <h3 className={`mb-4 ${CARD_TITLE}`}>Six parts</h3>
          <ul className="mt-1 grid list-none grid-cols-3 gap-y-[18px]">
            {MODEL_PARTS.map((part, index) => {
              const state = states[index];
              const Icon = part.icon;
              return (
                <li key={part.key} className="grid">
                  <OpensSheet
                    title={part.short}
                    className="flex w-full flex-col items-center justify-start text-center"
                    sheet={
                      <>
                        <p className="mb-3">
                          <Status kind={state} sheet>{partLabel(part.key, run)}</Status>
                        </p>
                        <SheetLines lines={[part.does, 'The slide below draws the finished design.', part.today]} />
                        <SheetPicture title={part.short} file={part.slide} width={1122} height={1402} alt={`The design slide for ${part.short}.`} caption={part.slideWords} />
                      </>
                    }
                  >
                    <span className={`${GLASS} relative mb-2 grid h-[74px] w-[74px] shrink-0 place-items-center !rounded-[22px]`} style={{ color: STATUS_COLOUR[state] }}>
                      <Icon aria-hidden size={30} strokeWidth={1.8} />
                      <span aria-hidden className="w-dot absolute -right-[3px] -top-[3px] h-4 w-4 rounded-full border-[3px] border-white" style={{ background: STATUS_COLOUR[state] }} />
                    </span>
                    <b className={`block text-[15px] font-bold leading-snug ${INK}`}>{part.short}</b>
                    <span className="sr-only">{PART_STATE_WORDS[state]}</span>
                  </OpensSheet>
                </li>
              );
            })}
          </ul>
          <p className="mt-[18px] flex flex-wrap justify-center gap-x-5 gap-y-1">
            {key.map((state) => (
              <Status key={state} kind={state} className="!font-normal">
                {PART_STATE_WORDS[state]}
              </Status>
            ))}
          </p>
        </div>
      </div>
    </section>
  );
}
