import { NOTICE_LINK } from '@/components/ScreenKit';
import { SECTOR_CREDIT } from '@/lib/market/sectors';

/** The sectors' source, with the links its licence asks for, and where the company values are from. `values` is off where none are shown. */
export function SectorCredit({ values = true }: { values?: boolean }) {
  const out = (href: string, words: string) => (
    <a href={href} target="_blank" rel="noopener noreferrer" className={NOTICE_LINK}>
      {words}
    </a>
  );
  return (
    <p className="text-xs leading-relaxed text-ink-3">
      Sectors: {out(SECTOR_CREDIT.pages[0], 'Wikipedia')} ({out(SECTOR_CREDIT.licenceUrl, 'CC BY-SA 4.0')}) and SEC industry codes{values ? ' · Company values: SEC filings' : ''}
    </p>
  );
}
