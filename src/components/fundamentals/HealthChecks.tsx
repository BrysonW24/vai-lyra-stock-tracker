import { Sentences } from '@/components/Sentences';
import { DEBT_YEARS, HEALTH_TESTED, SHARES_UP_PCT, companyHealth, healthWords, type HealthResult } from '@/lib/sec/health';
import type { AnnualFigures } from '@/lib/sec/parse';

const WORD: Record<HealthResult, string> = { pass: 'Yes', fail: 'No', unknown: 'Not in the filing' };

/** The five checks on one company's accounts, each in words. No colour verdict: a "no" is a fact, not a warning to sell. */
export function HealthChecks({ figures }: { figures: AnnualFigures }) {
  const health = companyHealth(figures);
  return (
    <section aria-label="Company health" className="space-y-1.5 text-sub">
      <h3 className="font-semibold text-ink">{healthWords(health)}</h3>
      <dl className="space-y-1.5">
        {health.checks.map((check) => (
          <div key={check.id} className="flex justify-between gap-2">
            <dt className="text-ink-3">{check.name}</dt>
            <dd className={`shrink-0 text-right ${check.result === 'unknown' ? 'text-ink-3' : 'font-semibold text-ink'}`}>{WORD[check.result]}</dd>
          </div>
        ))}
      </dl>
      <p className="text-xs leading-relaxed text-ink-3">
        <Sentences
          plain
          headline="From its latest annual accounts."
          lines={[
            `Debt counts as covered by its cash and ${DEBT_YEARS} years of spare cash.`,
            `Steady means shares up ${SHARES_UP_PCT}% or less.`,
            "Lyra's score reads only the price, so these never change it.",
            HEALTH_TESTED,
          ]}
        />
      </p>
    </section>
  );
}
