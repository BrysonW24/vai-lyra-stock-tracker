import { SampleNote } from '@/components/SampleNote';
import { FileText, Quote } from 'lucide-react';
import { TickerLogo } from '@/components/TickerLogo';
import { SourceFavicon } from '@/components/SourceFavicon';
import { FILINGS_SAMPLE, listFilings } from '@/lib/filings';
import { TRANSCRIPTS_SAMPLE, listTranscripts, type PassageSentiment } from '@/lib/transcripts';
import { SourceLink } from '@/components/SourceLink';
import type { LiveFilingsBoard } from '@/lib/sec/filings-live';

const SENTIMENT_DOT: Record<PassageSentiment, string> = {
  positive: 'bg-positive',
  neutral: 'bg-ink-3',
  negative: 'bg-negative',
};

function FilingsSection() {
  const filings = listFilings();
  return (
    <section className="terminal-panel overflow-hidden rounded-md">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line-strong bg-panel text-blue-info">
          <FileText size={14} />
        </span>
        <div>
          <p className="text-[11px] max-md:text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">What changed · filings</p>
          <p className="mt-0.5 text-[11px] max-md:text-xs leading-snug text-ink-2">8-K / 10-Q / S-1 in plain English, with the passages{FILINGS_SAMPLE ? ' (sample)' : ' - sourced to EDGAR'}.</p>
        </div>
      </div>
      <div className="divide-y divide-line-strong">
        {filings.map((f) => (
          <div key={f.id} className="px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <TickerLogo symbol={f.symbol} companyName={f.companyName} size={14} />
              <span className="font-mono text-[12px] font-semibold text-ink">{f.symbol}</span>
              <span className="rounded border border-line-strong bg-chrome px-1.5 py-0.5 font-mono text-[8px] font-semibold uppercase tracking-[0.1em] text-ink-2">{f.form}</span>
              <span className="font-mono text-[9px] text-ink-dim">{f.filedAt}</span>
            </div>
            <p className="mt-1 text-[11px] max-md:text-xs leading-snug text-ink-title">{f.whatChanged}</p>
            <div className="mt-1.5 space-y-1">
              {f.passages.map((p) => (
                <div key={p.section} className="rounded border-l-2 border-blue-info/40 bg-chrome px-2 py-1">
                  <p className="font-mono text-[8px] uppercase tracking-[0.1em] text-ink-dim">{p.section}</p>
                  <p className="mt-0.5 text-[10px] max-md:text-xs leading-snug text-ink-2">{p.excerpt}</p>
                </div>
              ))}
            </div>
            <a href={f.sourceUrl} target="_blank" rel="noreferrer" className="mt-1.5 inline-flex items-center gap-1 font-mono text-[9px] text-ink-dim transition hover:text-ink-title">
              <SourceFavicon domain="sec.gov" sourceName="SEC EDGAR" /> {FILINGS_SAMPLE ? 'Sample - not a real filing. Search SEC EDGAR' : 'SEC EDGAR'}
            </a>
          </div>
        ))}
      </div>
      {FILINGS_SAMPLE && (
        <p className="border-t border-line px-3 py-1.5 font-mono text-[10px] max-md:text-xs text-ink-dim">
          Illustrative sample until the live EDGAR pull wires in. Passages shown with their source + date. Research only.
        </p>
      )}
    </section>
  );
}

