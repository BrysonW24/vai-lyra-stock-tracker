import { GroupLabel } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { THRESHOLDS } from '@/lib/economy/read';

const CARD = 'terminal-panel space-y-[12px] rounded-panel p-[16px] text-sub leading-relaxed text-ink-2';

/** The four things the figures are often read as saying and do not, each led by its plain rule. */
const READING: { lead: string; lines: string[] }[] = [
  {
    lead: 'Bigger is not the same as better off.',
    lines: [
      'GDP measures everything the country produces.',
      'It can grow just because there are more people.',
      'Output per person is the share each of us gets, and real income per person is closer still to what we can actually afford.',
    ],
  },
  {
    lead: 'More output is not the same as more productive.',
    lines: [
      'Productivity is output per hour worked.',
      'Output can rise because more hours are worked while each hour produces no more than before.',
      'Over time, productivity is what lets wages rise without prices rising with them.',
    ],
  },
  {
    lead: 'Falling inflation still means rising prices.',
    lines: [
      'Inflation easing from 4% to 3% means prices are still going up - just more slowly.',
      'Real wages compare pay rises with price rises over the same year.',
    ],
  },
  {
    lead: 'Government spending is not good or bad on its own.',
    lines: [
      'Lyra shows how much public and private demand added to growth.',
      'It cannot show whether the spending was worthwhile, how it was paid for, or whether it pushed private activity out.',
    ],
  },
];

/**
 * How to read Australia's economy figures, and the rules behind each verdict: the two explanations
 * that sat under the tiles, behind the page's source line as explore-economy.html puts them
 * ("How to read these"). The words are unchanged, one sentence to a line.
 */
export function EconomyReading() {
  return (
    <div className="mx-auto max-w-2xl space-y-[12px] pb-28 xl:pb-6">
      <PageHeader title="How to read these figures" sub="Australia's economy · ABS and RBA" backHref="/economy" />
      <GroupLabel>How to read these numbers</GroupLabel>
      <div className={CARD}>
        {READING.map(({ lead, lines }) => (
          <p key={lead}><Sentences headline={lead} lines={lines} headlineClassName="text-ink" /></p>
        ))}
      </div>
      <GroupLabel>The rules Lyra reads by</GroupLabel>
      <div className={CARD}>
        <p>
          <Sentences
            plain
            headline="Each verdict comes from fixed rules over the published figures."
            lines={['The same figures always give the same read.']}
          />
        </p>
        <ul className="list-disc space-y-[4px] pl-[16px]">
          <li>
            Growth reads healthy at {THRESHOLDS.gdpAnnualSolid}% or more a year in total and {THRESHOLDS.perPersonAnnualSolid}% or
            more per person, and under pressure if either total output or output per person shrinks.
          </li>
          <li>
            <Sentences
              plain
              headline="Living standards weigh real income per person, real wages and output per hour."
              lines={[
                `Real wages within ${THRESHOLDS.realWageFlatBand} points of zero count as flat.`,
                `Output per hour counts as a gain at ${THRESHOLDS.productivitySolid}% a year or more, and as a loss below zero.`,
              ]}
            />
          </li>
          <li>
            Jobs read weak at {THRESHOLDS.unemploymentWeak}% unemployment, or when the three-month average climbs{' '}
            {THRESHOLDS.unemploymentRiseWarning} points above the recent low, and healthy below{' '}
            {THRESHOLDS.unemploymentHealthy}% when it is not rising.
          </li>
          <li>
            Inflation is judged on the trimmed mean against the RBA&apos;s {THRESHOLDS.targetLow}-{THRESHOLDS.targetHigh}% target
            band.
          </li>
        </ul>
        <p>
          <Sentences
            plain
            headline="Figures are fetched from the ABS Data API and the RBA's statistical tables and refreshed every few hours."
            lines={['Research context, not financial advice.', 'Lyra does not forecast the economy or RBA decisions.']}
          />
        </p>
      </div>
    </div>
  );
}
