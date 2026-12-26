import { notFound } from 'next/navigation';
import { PageHeader } from '@/components/ScreenKitForms';
import { AppShell } from '@/components/AppShell';
import { CommoditiesFailed, CommodityOpened, type ExposedRow } from '@/components/CommoditiesCard';
import { commodityBySlug, MONTHLY_SERIES } from '@/lib/commodities';
import { getDashboardData } from '@/lib/data';
import { formatListingPrice, formatSignedPercent } from '@/lib/format';
import { DAY_NOT_KNOWN, moveDayWords, moveSession } from '@/lib/home-words';
import { dayLabel } from '@/lib/local-day';
import { scannedCompaniesExposedTo } from '@/lib/value-chain';
import { readCommodityPrices } from '@/lib/world/commodity-prices';
import { readMonthlyPrices } from '@/lib/world/monthly-prices';
import type { SignalRow } from '@/types/scanner';

/** The tab is named for the material: "Copper · Lyra". */
export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return { title: commodityBySlug(decodeURIComponent(slug))?.name ?? 'Commodities' };
}

/** "+2.0% today", or the day of the price alone where there is no move. A real price whose day is not known says so. */
function moveLine(signal: SignalRow, movePct: number | null): string | undefined {
  if (signal.sample) return movePct === null ? undefined : `${formatSignedPercent(movePct)} ${moveDayWords([signal])}`;
  const session = moveSession(signal);
  if (!session) return DAY_NOT_KNOWN;
  return movePct === null ? `Price from ${dayLabel(session.day)}` : `${formatSignedPercent(movePct)} ${moveDayWords([signal])}`;
}

/**
 * Each scanned company on a link that uses the material, leading with its price and the move, with the day the move
 * is for, and whose prices they are. A list of samples credits no one; in a list with both, each sample says so.
 */
function exposed(material: string, signals: readonly SignalRow[]): { companies: ExposedRow[]; pricedBy?: string } {
  const signalOf = new Map(signals.map((signal) => [signal.symbol, signal]));
  const listed = scannedCompaniesExposedTo(material, signals);
  const isSample = (symbol: string) => signalOf.get(symbol)?.sample === true;
  const samples = listed.filter((company) => isSample(company.symbol)).length;
  const mixed = samples > 0 && samples < listed.length;
  const companies: ExposedRow[] = listed.map((company) => ({
    symbol: company.symbol,
    company: `${company.name} · ${company.link}${mixed && isSample(company.symbol) ? ' · sample price' : ''}`,
    price: formatListingPrice(company.close, company.symbol),
    move: moveLine(signalOf.get(company.symbol)!, company.movePct),
    tone: company.movePct === null || company.movePct === 0 ? 'flat' : company.movePct > 0 ? 'up' : 'down',
  }));
  if (samples === listed.length) return { companies };
  return { companies, pricedBy: mixed ? 'Yahoo Finance, except where a row says sample price' : 'Yahoo Finance' };
}

export default async function CommodityPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const commodity = commodityBySlug(decodeURIComponent(slug));
  if (!commodity) notFound();
  const [data, read, monthly] = await Promise.all([getDashboardData(), readCommodityPrices(), readMonthlyPrices()]);
  // A material priced by the month does not wait on the recorded closes.
  const failed = read.status === 'failed' && !(commodity.name in MONTHLY_SERIES);

  return (
    <AppShell data={data}>
      <div className="mx-auto max-w-3xl space-y-[12px] pb-28 xl:pb-6">
        <PageHeader title={commodity.name} sub={failed ? 'Could not load' : commodity.from} backHref="/commodities" />
        {failed ? (
          <CommoditiesFailed />
        ) : (
          <CommodityOpened
            commodity={commodity}
            price={read.status === 'ok' ? read.prices[commodity.name] : undefined}
            monthly={monthly}
            {...exposed(commodity.name, data.signals)}
            scanUnread={data.unavailable === true}
          />
        )}
      </div>
    </AppShell>
  );
}
