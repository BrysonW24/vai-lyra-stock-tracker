import { Action, GroupLabel, HeadlineFigure, ListCard, PlainRow } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import type { SmallCapDetail } from '@/lib/small-caps-view';
import { panelClass } from '@/lib/ui';

/**
 * One small company opened from Small Caps (mockups/explore-small-caps.html, "A name opened"): its
 * research score and the six parts behind it, why it matters, the evidence, then its value chain and
 * its ticker page. The parts are rows with their figure until the kit's meter lands.
 */
export function SmallCapName({ detail }: { detail: SmallCapDetail }) {
  return (
    <div className="space-y-3 pb-28 xl:pb-6">
      <PageHeader title={detail.symbol} sub={detail.sub} backHref="/small-caps" />
      <ListCard label="Research score">
        <li className="border-b border-line py-4">
          <HeadlineFigure label={`Research score · ${RESEARCH_AS_OF}`} value={String(detail.score)} />
        </li>
        {detail.parts.map((part) => (
          <PlainRow key={part.name} name={part.name} second={part.second} value={part.value} />
        ))}
      </ListCard>
      <GroupLabel>Why it matters</GroupLabel>
      <section className={`${panelClass} p-4`}>
        <p className="text-sm leading-relaxed text-ink-2">{detail.why}</p>
      </section>
      {detail.evidence.length ? (
        <>
          <GroupLabel>Evidence</GroupLabel>
          <ListCard label="Evidence">
            {detail.evidence.map((line) => (
              <PlainRow key={`${line.name}|${line.second ?? ''}`} name={line.name} second={line.second} value={line.value} />
            ))}
          </ListCard>
        </>
      ) : null}
      <Action quiet wide href={`/supply-chain?theme=${detail.themeSlug}`}>
        See its value chain
      </Action>
      <Action wide href={`/tickers/${detail.symbol}`}>
        Open {detail.symbol}
      </Action>
    </div>
  );
}
