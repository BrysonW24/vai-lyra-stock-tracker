import type { Metadata } from 'next';
import { ListCard } from '@/components/ScreenKit';
import { CardPage, CardSource, MeasureRow } from '@/components/transparency/CardRows';
import { measuresOf } from '@/components/transparency/cardWords';
import { buildAiSystemCard } from '@/lib/ai/system-card';

export const metadata: Metadata = {
  title: 'All six measures',
  description: "The six checks on Lyra's AI, run as the page opens: safety, quality, finding and ranking the right source, staying inside the facts, and the recovery signal.",
};

// Runs the eval gates (no network) so every figure is today's.
export const dynamic = 'force-dynamic';

/**
 * The system card's six measures, as transparency.html's "All six measures" draws them: one card, each
 * check by its plain name with what it means, then its figure to two places or its state. A failing
 * check says Failing; the recovery signal has no pass line, so it shows its figure alone.
 */
export default function MeasuresPage() {
  const measures = measuresOf(buildAiSystemCard().evaluations);
  return (
    <CardPage title="All six measures" sub="Run as this page opened" backHref="/transparency/rules">
      <ListCard label="All six measures">
        {measures.map((measure) => (
          <MeasureRow key={measure.name} measure={measure} />
        ))}
      </ListCard>
      <CardSource href="/transparency" />
    </CardPage>
  );
}
