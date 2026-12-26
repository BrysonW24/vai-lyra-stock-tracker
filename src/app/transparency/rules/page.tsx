import type { Metadata } from 'next';
import { ListCard, Notice } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';
import { CardPage, CardSource, LinkRow, MeasureRow, RuleRow } from '@/components/transparency/CardRows';
import { checkedAt, failingHeadline, mayLines, measuresOf, neverLines } from '@/components/transparency/cardWords';
import { WIRED_AI_AGENT_NAMES } from '@/lib/ai/policy';
import { buildAiSystemCard, renderSystemCardMarkdown } from '@/lib/ai/system-card';

export const metadata: Metadata = {
  title: "Rules and checks for Lyra's AI",
  description:
    "Lyra's AI system card: what the AI may and may never do, its guardrails, what each helper can use, and checks run as the page opens.",
};

// Runs the eval gates (no network) so the card reflects the current state.
export const dynamic = 'force-dynamic';

/**
 * Public AI system card, as transparency.html draws it, one tap down from the map of the AI (/transparency). The card is assembled from code as the page
 * opens, and the same data is served at /api/ai/system-card. Public by design (see middleware
 * PUBLIC_PREFIXES). The checks are run on every load, and a failing one is shown as failing, with a
 * notice at the top. The six measures and the helpers' tools are a page each; the rules in full, the
 * doctrine and the limits are in "The full text".
 */
export default function RulesPage() {
  const card = buildAiSystemCard();
  const markdown = renderSystemCardMarkdown(card);
  const measures = measuresOf(card.evaluations);
  const [safety, quality] = measures;
  const failing = measures.filter((measure) => measure.ok === false);

  return (
    <CardPage title="Rules and checks" sub="How Lyra's AI works" backHref="/transparency">
      {failing.length > 0 ? (
        <Notice
          kind="trouble"
          headline={failingHeadline(failing)}
          lines={['Lyra shows this rather than a green tick.']}
          facts={[`Checked ${checkedAt(new Date())}`]}
        />
      ) : null}

      <ListCard title="Checks, run as this page opened">
        <MeasureRow measure={safety} brief />
        <MeasureRow measure={quality} brief />
        <LinkRow name="All six measures" href="/transparency/measures" />
      </ListCard>

      <ListCard title="The AI may">
        {mayLines(card).map((line) => (
          <RuleRow key={line} text={line} allowed />
        ))}
      </ListCard>

      <ListCard title="The AI never">
        {neverLines(card).map((line) => (
          <RuleRow key={line} text={line} allowed={false} />
        ))}
      </ListCard>

      <ListCard label="More about the card">
        <LinkRow name="What each helper can use" second={`${WIRED_AI_AGENT_NAMES.length} helpers, each with a short list`} href="/transparency/helpers" />
        <OpeningRow name="Guardrails" second={`${card.guardrails.guards.length} rules`} chevron="right">
          <p className="text-xs text-ink-3">Guard set v{card.guardrails.version}</p>
          <p className="font-mono text-xs leading-relaxed">{card.guardrails.guards.join(', ')}</p>
        </OpeningRow>
        <OpeningRow name="The full text" chevron="right">
          <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-xs leading-relaxed text-ink-2">{markdown}</pre>
        </OpeningRow>
        <LinkRow name="For machines" second="/api/ai/system-card" href="/api/ai/system-card" plain />
      </ListCard>

      <CardSource href="/support" />
    </CardPage>
  );
}
