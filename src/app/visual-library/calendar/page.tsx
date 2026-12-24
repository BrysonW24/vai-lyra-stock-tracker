import { AppShell } from '@/components/AppShell';
import { PageHeader } from '@/components/ScreenKitForms';
import { CalendarView } from '@/components/calendar/CalendarView';
import type { CalendarEvent } from '@/lib/calendar';
import { getDashboardData } from '@/lib/data';
import { DEFAULT_DAY_ZONE } from '@/lib/local-day';

export const metadata = { title: 'Visual library: Calendar' };

/**
 * The calendar's own view, drawn with made-up events so a browser can measure it (tests/e2e/calendar-month.e2e.ts).
 * `/calendar` cannot be measured in the browser run: that run has no database, which is Solo, and Solo is told it
 * has no calendar yet. Nothing links here from a reader's screen. Today is fixed, so the month drawn never changes.
 */
const TODAY = '2026-12-14';

// Made-up companies and made-up dates. The Sample mark on the page says so.
const EVENTS: CalendarEvent[] = [
  { id: 'vl-1', date: '2026-12-15', type: 'earnings', ticker: 'ADBX', title: 'ADBX Earnings', importance: 'high' },
  { id: 'vl-2', date: '2026-12-17', type: 'macro', ticker: null, title: 'US interest rate decision', importance: 'high' },
  { id: 'vl-3', date: '2026-12-18', type: 'options_expiry', ticker: null, title: 'Monthly options expiry', importance: 'low' },
  { id: 'vl-4', date: '2026-12-22', type: 'earnings', ticker: 'NWRX', title: 'NWRX Earnings', importance: 'medium' },
  { id: 'vl-5', date: '2026-12-22', type: 'product_launch', ticker: 'KSLX', title: 'KSLX product launch', importance: 'medium' },
  { id: 'vl-6', date: '2027-01-06', type: 'earnings', ticker: 'QTMX', title: 'QTMX Earnings', importance: 'medium' },
];
const NAMES = {
  ADBX: { company: 'Adebrix Robotics' },
  NWRX: { company: 'Northwire Systems' },
  KSLX: { company: 'Kessel Lighting' },
  QTMX: { company: 'Quantum Meridian' },
};

export default async function VisualLibraryCalendarPage() {
  const data = await getDashboardData();
  return (
    <AppShell data={data}>
      <div className="grid min-w-0 grid-cols-1 gap-[12px] pb-28 xl:pb-6">
        <PageHeader title="Calendar" sub="Made-up events, for measuring" backHref="/visual-library" />
        <CalendarView signals={[]} names={NAMES} zone={DEFAULT_DAY_ZONE} events={EVENTS} source="sample" updatedAt={null} todayIso={TODAY} />
      </div>
    </AppShell>
  );
}
