import type { ReactNode } from 'react';
import { HealthChecks } from '@/components/fundamentals/HealthChecks';
import { OpeningRow } from '@/components/ScreenKitForms';
import { CheckDots } from '@/components/ScreenKitCharts';
import { PlainRow } from '@/components/ScreenKit';
import { Sentences } from '@/components/Sentences';
import type { DividendRow } from '@/components/tickers/dividend-row';
import { shareWords } from '@/components/tickers/share-words';
import { edgarFilingUrl } from '@/lib/investor-filings';
import { writtenDay } from '@/lib/local-day';
import { companyHealth, healthWords, MIN_KNOWN } from '@/lib/sec/health';
import type { SalesYear } from '@/lib/sec/history';
import type { AgainstYearEarlier, Filing } from '@/lib/sec/money';
import { readCompanyMoney, type CompanyMoney as Read } from '@/lib/sec/read';

/**
 * "How it makes money" (mockups/ticker-v3.html, frames 1d and 3c): the newest quarter against a year earlier,
 * sales by year, and the five health checks, in one card. Every bar starts at zero. A figure the accounts do not
 * give is named as missing, never drawn as nought.
 */

const NO_READ: Record<Exclude<Read['state'], 'ok'>, string[]> = {
  none: ['The SEC has no recent US-dollar yearly accounts for this company, so there is nothing to show here.'],
  unclear: ["The SEC's records do not point to one company for this ticker, so its accounts are not shown."],
  failed: ['The SEC did not answer just now, so its accounts have not been read.', 'Try again in a few minutes.'],
  elsewhere: ['Not read.', 'Lyra reads accounts from the SEC, which covers companies listed in the US.'],
};

/** "US$412m", "US$1.5bn", "US$1.05tn", never a sign: the words beside it say a loss. */
export function moneyWords(dollars: number): string {
  const size = Math.abs(dollars);
  // The next unit up starts where rounding would print a thousand of this one.
  if (size >= 999.95e9) return `US$${(size / 1e12).toFixed(2)}tn`;
  if (size >= 999.5e6) return `US$${(size / 1e9).toFixed(1)}bn`;
  if (size >= 9.95e6) return `US$${(size / 1e6).toFixed(0)}m`;
  if (size >= 999.5e3) return `US$${(size / 1e6).toFixed(1)}m`;
  return `US$${Math.round(size).toLocaleString('en-US')}`;
}

export { shareWords };

const PART = { profit: 'a profit of ', loss: 'a loss of ' } as const;
const side = (value: number) => (value < 0 ? 'loss' : 'profit');

/** "Loss" and "US$12m, was US$19m"; when one side is a loss and the other is not, the words say which. */
export function againstWords({ now, before }: AgainstYearEarlier, gain: string, loss: string, words: (dollars: number) => string): { label: string; text: string } {
  const was = side(now) === side(before) ? '' : PART[side(before)];
  return { label: now < 0 ? loss : gain, text: `${words(now)}, was ${was}${words(before)}` };
}

/**
 * One measure as a bar from zero with a line where it stood a year earlier. Two losses draw their sizes, as the
 * label already says "Loss". A loss beside a profit has zero inside the bar's track, with the loss to its left.
 */
function AgainstBar({ now, before }: AgainstYearEarlier) {
  const crosses = Math.min(now, before) < 0 && Math.max(now, before) > 0;
  const [bar, line] = crosses ? [now, before] : [Math.abs(now), Math.abs(before)];
  const low = Math.min(0, bar, line);
  const span = Math.max(0, bar, line) - low;
  if (span === 0) return null;
  const at = (value: number) => ((value - low) / span) * 100;
  return (
    <span aria-hidden className="relative block h-[8px] rounded-full bg-well">
      <span data-bar className="absolute inset-y-0 rounded-full bg-series-1" style={{ left: `${Math.min(at(0), at(bar))}%`, width: `${(Math.abs(bar) / span) * 100}%` }} />
      {crosses ? <span data-zero className="absolute inset-y-[-3px] w-px bg-line-strong" style={{ left: `${at(0)}%` }} /> : null}
      <span data-before className="absolute inset-y-[-5px] ml-[-1px] w-[2px] bg-ink" style={{ left: `${at(line)}%` }} />
    </span>
  );
}

