import { Action, ListCard, PlainRow } from '@/components/ScreenKit';
import { FactorCard } from '@/components/ScreenKitCards';
import { PageHeader } from '@/components/ScreenKitForms';
import { DataMark } from '@/components/phone/DataLabel';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import type { SmallCapDetail } from '@/lib/small-caps-view';

/**
 * One small company opened from Small Caps (mockups/explore-small-caps.html, "A name opened"): its
 * research score over the six parts behind it, each in words with a bar, why it matters, the evidence,
 * then its value chain and its ticker page. Backers from the example rows are not evidence: they sit in
 * their own card, titled Backing and marked Example, under it.
 */
export function SmallCapName({ detail }: { detail: SmallCapDetail }) {
  return (
    <div className="space-y-3 pb-28 xl:pb-6">
      <PageHeader title={detail.symbol} sub={detail.sub} backHref="/small-caps" />
      <FactorCard label="Research score" head={{ value: detail.score, line: `Research score · ${RESEARCH_AS_OF}` }} factors={detail.parts} />
      <section aria-labelledby="why-it-matters" className="terminal-panel rounded-panel px-[16px] pb-[16px] pt-[12px]">
        <h2 id="why-it-matters" className="text-body font-[650] text-ink">Why it matters</h2>
        <p className="mt-[8px] text-sub text-ink-2">{detail.why}</p>
      </section>
      {detail.evidence.length ? (
        <ListCard title="Evidence">
          {detail.evidence.map((line) => (
            <PlainRow key={`${line.name}|${line.second ?? ''}`} name={line.name} second={line.second} value={line.value} />
          ))}
        </ListCard>
      ) : null}
      {detail.examples.length ? (
        <section aria-labelledby="example-backing" className="terminal-panel rounded-panel px-4">
          <h2 id="example-backing" className="-mx-4 flex flex-wrap items-center gap-2 px-[16px] pb-[4px] pt-[12px] text-body font-[650] text-ink">
            Backing
            <DataMark kind="example" />
          </h2>
          <ul>
            {detail.examples.map((line) => (
              <PlainRow key={`${line.name}|${line.second ?? ''}`} name={line.name} second={line.second} value={line.value} />
            ))}
          </ul>
          <p className="pb-[12px] pt-[6px] text-small leading-[1.4] text-ink-3">Not checked against a source.</p>
        </section>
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
