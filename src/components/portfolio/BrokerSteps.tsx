import { OpeningRow } from '@/components/ScreenKitForms';
import type { LogoBroker } from '@/lib/ticker-logos';

/** Where each broker keeps the file the import reads, from the brokers' own help pages and public export guides. */
export const BROKER_STEPS: { id: LogoBroker; broker: string; steps: string[] }[] = [
  {
    id: 'commsec',
    broker: 'CommSec',
    steps: [
      'Open Trade, Manage Orders, then Confirmations',
      'Tick Buy and Sell, and set From to before your first trade',
      'Press Search, then Download CSV',
    ],
  },
  {
    id: 'stake',
    broker: 'Stake',
    steps: [
      'On the Stake website, open your profile, Tax & reporting, then Financial year reports',
      'Beside Investment activity, choose XLSX for every year you traded',
      'Choose all of those files here together',
    ],
  },
  {
    id: 'ibkr',
    broker: 'Interactive Brokers',
    steps: [
      'In Client Portal, open Performance & Reports, then Statements',
      'Choose Activity, set a period of up to 365 days and download it as CSV',
      'If you have held shares for longer, download the earlier years too and choose them all together',
    ],
  },
];

export function BrokerSteps() {
  return (
    <section aria-label="How to get your file">
      <h3 className="text-sub font-semibold text-ink">How to get your file</h3>
      <ul>
        {BROKER_STEPS.map(({ id, broker, steps }) => (
          <OpeningRow key={broker} name={broker} broker={id} openGroup="broker-steps">
            <ol className="list-decimal space-y-1 pl-5">
              {steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </OpeningRow>
        ))}
      </ul>
    </section>
  );
}