function Measure({ label, text, children }: { label: string; text: string; children?: ReactNode }) {
  return (
    <li className="grid gap-[6px] text-sub text-ink-2">
      <span className="flex flex-wrap justify-between gap-x-[8px]">
        <span>{label}</span>
        <span className="font-semibold tabular-nums text-ink">{text}</span>
      </span>
      {children}
    </li>
  );
}

const FilingLink = ({ cik, filing, words }: { cik: number | null; filing: Filing | NonNullable<SalesYear['filing']>; words?: string }) => {
  const text = words ?? `${filing.form} filed ${writtenDay(filing.filed)}`;
  const href = edgarFilingUrl(cik === null ? null : String(cik), filing.accession);
  return href ? (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-[44px] items-center text-blue-info underline underline-offset-2 hover:text-ink">
      {text}
    </a>
  ) : (
    <span className="inline-flex min-h-[44px] items-center">{text}</span>
  );
};

function SourceRow({ figure, children }: { figure: string; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-[12px] text-xs text-ink-3">
      <span>{figure}</span>
      <span className="flex flex-wrap justify-end gap-x-[12px]">{children}</span>
    </li>
  );
}

const HEAD = 'text-body font-[650] text-ink';

function Card({ children }: { children: ReactNode }) {
  return (
    <section aria-label="How it makes money" data-testid="ticker-money" className="terminal-panel grid gap-[12px] rounded-panel p-[16px]">
      <h2 className={HEAD}>How it makes money</h2>
      {children}
    </section>
  );
}

const Said = ({ children }: { children: ReactNode }) => <p className="text-sub text-ink-3">{children}</p>;

