import { AppShell } from "@/components/AppShell";
import { ListCard, PlainRow, SourceLine } from "@/components/ScreenKit";
import { PageHeader } from "@/components/ScreenKitForms";
import { getDashboardData } from "@/lib/data";
import { scanTimeframe } from "@/lib/format";
import { howItWorks } from "@/lib/how-it-works-links";

export const metadata = { title: "Strategy rules" };

const TIMEFRAME_WORDS: Record<string, string> = { "1H": "Hourly", "1D": "Daily" };

/**
 * The eight fixed values the score is worked out from, as account-strategy-rules.html draws them:
 * two cards, read-only, with the one link to how the score works. They moved here from a card beside
 * the scan list on /settings; the same eight values, the same figures, read from the same settings.
 */
export default async function StrategyRulesPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="space-y-3 pb-28 xl:pb-6">
        <PageHeader title="Strategy rules" backHref="/account/advanced" />
        <ListCard title="Score levels" titleLook="label">
          <PlainRow name="Strong setup" value={String(data.thresholds.alert)} />
          <PlainRow name="Worth watching" value={String(data.thresholds.watchlist)} />
          <PlainRow name="Counts as a change" value={`${data.thresholds.signalChange} points`} />
        </ListCard>
        <ListCard title="What the score reads" titleLook="label">
          <PlainRow name="Timeframe" value={TIMEFRAME_WORDS[scanTimeframe(data)] ?? scanTimeframe(data)} />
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
