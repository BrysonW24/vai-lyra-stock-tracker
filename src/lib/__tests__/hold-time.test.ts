import { describe, expect, it } from 'vitest';
import { HOLD_TIMES, holdTimeOf, withHoldTime } from '@/lib/hold-time';
import { EXPERIENCED_QUESTIONS } from '@/components/onboarding/OperatorProfileForm';

const offered = (key: string) => EXPERIENCED_QUESTIONS.find((question) => question.key === key)!.options.map(({ value }) => value);

describe('how long do you hold', () => {
  it('keeps each answer in values the account already saves, and reads it back as the same answer', () => {
    for (const hold of HOLD_TIMES) {
      const kept = withHoldTime({ riskComfort: 'balanced' }, hold);
      expect(offered('investingStyle')).toContain(kept.investingStyle);
      if (kept.preferredTimeframe) expect(offered('preferredTimeframe')).toContain(kept.preferredTimeframe);
      expect(kept.riskComfort).toBe('balanced');
      expect(holdTimeOf(kept)).toBe(hold);
    }
  });

  it('shows no picture for an older answer that none of them stands for', () => {
    expect(holdTimeOf({ investingStyle: 'swing_trader', preferredTimeframe: 'weekly' })).toBeNull();
    expect(holdTimeOf({ investingStyle: 'mixed', preferredTimeframe: 'daily' })).toBeNull();
    expect(holdTimeOf({})).toBeNull();
    expect(holdTimeOf(null)).toBeNull();
  });

  it('leaves a saved answer exactly as it is when the same picture is tapped again', () => {
    const saved = { investingStyle: 'long_term', preferredTimeframe: 'long_term', riskComfort: 'aggressive' } as const;
    expect(withHoldTime(saved, 'years')).toBe(saved);
  });

  it('reads Not sure yet back as itself, whatever time frame the account still holds', () => {
    // The account keeps an answer it is not sent, so an older time frame can never be cleared from here.
    const kept = withHoldTime({ investingStyle: 'swing_trader', preferredTimeframe: 'intraday' }, 'unsure');
    expect(kept).toEqual({ investingStyle: 'learning', preferredTimeframe: 'intraday' });
    expect(holdTimeOf(kept)).toBe('unsure');
  });

  it('Not sure yet after a picture takes back the time frame that picture gave', () => {
    for (const hold of ['years', 'months', 'days'] as const) {
      const said = withHoldTime({ riskComfort: 'balanced' }, hold);
      expect(withHoldTime(said, 'unsure'), hold).toEqual({ riskComfort: 'balanced', investingStyle: 'learning' });
    }
  });
});
