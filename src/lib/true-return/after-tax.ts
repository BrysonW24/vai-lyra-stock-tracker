/**
 * What would be kept after tax: an estimate of Australian capital gains tax on the shares sold this tax year, and on
 * the shares still held if they were sold today. Pure: it reads nothing, and it saves nothing. The reader's tax rate
 * and earlier losses come in as arguments and go no further.
 *
 * It starts from the purchases the return card counts (`parcelsOf`), so fees, part sales, splits and which purchase a
 * sale used are worked out once, there. The 12-month test is `cgt.ts`'s. AFTER_TAX_RULES says where each rule is from,
 * and AFTER_TAX_LEAVES_OUT what the estimate does not count: any screen that shows a figure from here shows both.
 */
import { CGT_CHANGE_DAY } from '@/lib/cgt';
import { rateOn, type DailyRates } from '@/lib/market/aud-per-usd';
import { soldTax, taxYearOf } from '@/lib/true-return/sold-shares';
import type { Parcel, Parcels, ReturnLeftOut } from '@/lib/true-return/true-return';

/** The part of a gain left out of tax after 12 months, for an Australian resident, on gain made before CGT_CHANGE_DAY. */
export const DISCOUNT = 0.5;

export interface AfterTaxInput {
  book: Parcels;
  /** The reader's own tax rate on their next dollar, in percent, with the Medicare levy if they pay it. Never guessed. */
  taxPct: number;
  /** Losses from earlier tax years not used yet, in Australian dollars, as the reader's last tax return gives them. */
  earlierLosses?: number;
  /** Needed for shares bought in US dollars, which are left out without it. */
  rates: DailyRates | null;
  /** YYYY-MM-DD, where the reader is. */
  today: string;
}

/** One tax year's sums, in Australian dollars. Every figure is zero or more. */
export interface TaxSum {
  /** Gains on shares held for 12 months or less, before losses. */
  shortGains: number;
  /** Gains on shares held for over 12 months, before losses and the discount. */
  longGains: number;
  /** Losses on sales in the year. */
  losses: number;
  /** Losses used, the year's and earlier ones together. */
  lossesUsed: number;
  /** Losses still unused, which carry to a later year. */
  lossesLeft: number;
  /** Taken off by the 12-month discount. */
  discount: number;
  /** What is added to the reader's income. */
  taxable: number;
  tax: number;
}

export interface AfterTax {
  /** "2026-27": the tax year `today` is in. */
  taxYear: string;
  /** Sales made in this tax year. Null when none can be counted. */
  sold: ({ paid: number; received: number; keep: number } & TaxSum) | null;
  /** The shares still held, as if every one were sold today. Null when none can be counted. */
  held: {
    paid: number;
    worth: number;
    /** The tax selling them would ADD to this year's. Below zero when their losses would take tax off this year's sales. */
    tax: number;
    /** `worth` less `tax`. */
    keep: number;
    /** The whole year's sums with these sales in it, the ones already made included. */
    year: TaxSum;
  } | null;
  /** Purchases and sales not in the figures. `rate`: no exchange rate for a day it needs. */
  leftOut: Array<Omit<ReturnLeftOut, 'reason'> & { reason: ReturnLeftOut['reason'] | 'rate' }>;
}

/** `tax-rate` and `losses`: not a figure to work with. `new-rule`: from 1 July 2027 the sum is another one, not written yet. */
export type NoAfterTax = { reason: 'tax-rate' | 'losses' | 'new-rule' };

interface InAud {
  paid: number;
  worth: number;
  over12Months: boolean;
}

/**
 * Losses come off before the discount, and off the gains that get no discount first: the reader may choose, and that
 * order leaves the least tax.
 */
function taxOn(sales: InAud[], earlierLosses: number, taxPct: number): TaxSum {
  let [shortGains, longGains, losses] = [0, 0, 0];
  for (const { paid, worth, over12Months } of sales) {
    const gain = worth - paid;
    if (gain < 0) losses -= gain;
    else if (over12Months) longGains += gain;
    else shortGains += gain;
  }
  const toUse = losses + earlierLosses;
  const offShort = Math.min(toUse, shortGains);
  const offLong = Math.min(toUse - offShort, longGains);
  const discount = (longGains - offLong) * DISCOUNT;
  const taxable = shortGains - offShort + discount;
  return { shortGains, longGains, losses, lossesUsed: offShort + offLong, lossesLeft: toUse - offShort - offLong, discount, taxable, tax: (taxable * taxPct) / 100 };
}

const sum = (sales: InAud[], part: 'paid' | 'worth') => sales.reduce((total, sale) => total + sale[part], 0);

