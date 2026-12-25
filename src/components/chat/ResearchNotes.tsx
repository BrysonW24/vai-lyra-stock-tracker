import { ChevronDown } from 'lucide-react';
import { Sentences } from '@/components/Sentences';
import type { CompanyResearch } from '@/lib/ai/company-research';

/** Source links come from stored records. The model cannot write a link or decide which records appear. */
export function ResearchNotes({ entry }: { entry: CompanyResearch }) {
  const from = entry.lines.flatMap((line) => line.from ?? []);
  return (
    <details className="group mt-[12px] border-t border-line text-sub text-ink">
      <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-[8px] font-semibold">
        <span className="min-w-0 py-[8px]">
          Behind the read on {entry.symbol}
          {from.map((words) => <span key={words} className="block text-xs font-normal text-ink-2">{words}</span>)}
        </span>
        <ChevronDown aria-hidden size={16} className="shrink-0 group-open:rotate-180" />
      </summary>
      <dl className="grid gap-[12px] pb-[8px] [overflow-wrap:anywhere]">
        {entry.lines.map(({ title, detail, more, url }) => (
          <div key={title}>
            <dt className="font-semibold">{title}</dt>
            <dd className="text-ink-2"><Sentences plain headline={detail} lines={more} /></dd>
            {url && (
              <dd><a className="inline-flex min-h-[44px] items-center text-link underline" href={url} target="_blank" rel="noopener noreferrer" aria-label={'Open source for ' + title}>Open source</a></dd>
            )}
          </div>
        ))}
      </dl>
    </details>
  );
}
