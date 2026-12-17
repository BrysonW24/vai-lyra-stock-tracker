'use client';

import { Zap } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import { DataLabel } from '@/components/phone/DataLabel';
import { Notice, TickerRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { companyLine } from '@/lib/home-words';
import { changeText } from '@/lib/score-words';

const ROWS = 3;

/**
 * "Recent setup changes" on Home (home-widgets-extras.html): the names whose score moved most at the last scan, with
 * the change in words. Three at most; the arrow opens the radar for the rest. A name opens its page.
 */
export function SimpleSignals({ data }: { data: DashboardData }) {
  const frame = (sub: string | undefined, children: React.ReactNode, label?: React.ReactNode) => (
    <SimpleSection title="Recent setup changes" icon={Zap} group="research" href="/radar" linkLabel="Open radar" sub={sub} label={label} rows={!data.unavailable && data.signalChanges.length > 0}>
      {children}
    </SimpleSection>
  );
  if (data.unavailable) return frame(undefined, <Notice kind="trouble" headline="Setup changes are unavailable just now." />);
  const changes = data.signalChanges.slice(0, ROWS);
  if (changes.length === 0) return frame('No changes since the last scan', null);
  const companies = new Map(data.signals.map((signal) => [signal.symbol, signal.companyName]));
  return frame(
    undefined,
    <ul data-changes>
      {changes.map((change) => (
        <TickerRow
          key={change.symbol}
          symbol={change.symbol}
          company={companyLine(data, change.symbol, companies.get(change.symbol) ?? change.symbol)}
          value={`${changeText(change.change)} points`}
          tone={change.status === 'improving' ? 'up' : change.status === 'weakening' ? 'down' : 'flat'}
          sub={change.label}
          href={`/tickers/${change.symbol}`}
          prefetch={false}
        />
      ))}
    </ul>,
    data.mode === 'demo' ? <DataLabel kind="sample" phrase="Some changes are examples, not today's" /> : undefined,
  );
}
