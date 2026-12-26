import { filingTitle, readWords } from '@/components/filings/filings-words';
import { HeadlineRow, ListCard } from '@/components/ScreenKit';
import { DEFAULT_DAY_ZONE, dayInWords } from '@/lib/local-day';
import { savedZone } from '@/lib/local-day-server';
import { readCompanyFilings, type CompanyFilingsRead } from '@/lib/sec/company-filings';

const TITLE = 'Filed with the SEC';
const MOST = 8;

/** What the list leaves out, so a quiet list is not read as a company that filed nothing at all. */
const LEFT_OUT = 'Listed here are annual, quarterly and current reports and forms S-1 and S-3, but not amendments, other registration forms, insider trades or share sale documents (form 424B).';

const NOT_SHOWN = {
  unavailable: 'The SEC did not answer, so Lyra cannot say what this company filed.',
  unclear: 'The SEC\'s records do not point to one company for this ticker, so nothing is shown.',
  'not-listed': 'The SEC lists no company under this ticker.',
} as const;

const Line = ({ words }: { words: string }) => <li className="py-[8px] text-sub text-ink-2">{words}</li>;

/** Shown while the SEC is read, so the rest of the page never waits. */
export function FilingsReading() {
  return (
    <ListCard title={TITLE}>
      <Line words="Reading what this company filed." />
    </ListCard>
  );
}

/**
 * A company's filings of the last 30 days, newest first: what each one is, the day it was filed, its form, and the filing
 * itself on the SEC's site. Nothing is summarised or judged. A read that did not come back is said, never shown as none.
 */
export function FilingsCard({ read, zone = DEFAULT_DAY_ZONE }: { read: CompanyFilingsRead; zone?: string }) {
  if (read.status !== 'read') {
    return (
      <ListCard title={TITLE}>
        <Line words={NOT_SHOWN[read.status]} />
      </ListCard>
    );
  }
  const shown = read.filings.slice(0, MOST);
  const more = read.filings.length > MOST ? [`The newest ${MOST} of ${read.filings.length} are shown.`] : [];
  return (
    <ListCard title={TITLE} foot={[...more, `Source: SEC EDGAR, read ${readWords(read.readAt, zone)}.`, LEFT_OUT]}>
      {shown.length ? (
        shown.map((filing) => (
          <HeadlineRow key={filing.url} title={filingTitle(filing.form, filing.covers)} meta={`Filed ${dayInWords(filing.filed)}`} href={filing.url} external whole tag={{ label: filing.form }} />
        ))
      ) : (
        <Line words="None of the forms Lyra lists was filed in the last 30 days." />
      )}
    </ListCard>
  );
}

/** Asks for the company opened, and no other, when its page is drawn. */
export async function SmallCapFilings({ symbol }: { symbol: string }) {
  const [read, saved] = await Promise.all([readCompanyFilings(symbol), savedZone()]);
  return <FilingsCard read={read} zone={saved ?? DEFAULT_DAY_ZONE} />;
}
