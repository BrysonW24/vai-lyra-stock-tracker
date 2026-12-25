'use client';

import { SIZE_TICKS, type CapTier } from '@/lib/preferences/profile';

/**
 * Which company sizes a person wants to hear about. Optional: nothing ticked means every size. The
 * The market-universe explanation directly below states scan coverage once.
 */
export function InterestChecklist({ value, onChange }: { value: readonly CapTier[]; onChange: (value: CapTier[]) => void }) {
  const toggle = (id: CapTier) => onChange(value.includes(id) ? value.filter((tier) => tier !== id) : [...value, id]);
  return (
    <fieldset className="mb-4 space-y-2">
      <legend className="text-xs font-semibold uppercase tracking-[0.14em] text-ink-3">Company sizes you want to hear about</legend>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {SIZE_TICKS.map((tier) => (
          <label
            key={tier.id}
            className={`flex min-h-[44px] cursor-pointer items-start gap-2 rounded-cell border px-2.5 py-2 ${value.includes(tier.id) ? 'border-accent' : 'border-line'}`}
          >
            <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={value.includes(tier.id)} onChange={() => toggle(tier.id)} />
            <span>
              <span className="block text-[12px] font-medium text-ink">{tier.label}</span>
              <span className="block text-xs leading-snug text-ink-3">{tier.plain}</span>
            </span>
          </label>
        ))}
      </div>
      <p className="text-xs font-medium text-ink-2" role="status">
        {value.length === 0 ? 'None chosen: you hear about every size.' : `${value.length} of ${SIZE_TICKS.length} chosen`}
      </p>
      <p className="text-xs leading-snug text-ink-3">Optional. Your choices narrow the names you hear about; they do not add names to Lyra&apos;s scan.</p>
      <p className="text-xs leading-snug text-ink-3">If a company&apos;s size is not certain, only Penny can match it, and you can still hear about it.</p>
    </fieldset>
  );
}
