import { ListCard, PlainRow } from '@/components/ScreenKit';
import { Spark } from '@/components/ScreenKitCharts';
import type { YourPosition } from '@/components/tickers/your-position';

/**
 * "Your position" on the stock page, as mockups/ticker-v3.html draws it (frame 1f): what the lots are worth
 * over the share count, the line since bought, the gain since bought, and the day's move in money. The first
 * row opens Portfolio, where the holding is kept. Kit pieces only; every figure is made in your-position.ts
 * from the functions Portfolio uses.
 *
 * A figure that is not known is left out, never drawn as a dash or a zero: no gain reads "No cost saved" or
 * "Checking splits" in its place, a price with no day change has no Today row, and the reason sits under the
 * rows in Portfolio's own sentence.
 */
export function YourPositionCard({ symbol, position }: { symbol: string; position: YourPosition }) {
  const { value, shares, sinceBought, noGain, line, today, notes } = position;
  const name = value ?? shares ?? `You hold ${symbol}`;
  return (
    <div data-testid="your-position">
      <ListCard title="Your position" foot={notes.length > 0 ? notes : undefined}>
        {sinceBought ? (
          <PlainRow
            tall
            chevron
            href="/portfolio"
            name={name}
            second={value ? shares ?? undefined : undefined}
            value={sinceBought.text}
            valueNote="since bought"
            tone={sinceBought.tone}
            mark={line ? <Spark values={line} /> : undefined}
          />
        ) : (
          <PlainRow tall chevron href="/portfolio" name={name} second={value ? shares ?? undefined : undefined} value={value && noGain ? noGain : undefined} />
        )}
        {today ? <PlainRow tall name={today.label} value={today.text} tone={today.tone} /> : null}
      </ListCard>
    </div>
  );
}
