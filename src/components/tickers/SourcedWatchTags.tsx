import { WatchTags } from '@/components/tickers/WhyOneToWatch';
import { readNew } from '@/components/tickers/read-new';
import { sourcedWatchReasons } from '@/components/tickers/what-is-new';
import type { WatchReason } from '@/lib/watch-reasons';

/** The reasons with a contract and an insider's purchase put first, once the stored read is back. */
export async function SourcedWatchTags({ symbol, scan }: { symbol: string; scan: readonly WatchReason[] }) {
  return <WatchTags scan={scan} sourced={sourcedWatchReasons(await readNew(symbol))} />;
}
