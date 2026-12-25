import { AppShell } from "@/components/AppShell";
import { ListCard, Notice, PlainRow, SourceLine } from "@/components/ScreenKit";
import { PageHeader } from "@/components/ScreenKitForms";
import { getDashboardData } from "@/lib/data";
import { scanTimeframe, scoreTimeframe } from "@/lib/format";
import { howItWorks } from "@/lib/how-it-works-links";

export const metadata = { title: "Strategy rules" };

const TIMEFRAME_WORDS: Record<string, string> = { "1H": "Hourly", "1D": "Daily" };
const inWords = (timeframe: string) => TIMEFRAME_WORDS[timeframe] ?? timeframe;

/**
 * The eight fixed values the score is worked out from, as account-strategy-rules.html draws them:
 * two cards, read-only, with the one link to how the score works. They moved here from a card beside
 * the scan list on /settings; the same eight values, the same figures, read from the same settings.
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
        <ListCard title="Score levels" titleLook="label">
          <PlainRow name="Strong setup" value={String(data.thresholds.alert)} />
          <PlainRow name="Worth watching" value={String(data.thresholds.watchlist)} />
          <PlainRow name="Counts as a change" value={`${data.thresholds.signalChange} points`} />
        </ListCard>
        {/* Seven of the eight values are fixed and stay true whatever was read. The timeframe is worked out
            from the last scan, so when that could not be read the row says so, and nothing is stated from an empty read. */}
        {data.unavailable ? (
          <Notice
            kind="caution"
            headline="The last scan could not be read"
            lines={["So the timeframe of the scores shown is not known just now.", "The other values are fixed and have not changed."]}
          />
        ) : null}
        <ListCard title="What the score reads" titleLook="label">
          <PlainRow
            name="Timeframe"
            value={data.unavailable ? "Not known" : inWords(timeframe)}
            second={onScan > 0 ? `${onScan} ${onScan === 1 ? "name shows" : "names show"} the last scan's score, ${inWords(scanTimeframe(data)).toLowerCase()}` : undefined}
          />
          <PlainRow name="RSI period" value="14" />
          <PlainRow name="MACD" value="12 / 26 / 9" />
          <PlainRow name="Moving averages" value="20 / 50 / 200" />
          <PlainRow name="Volume minimum" value="0.8x" />
        </ListCard>
        <SourceLine words="Fixed rules, the same for everyone." href={howItWorks("score")} linkLabel="How the score works" />
      </div>
    </AppShell>
  );
}