function TranscriptSection() {
  const passages = listTranscripts();
  return (
    <section className="terminal-panel overflow-hidden rounded-md">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line-strong bg-panel text-[#a78bfa]">
          <Quote size={14} />
        </span>
        <div>
          <p className="text-[11px] max-md:text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">Transcript evidence</p>
          <p className="mt-0.5 text-[11px] max-md:text-xs leading-snug text-ink-2">Earnings-call passages{TRANSCRIPTS_SAMPLE ? ' (sample)' : ''} - the quote, who said it, and the topic.</p>
        </div>
      </div>
      <div className="divide-y divide-line-strong">
        {passages.map((p) => (
          <div key={p.id} className="px-3 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${SENTIMENT_DOT[p.sentiment]}`} />
              <TickerLogo symbol={p.symbol} companyName={p.companyName} size={14} />
              <span className="font-mono text-[12px] font-semibold text-ink">{p.symbol}</span>
              <span className="font-mono text-[9px] text-ink-dim">{p.quarter} · {p.topic}</span>
            </div>
            <p className="mt-1 border-l-2 border-[#3a2f55] bg-chrome px-2 py-1.5 text-[11px] max-md:text-xs italic leading-snug text-ink-title">{p.quote}</p>
            <p className="mt-1 font-mono text-[9px] text-ink-3">{p.speaker} · {p.role}</p>
            <a href={p.sourceUrl} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 font-mono text-[9px] text-ink-dim transition hover:text-ink-title">
              <SourceFavicon domain={new URL(p.sourceUrl).hostname} sourceName="IR transcript" /> {TRANSCRIPTS_SAMPLE ? 'Sample - investor relations page' : 'IR transcript'} · {p.date}
            </a>
          </div>
        ))}
      </div>
      {TRANSCRIPTS_SAMPLE && (
        <p className="border-t border-line px-3 py-1.5 font-mono text-[10px] max-md:text-xs text-ink-dim">
          Illustrative sample until the live transcript feed wires in. Research only.
        </p>
      )}
    </section>
  );
}

const filedDay = new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

/**
 * What the scanned companies filed with SEC in the last 30 days (row 524): the form, the day and what
 * SEC's own index says it covers, each opening the filing itself. Nothing is summarised or invented.
 */
function LiveFilingsSection({ board }: { board: LiveFilingsBoard }) {
  return (
    <section className="terminal-panel overflow-hidden rounded-md" aria-labelledby="live-filings">
      <div className="flex items-center gap-2 border-b border-line px-3 py-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-md border border-line-strong bg-panel text-blue-info">
          <FileText size={14} />
        </span>
        <div>
          <h2 id="live-filings" className="text-xs font-semibold uppercase tracking-[0.16em] text-ink-3">Recent filings · SEC EDGAR</h2>
          <p className="mt-0.5 text-xs leading-snug text-ink-2">What the scanned companies filed in the last 30 days. Open a filing to read it where it was published.</p>
        </div>
      </div>
      {board.unavailable ? (
        <p className="px-3 py-3 text-xs text-ink-2">SEC EDGAR could not be read just now, so no filings are shown. Reload in a minute.</p>
      ) : board.rows.length === 0 ? (
        <p className="px-3 py-3 text-xs text-ink-2">None of the {board.read} companies read so far filed one of these forms in the last 30 days.</p>
      ) : (
        <ul className="divide-y divide-line-strong">
          {board.rows.map((filing) => (
            <li key={filing.url} className="px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <TickerLogo symbol={filing.symbol} companyName={filing.name} size={14} />
                <span className="font-mono text-[12px] font-semibold text-ink">{filing.symbol}</span>
                <span className="rounded border border-line-strong bg-chrome px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-[0.1em] text-ink-2">{filing.form}</span>
                <span className="text-xs text-ink-3">Filed {filedDay.format(new Date(`${filing.filed}T00:00:00Z`))}</span>
              </div>
              <p className="mt-1 text-xs leading-snug text-ink-title">{filing.name} - {filing.covers}</p>
              <SourceLink name={`SEC EDGAR ${filing.form}`} href={filing.url} readAt={filing.readAt} className="-ml-2 max-w-full flex-wrap" />
            </li>
          ))}
        </ul>
      )}
      {board.pending > 0 && !board.unavailable && (
        <p className="border-t border-line px-3 py-1.5 text-xs text-ink-3">{board.pending} more {board.pending === 1 ? 'company is' : 'companies are'} still being read from SEC. Reload in a minute to see them.</p>
      )}
    </section>
  );
}

/**
 * Filings & evidence - the primary-source layer: "what changed" in recent filings with the
 * exact passages, plus earnings-transcript evidence stacks, all sourced + dated. The trust
 * spine the grounded copilot reads from. Research only. With a live SEC read (row 524) the
 * filings are real and linked; earnings-call passages stay withheld until a verified feed exists.
 */
export function FilingsView({ live }: { live?: LiveFilingsBoard } = {}) {
  if (live) {
    return (
      <div className="space-y-3">
        <LiveFilingsSection board={live} />
        {TRANSCRIPTS_SAMPLE ? (
          <p className="px-1 text-xs text-ink-3">Earnings-call passages are not read from a verified source yet, so none are shown.</p>
        ) : (
          <TranscriptSection />
        )}
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {(FILINGS_SAMPLE || TRANSCRIPTS_SAMPLE) && (
        <SampleNote>
          Example data is withheld until verified filings or earnings transcripts are available.
        </SampleNote>
      )}
      {!FILINGS_SAMPLE && <FilingsSection />}
      {!TRANSCRIPTS_SAMPLE && <TranscriptSection />}
    </div>
  );
}
