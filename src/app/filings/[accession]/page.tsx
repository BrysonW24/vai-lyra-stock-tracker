import { notFound } from 'next/navigation';
import { AppShell } from '@/components/AppShell';
import { Action, GroupLabel, Notice, SourceLine, Tag } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { getDashboardData } from '@/lib/data';
import { FORM_WORDS } from '@/lib/sec/filings-live';
import { SCANNED_NAMES } from '@/lib/sec/names';
import { checkWords, isAccession, readFilingSummary, readMinutes } from '@/lib/sec/filing-summaries';

export const metadata = { title: 'Filing summary' };
export const revalidate = 3600;

const day = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
export default async function FilingSummaryPage({ params }: { params: Promise<{ accession: string }> }) {
  const { accession } = await params;
  if (!isAccession(accession)) notFound();
  const [data, summary] = await Promise.all([getDashboardData(), readFilingSummary(accession)]);

  if (!summary) {
    return (
      <AppShell data={data}>
        <div className="mb-3"><PageHeader title="Filing" sub={`Accession ${accession}`} backHref="/filings" /></div>
        <div className="mx-auto max-w-3xl space-y-3 pb-28 xl:pb-6">
          <Notice headline="Lyra has not summarised this filing." lines={['Only new filings from the companies Lyra scans are summarised, and only when every line can be checked against the filing.', 'The filing itself is on SEC EDGAR.']} />
          <Action wide external href={`https://www.sec.gov/edgar/search/#/q=%22${accession}%22`}>Find it on SEC EDGAR</Action>
        </div>
      </AppShell>
    );
  }

  const name = SCANNED_NAMES.find(([symbol]) => symbol === summary.symbol)?.[1];
  const title = FORM_WORDS[summary.form] ?? summary.form;
  return (
    <AppShell data={data}>
      <div className="mb-3"><PageHeader title={title} sub={name ? `${summary.symbol} · ${name}` : summary.symbol} backHref="/filings" /></div>
      <article className="mx-auto max-w-3xl space-y-4 pb-28 xl:pb-6">
        <div className="terminal-panel space-y-2 rounded-panel px-4 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <Tag>AI summary</Tag>
            <span className="text-xs text-ink-3">{readMinutes(summary)} min read</span>
          </div>
          <p className="text-sub text-ink-2">Filed {day.format(new Date(`${summary.filed}T12:00:00Z`))} · Form {summary.form}</p>
        </div>

        <section aria-label="What the filing says">
          <div className="mb-2"><GroupLabel>What the filing says</GroupLabel></div>
          <ul className="terminal-panel divide-y divide-line rounded-panel px-4">
            {summary.lines.map((line) => (
              <li key={line.quote}>
                <details className="group">
                  <summary className="flex min-h-11 cursor-pointer list-none items-start gap-2 py-3 text-body leading-snug text-ink [&::-webkit-details-marker]:hidden">
                    {line.text}
                  </summary>
                  <blockquote className="mb-3 border-l-2 border-line-strong pl-3 text-sub text-ink-2">
                    <span className="mb-1 block text-xs font-semibold text-ink-3">From the filing</span>
                    {line.quote}
                  </blockquote>
                </details>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-ink-3">Each line opens the passage it came from.</p>
        </section>

        <Action wide external href={summary.edgarUrl}>Open on SEC EDGAR</Action>

        <p className="text-xs leading-relaxed text-ink-3">{checkWords(summary).map((words) => <span key={words} className="block">{words}</span>)}</p>
        <SourceLine source={`Filing: SEC EDGAR, read ${day.format(new Date(summary.readAt))} · summary written ${day.format(new Date(summary.writtenAt))}`} />
      </article>
    </AppShell>
  );
}