/** The card for a read that has already happened (pure, so it can be tested). */
export function CompanyMoneyCard({ read, dividend }: { read: Read; dividend?: DividendRow }) {
  if (read.state !== 'ok') {
    return (
      <Card>
        <Said><Sentences plain headline={NO_READ[read.state][0]} lines={NO_READ[read.state].slice(1)} /></Said>
      </Card>
    );
  }
  const { money, figures, cik } = read;
  const quarter = money?.quarter ?? null;
  const perShare = money?.perShare ?? null;
  const years = money?.years ?? [];
  const known = years.filter((year): year is SalesYear & { sales: number } => year.sales !== null);
  const most = Math.max(0, ...known.map((year) => year.sales));
  const health = companyHealth(figures);

  const sales = quarter?.sales ? againstWords(quarter.sales, 'Sales', 'Sales below zero', moneyWords) : null;
  const profit = quarter?.profit ? againstWords(quarter.profit, 'Profit', 'Loss', moneyWords) : null;
  const share = perShare ? againstWords(perShare, 'Profit a share', 'Loss a share', shareWords) : null;
  // The heading names the quarter; a figure for any other period names its own.
  const sharePeriod = perShare && (perShare.span === 'year' ? `, year to ${writtenDay(perShare.periodEnd)}` : quarter ? '' : `, quarter to ${writtenDay(perShare.periodEnd)}`);
  const missing = [!sales && 'sales', !profit && 'profit', !share && 'profit a share'].filter((name): name is string => Boolean(name));
  const drawn = [sales, profit, share].some(Boolean);

  return (
    <Card>
      {!money ? (
        <Said>Its quarters and its sales by year have not been read: the SEC did not answer just now.</Said>
      ) : (
        <>
          {quarter ? (
            <p className="text-sub text-ink-3">
              {quarter.profit && quarter.profit.now < 0 ? 'Made a loss. ' : ''}Quarter to {writtenDay(quarter.periodEnd)}, against a year earlier
            </p>
          ) : (
            <Said>Its newest quarter could not be set against a year earlier from what it has filed.</Said>
          )}
          {drawn ? (
            <>
              <ul aria-label="Against a year earlier" className="grid gap-[12px]">
                {sales ? <Measure {...sales}><AgainstBar {...quarter!.sales!} /></Measure> : null}
                {profit ? <Measure {...profit}><AgainstBar {...quarter!.profit!} /></Measure> : null}
                {share ? <Measure label={`${share.label}${sharePeriod}`} text={share.text}><AgainstBar {...perShare!} /></Measure> : null}
              </ul>
              <ul aria-label="What the bars show" className="flex flex-wrap gap-x-[12px] gap-y-[4px] text-small text-ink-2">
                <li className="inline-flex items-center gap-[6px]"><span aria-hidden className="h-[10px] w-[10px] rounded-full bg-series-1" />Latest</li>
                <li className="inline-flex items-center gap-[6px]"><span aria-hidden className="h-[14px] w-[2px] bg-ink" />A year earlier</li>
              </ul>
            </>
          ) : null}
          {quarter && missing.length ? <Said>Not clear from its filings: {missing.join(', ')}.</Said> : null}

          <h3 className={HEAD}>Sales by year</h3>
          {known.length ? (
            <ul aria-label="Sales by year" className="grid gap-[12px]">
              {years.map((year) => (
                <Measure key={year.periodEnd} label={`Year to ${writtenDay(year.periodEnd)}`} text={year.sales === null ? 'Not clear from its filings' : moneyWords(year.sales)}>
                  {year.sales !== null && most > 0 ? (
                    <span aria-hidden className="relative block h-[8px] rounded-full bg-well">
                      <span data-year className="absolute inset-y-0 left-0 rounded-full bg-series-1" style={{ width: `${(Math.max(0, year.sales) / most) * 100}%` }} />
                    </span>
                  ) : null}
                </Measure>
              ))}
            </ul>
          ) : (
            <Said>Its yearly accounts give no single figure for total sales that Lyra can read.</Said>
          )}
        </>
      )}

      <ul className="border-t border-line">
        {dividend ? <PlainRow tall name="Dividend" second={dividend.second} value={dividend.yearly} valueNote={dividend.yearly ? 'last 12 months' : undefined} /> : null}
        <OpeningRow name="Health checks" second={`${healthWords(health)}, year to ${writtenDay(figures.periodEnd)}`} secondStays preview={health.known >= MIN_KNOWN ? <CheckDots quiet passed={health.passed} total={health.known} /> : undefined}>
          <div className="grid gap-[8px]">
            <HealthChecks figures={figures} />
            <p className="text-xs text-ink-3">Year to {writtenDay(figures.periodEnd)}, {figures.form} filed {writtenDay(figures.filed)}.</p>
          </div>
        </OpeningRow>
        {money ? (
          <OpeningRow name="Where each figure comes from">
            <ul className="grid">
              {quarter ? (
                <SourceRow figure={`Quarters to ${writtenDay(quarter.periodEnd)} and ${writtenDay(quarter.beforeEnd)}`}>
                  {quarter.filings.map((filing) => <FilingLink key={filing.accession} cik={cik} filing={filing} />)}
                  {quarter.nineMonths.map((filing) => <FilingLink key={filing.accession} cik={cik} filing={filing} words={filing.filed ? `First nine months, ${filing.form} filed ${writtenDay(filing.filed)}` : 'First nine months'} />)}
                </SourceRow>
              ) : null}
              {perShare ? (
                <SourceRow figure={`Profit a share, to ${writtenDay(perShare.periodEnd)} and ${writtenDay(perShare.beforeEnd)}`}>
                  <FilingLink cik={cik} filing={perShare.filing} />
                </SourceRow>
              ) : null}
              {known.map((year) => (
                <SourceRow key={year.periodEnd} figure={`Sales, year to ${writtenDay(year.periodEnd)}`}>
                  {year.filing ? <FilingLink cik={cik} filing={year.filing} /> : null}
                </SourceRow>
              ))}
            </ul>
            <div className="mt-[8px] grid gap-[4px] text-xs leading-relaxed text-ink-3">
              {quarter?.nineMonths.length ? <p>A company does not file its last quarter on its own: it is the year less the first nine months.</p> : null}
              {perShare ? <p>Both figures for profit a share come from one filing, on that filing&apos;s share count.</p> : null}
              {perShare ? <p>A share split after {writtenDay(perShare.filing.filed)} is not in them.</p> : null}
            </div>
          </OpeningRow>
        ) : null}
      </ul>
      <p className="text-xs text-ink-3">US dollars, from the company&apos;s filings with the SEC.</p>
      {dividend?.source ? <p className="text-xs text-ink-3">{dividend.source}</p> : null}
    </Card>
  );
}

/** Reads one company's accounts and draws the card. The first read of a company in a day can take some seconds: place it inside a Suspense boundary. */
export async function CompanyMoney({ symbol }: { symbol: string }) {
  return <CompanyMoneyCard read={await readCompanyMoney(symbol).catch((): Read => ({ state: 'failed', symbol }))} />;
}
