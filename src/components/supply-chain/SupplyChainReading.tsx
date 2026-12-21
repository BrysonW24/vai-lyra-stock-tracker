import { Action, GroupLabel, SourceLine } from '@/components/ScreenKit';
import { PageHeader } from '@/components/ScreenKitForms';
import { Sentences } from '@/components/Sentences';
import { RESEARCH_AS_OF } from '@/lib/research-as-of';
import { plainThemeName } from '@/lib/small-caps-view';
import type { Theme } from '@/lib/world-radar';
import { chainHref } from './chain';

const CARD = 'terminal-panel space-y-[12px] rounded-panel p-[16px] text-sub leading-relaxed text-ink-2';

/** What each word on the chain means, each led by its plain rule. */
const READING: { lead: string; lines: string[] }[] = [
  {
    lead: 'Each chain runs from demand down to the bottleneck.',
    lines: [
      'Demand is the end market that pulls the whole chain.',
      'Tier 1 is the end of the chain nearest demand.',
      'Each tier below it feeds the one above.',
      'The deepest tiers are the inputs that are hardest to replace.',
    ],
  },
  {
    lead: 'Tightness is how hard a link is to replace or to grow, out of 100.',
    lines: [`Each was set by hand in ${RESEARCH_AS_OF}, from written research.`, 'The tightest link in a chain has its bar in amber, and so does any link tied with it.'],
  },
  {
    lead: 'Each company is marked by how it is exposed.',
    lines: [
      'Direct: the theme is its core business.',
      'Supplier: it supplies the direct players, one step removed.',
      'Second-order: it gains indirectly, the loosest tie to the theme.',
      "A company from another theme's research is marked for that theme, and the theme is named.",
    ],
  },
];

/**
 * How to read a supply chain, and the theme's thesis: what sat in the page's terms drawer and its
 * thesis fold, behind the source line's How it works as explore-supply-chain.html puts them.
 */
export function SupplyChainReading({ theme }: { theme: Theme }) {
  return (
    <div className="mx-auto max-w-2xl space-y-[12px] pb-28 xl:pb-6">
      <PageHeader title="How to read the chain" sub={`${plainThemeName(theme.name)} · written research`} backFallback={chainHref(theme.slug)} />
      <GroupLabel>What the words mean</GroupLabel>
      <div className={CARD}>
        {READING.map(({ lead, lines }) => (
          <p key={lead}>
            <Sentences headline={lead} lines={lines} headlineClassName="text-ink" />
          </p>
        ))}
      </div>
      <GroupLabel>The thesis</GroupLabel>
      <div className={CARD}>
        <p>
          <Sentences plain headline={theme.thesis} lines={['Lyra shows where the bottlenecks and exposures sit.', 'It never tells you to buy or sell.']} />
        </p>
      </div>
      <Action quiet wide href={`/themes/${theme.slug}`}>{`Open ${plainThemeName(theme.name)}`}</Action>
      <SourceLine words="Written research, not a live feed" />
    </div>
  );
}
