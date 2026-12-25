import { localDayIso, writtenDay } from '@/lib/local-day';
import { clockIn } from '@/lib/timezone';

/**
 * The words /filings writes, as explore-filings.html draws them: a short plain title for each filing
 * ("New debt agreement", "Director or officer change, vote") and the time the list was read ("5:35pm, 13 Dec").
 * The read itself (src/lib/sec/filings-live.ts) keeps SEC's longer words, which the Results chip reads.
 */

/** Each form's title. A 20-F is a foreign issuer's annual report; the row's tag says 20-F. */
const FORM_TITLES: Record<string, string> = {
  '10-K': 'Annual report',
  '10-Q': 'Quarterly report',
  '20-F': 'Annual report',
  '6-K': 'Foreign issuer report',
  'S-1': 'Registration statement',
  'S-3': 'Registration statement',
  '8-K': 'Current report',
};

/** An 8-K item in the read's words, shortened as the render titles a row. */
const ITEM_TITLES: Record<string, string> = {
  'material agreement': 'New agreement',
  'agreement ended': 'Agreement ended',
  'acquisition or sale completed': 'Deal completed',
  'results of operations': 'Results',
  'new debt': 'New debt agreement',
  'restructuring costs': 'Restructuring costs',
  impairment: 'Impairment',
  'item 3.02': 'Unregistered share sale',
  'listing notice': 'Listing notice',
  'director or officer change': 'Director or officer change',
  'bylaw change': 'Charter or bylaw change',
  'shareholder vote': 'Shareholder vote',
  'Regulation FD disclosure': 'Investor disclosure',
  'other events': 'Other events',
};

const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/**
 * A filing's title on its row. An 8-K is named by what it reports, the first item first and the rest
 * after it in small letters ("Director or officer change, vote"); an 8-K that names no item stays "Current report".
 * An item the table does not know keeps the read's own words ("Item 4.01").
 */
export function filingTitle(form: string, covers: string): string {
  if (form !== '8-K') return FORM_TITLES[form] ?? covers;
  const cut = covers.indexOf(': ');
  const items = cut >= 0 ? covers.slice(cut + 2).split(', ').filter(Boolean) : [];
  if (items.length === 0) return FORM_TITLES['8-K'];
  return items
    .map((item, index) => {
      const title = ITEM_TITLES[item] ?? upper(item);
      if (index === 0) return title;
      return title === 'Shareholder vote' ? 'vote' : lower(title);
    })
    .join(', ');
}

/**
 * When the list was read, in the reader's zone: "5:35pm, 13 Dec", the clock and day Lyra writes everywhere.
 * No year: a read is kept a week at most. Empty for a time that does not parse.
 */
export function readWords(iso: string, zone: string): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return '';
  return `${clockIn(at, zone)}, ${writtenDay(localDayIso(at, zone)).replace(/ \d{4}$/, '')}`;
}
