import { Clock } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { HeadlineFigure, ListCard, Notice, PlainRow, SourceLine } from "@/components/ScreenKit";
import { ChartKeys, SplitBar } from "@/components/ScreenKitCharts";
import { OpeningRow, PageHeader } from "@/components/ScreenKitForms";
import { getDashboardData } from "@/lib/data";
import { dateWords } from "@/lib/date-words";
import { scanTimeframe, scoreTimeframe } from "@/lib/format";
import { howItWorks } from "@/lib/how-it-works-links";
import { SCORE_COMPONENTS } from "@/lib/score-breakdown";

export const metadata = { title: "Strategy rules" };

const TIMEFRAME_WORDS: Record<string, string> = { "1H": "Hourly", "1D": "Daily" };
/** ", 25 Dec, 9:05am Sydney time": when the last scan finished. Nothing when its time was not read. */
const scanFinished = (iso: string | undefined) => {
  const at = iso ? dateWords(new Date(iso), "Australia/Sydney") : null;
  return at ? `, ${at.day} ${at.month}, ${at.clock} Sydney time` : "";
};
const inWords = (timeframe: string) => TIMEFRAME_WORDS[timeframe] ?? timeframe;

/** The five parts of the score, the largest first, as How Lyra works draws them. */
const PARTS = [...SCORE_COMPONENTS]
  .sort((a, b) => b.max - a.max)
  .map(({ label, max }, slot) => ({ name: label.split(" ")[0]!, max, slot }));

/**
 * The two levels on one scale from 0 to 100: hollow up to worth watching, grey from there to a strong setup,
 * ink from there up. No green or red, which would read as up or down.
 */
function LevelScale({ watch, strong }: { watch: number; strong: number }) {
  const parts = [
    { name: "below", width: watch, look: "border-2 border-line-strong" },
    { name: "watch", width: strong - watch, look: "bg-ink-3" },
    { name: "strong", width: 100 - strong, look: "bg-ink" },
  ];
  const mark = "absolute -translate-x-1/2";
  return (
    <div role="img" aria-label={`On a scale from 0 to 100, worth watching starts at ${watch} and a strong setup at ${strong}`}>
      <div className="flex h-[8px] gap-[2px] overflow-hidden rounded-full">
        {parts.map(({ name, width, look }) => (
          <span key={name} data-part={name} className={`block min-w-[2px] basis-0 ${look}`} style={{ flexGrow: width }} />
        ))}
      </div>
      <div className="relative mt-[8px] h-[16px] text-small leading-[16px] tabular-nums text-ink-3">
        <span className="absolute left-0">0</span>
        <span className={mark} style={{ left: `${watch}%` }}>{watch}</span>
        <span className={mark} style={{ left: `${strong}%` }}>{strong}</span>
        <span className="absolute right-0">100</span>
      </div>
    </div>
  );
}

/**
 * The eight fixed values the score is worked out from, as account-strategy-rules-v3.html draws them: the
 * two levels as the biggest thing on the page with a scale under them, then what the score reads. The design
 * review of 25 Dec put a picture first there: the score's 100 points in five parts, with the fixed settings
 * one tap down. Read only, with the one link to how the score works.
 */
export default async function StrategyRulesPage() {
  const data = await getDashboardData();
  // The scores on screen are worked out again on daily bars. A name whose prices could not be read keeps the scan's own.
  const { timeframe, onScan } = scoreTimeframe(data);
  return (
    <AppShell data={data}>
      {/* One 576px column, centred, as Advanced (the page this opens from) and Your activity sit on a
          laptop; before, the two cards ran the full width of the screen. 12px between the parts, as drawn. */}
      <div data-page-column className="mx-auto max-w-xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title="Strategy rules" backHref="/account/advanced" />
        <section aria-label="Score levels" className="terminal-panel rounded-panel px-[16px]">
          <div className="grid gap-[12px] pb-[12px] pt-[16px]">
            <div className="grid grid-cols-2 items-end gap-[12px]">
              <HeadlineFigure label="Worth watching" value={String(data.thresholds.watchlist)} />
              <HeadlineFigure label="Strong setup" value={String(data.thresholds.alert)} />
            </div>
            <LevelScale watch={data.thresholds.watchlist} strong={data.thresholds.alert} />
          </div>
          <ul className="border-t border-line">
            <PlainRow name="Counts as a change" value={`${data.thresholds.signalChange} points`} tall />
          </ul>
        </section>
        {/* Seven of the eight values are fixed and stay true whatever was read. The timeframe is worked out
            from the last scan, so when that could not be read the row says so, and nothing is stated from an empty read. */}
        {data.unavailable ? (
          <Notice
            kind="caution"
            headline="The last scan could not be read"
            lines={["So the timeframe of the scores shown is not known just now.", "The other values are fixed and have not changed."]}
          />
        ) : null}
        <ListCard title="What the score reads">
          <li className="grid gap-[8px] border-b border-line pb-[12px] pt-[8px]">
            <SplitBar label={`The 100 points: ${PARTS.map(({ name, max }) => `${name} ${max}`).join(", ")}`} parts={PARTS.map(({ name, max, slot }) => ({ name, share: max, tone: slot }))} />
            <ChartKeys label="The five parts and their most points" keys={PARTS.map(({ name, max, slot }) => ({ name, value: String(max), slot }))} />
          </li>
          <PlainRow
            name="Timeframe"
            icon={Clock}
            value={data.unavailable ? "Not known" : inWords(timeframe)}
            second={onScan > 0 ? `${onScan} ${onScan === 1 ? "name shows" : "names show"} the last scan's score, ${inWords(scanTimeframe(data)).toLowerCase()}${scanFinished(data.latestRun?.finishedAt)}` : undefined}
          />
          {/* No icon: this row is drawn in the browser, and a server page cannot hand it one. */}
          <OpeningRow name="The fixed settings" chevron="right">
            <ul>
              <PlainRow name="RSI period" value="14" />
              <PlainRow name="MACD" value="12 / 26 / 9" />
              <PlainRow name="Moving averages" value="20 / 50 / 200" />
              <PlainRow name="Volume minimum" value="0.8x" />
            </ul>
          </OpeningRow>
        </ListCard>
        <SourceLine words="Fixed rules, the same for everyone." href={howItWorks("score")} linkLabel="How the score works" />
      </div>
    </AppShell>
  );
}