export function afterTax({ book, taxPct, earlierLosses = 0, rates, today }: AfterTaxInput): AfterTax | NoAfterTax {
  if (!(taxPct >= 0 && taxPct <= 100)) return { reason: 'tax-rate' };
  if (!(earlierLosses >= 0 && Number.isFinite(earlierLosses))) return { reason: 'losses' };
  // The change is on the first day of a tax year, so every sale counted below is under the one rule.
  if (today >= CGT_CHANGE_DAY) return { reason: 'new-rule' };

  const taxYear = taxYearOf(today);
  const leftOut: AfterTax['leftOut'] = book.leftOut.filter(({ soldOn }) => !soldOn || taxYearOf(soldOn) === taxYear);
  /** Each side at the rate of its own day: what was paid on the day it was bought, what came in on the day it was sold. */
  const inAud = (parcel: Parcel): InAud | null => {
    const { symbol, currency, boughtOn, soldOn, cost, worth } = parcel;
    const day = soldOn ?? today;
    const rate = (on: string) => (currency === 'AUD' ? 1 : currency === 'USD' && rates ? (rateOn(rates, on)?.audPerUsd ?? null) : null);
    const [then, now] = [rate(boughtOn), rate(day)];
    if (then === null || now === null) {
      leftOut.push({ symbol, currency, soldOn, reason: currency === 'USD' ? 'rate' : 'currency' });
      return null;
    }
    return { paid: cost * then, worth: worth * now, over12Months: soldTax(boughtOn, day).heldOverTwelveMonths };
  };
  const counted = (parcels: Parcel[]) => parcels.map(inAud).filter((sale): sale is InAud => sale !== null);

  const sold = counted(book.parcels.filter(({ soldOn }) => soldOn && taxYearOf(soldOn) === taxYear));
  const held = counted(book.parcels.filter(({ soldOn }) => !soldOn));
  const soFar = taxOn(sold, earlierLosses, taxPct);
  const year = taxOn([...sold, ...held], earlierLosses, taxPct);
  const [received, worth, added] = [sum(sold, 'worth'), sum(held, 'worth'), year.tax - soFar.tax];
  return {
    taxYear,
    sold: sold.length ? { paid: sum(sold, 'paid'), received, keep: received - soFar.tax, ...soFar } : null,
    held: held.length ? { paid: sum(held, 'paid'), worth, tax: added, keep: worth - added, year } : null,
    leftOut,
  };
}

export interface TaxRule {
  /** One sentence to an entry, so a screen gives each its own line. */
  rule: readonly string[];
  page: string;
  url: string;
  /** The date the page or document carries, or null when it was not seen. */
  dated: string | null;
  /**
   * The day someone opened the page itself. Null: read only as a web search showed it on 26 Dec 2026, as the tax
   * office's site refuses automated reads. A rule with null is not shown as sourced until a person has opened it.
   */
  opened: string | null;
}

const GUIDE = {
  page: 'Australian Taxation Office, "Guide to capital gains tax 2026"',
  url: 'https://www.ato.gov.au/law/view/print?DocID=SAV%2FGCGT%2F00004&PiT=99991231235958',
  dated: 'June 2026',
  opened: null,
};

export const AFTER_TAX_RULES: readonly TaxRule[] = [
  {
    rule: [
      'The 50% discount stays for gain made before 1 July 2027.',
      'From that day the cost is adjusted for inflation instead.',
    ],
    page: 'Australian Taxation Office, "Capital gains tax reform"',
    url: 'https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/capital-gains-tax-reform',
    dated: '18 Dec 2026',
    opened: '25 Dec 2026',
  },
  {
    rule: [
      'The 12 months leave out the day of purchase and the day of sale.',
      'The day of sale is the day of the contract, not the day it settles.',
    ],
    page: 'Australian Taxation Office, "CGT discount"',
    url: 'https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/calculating-your-cgt/cgt-discount',
    dated: null,
    opened: null,
  },
  {
    rule: [
      "Losses come off gains before the discount: the year's own first, then earlier years'.",
      'What is left over carries forward with no time limit, and never comes off other income.',
    ],
    ...GUIDE,
  },
  {
    rule: ['The person chooses which gains the losses come off first.'],
    page: 'Income Tax Assessment Act 1997, section 102-5',
    url: 'https://www.legislation.gov.au/C2004A05138/2024-12-11/2024-12-11/text/original/epub/OEBPS/document_3/document_3.html',
    dated: '11 Dec 2024',
    opened: null,
  },
  {
    rule: [
      'The cost counts brokerage on the purchase and on the sale.',
      'An amount paid in another currency is changed to Australian dollars at the rate of that day.',
    ],
    page: 'Australian Taxation Office, "Cost base of assets"',
    url: 'https://www.ato.gov.au/individuals-and-families/investments-and-assets/capital-gains-tax/calculating-your-cgt/cost-base-of-asset',
    dated: null,
    opened: null,
  },
  { rule: ['What a sale in another currency brings in is changed to Australian dollars at the rate of the day of sale.'], ...GUIDE },
  {
    rule: [
      'A share split is not a sale.',
      'The new shares keep the first purchase day and share its cost.',
    ],
    page: 'Australian Taxation Office, Taxation Determination TD 2000/10',
    url: 'https://www.ato.gov.au/law/view/document?docid=txd%2Ftd200010%2Fnat%2Fato%2F00001&pit=99991231235958',
    dated: '2000',
    opened: null,
  },
  {
    rule: ['Where the shares sold cannot be told apart, the first bought can be counted as the first sold.'],
    page: 'Australian Taxation Office, Taxation Determination TD 33',
    url: 'https://www.ato.gov.au/law/view/document?DocID=CGD/TD33/NAT/ATO/00001&PiT=99991231235958',
    dated: null,
    opened: null,
  },
];

/** Said wherever a figure from here is. */
export const AFTER_TAX_LEAVES_OUT: readonly string[] = [
  'This is an estimate, not tax advice.',
  'It is for a person who is an Australian resident for tax, not a company, a trust or a super fund.',
  'It uses one tax rate, yours.',
  'A large gain can move part of your income to a higher rate.',
  'It counts only the shares in Lyra.',
  'Other gains and losses, such as property or crypto, change the answer.',
  'It takes the first shares bought as the first sold.',
  'You may be able to choose others.',
  'Shares saved as one holding are counted from their first purchase day, even if some were bought later.',
  'It leaves out brokerage on shares you have not sold yet.',
  'It leaves out tax on dividends, franking credits and tax paid to another country.',
  'US dollars are changed at European Central Bank rates.',
  'The tax office uses Reserve Bank of Australia rates, which differ a little.',
];
