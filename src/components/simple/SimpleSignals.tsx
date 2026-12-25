'use client';

import { Zap } from 'lucide-react';
import type { DashboardData } from '@/types/scanner';
import { DataLabel } from '@/components/phone/DataLabel';
import { hourlyMark } from '@/components/HourlyBarsMark';
import { Notice, TickerRow } from '@/components/ScreenKit';
import { SimpleSection } from '@/components/simple/SimpleSection';
import { companyLine } from '@/lib/home-words';
import { changesSince, setupChanges } from '@/lib/setup-changes';

const ROWS = 3;

/**
 * "Recent setup changes" on Home (home-widgets-extras.html): the names that crossed the strong line since the read
 * before, with their score now and whether they are new to it or left it. Three at most; the arrow opens the radar,
 * where every name's own score change is. A name opens its page.
 */
export function SimpleSignals({ data }: { data: DashboardData }) {
  const demo = data.mode === 'demo';
  const changes = data.unavailable ? [] : setupChanges(data.signals, data.thresholds.alert, demo).slice(0, ROWS);
  const frame = (sub: string | undefined, children: React.ReactNode, label?: React.ReactNode) => (
    <SimpleSection title="Recent setup changes" icon={Zap} group="research" href="/radar" linkLabel="Open radar" sub={sub} label={label} rows={changes.length > 0}>
      {children}
    </SimpleSection>
  );
  if (data.unavailable) return frame(undefined, <Notice kind="trouble" headline="Setup changes are unavailable just now." />);
  const since = changesSince(data.signals);
  if (changes.length === 0) return frame(`No changes ${since.charAt(0).toLowerCase()}${since.slice(1)}`, null);
  const companies = new Map(data.signals.map((signal) => [signal.symbol, signal.companyName]));
  const rows = new Map(data.signals.map((signal) => [signal.symbol, signal]));
  return frame(
    since,
    <ul data-changes>
      {changes.map((change) => (
        <TickerRow
          key={change.symbol}
          symbol={change.symbol}
          company={companyLine(data, change.symbol, companies.get(change.symbol) ?? change.symbol)}
          score={change.score}
          word
          sub={change.kind}
          note={hourlyMark(rows.get(change.symbol))}
          href={`/tickers/${change.symbol}`}
          prefetch={false}
        />
      ))}
    </ul>,
    demo ? <DataLabel kind="sample" phrase="Some changes are examples, not today's" /> : undefined,
  );
}
