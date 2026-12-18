import { ChangesView } from '@/components/account/ChangesView';
import { demoDashboardData } from '@/lib/demo-data';
import { companyLine, knownGroupName } from '@/lib/group-names';

export const metadata = { title: 'Changes Lyra made' };

/** Each listed name's company and group from the catalogue the app ships, for a row's second line. */
function listedNames(): Record<string, string> {
  const names: Record<string, string> = {};
  for (const { symbol, companyName, category } of demoDashboardData.tickers) {
    const line = companyLine(companyName && companyName !== symbol ? companyName : null, knownGroupName(category));
    if (line) names[symbol] = line;
  }
  return names;
}

export default function ChangesPage() {
  return <ChangesView names={listedNames()} />;
}
