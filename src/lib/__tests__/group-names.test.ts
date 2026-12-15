import { describe, expect, it } from 'vitest';
import { companyLine, groupName, groupsBySymbol, knownGroupName } from '@/lib/group-names';

/** One table of industry groups for every screen (ruling D4, Lyra-comms, 15 Dec): never a guess. */
describe('industry groups', () => {
  it('names a worker group, and writes out any other key for Updates as before', () => {
    expect(groupName('semiconductor')).toBe('Semiconductors');
    expect(groupName('space_tech')).toBe('space tech');
  });

  it('knows a group only when it is one of the worker\'s', () => {
    expect(knownGroupName('ai_infrastructure')).toBe('AI infrastructure');
    for (const unknown of ['Tracked', 'Technology', 'Local watchlist', 'unknown', '', null, undefined]) {
      expect(knownGroupName(unknown)).toBeNull();
    }
  });

  it('maps each listed name to its group, leaving out names with none', () => {
    expect(groupsBySymbol([
      { symbol: 'NVDA', category: 'ai_infrastructure' },
      { symbol: 'BHP.AX', category: 'Tracked' },
      { symbol: 'MSFT', category: null },
    ])).toEqual({ NVDA: 'AI infrastructure' });
  });

  it('writes a row\'s second line as the company, then its group where one is known', () => {
    expect(companyLine('Microsoft', 'Mega-cap platforms')).toBe('Microsoft · Mega-cap platforms');
    expect(companyLine('Advanced Micro Devices', undefined)).toBe('Advanced Micro Devices');
    expect(companyLine(null, null)).toBeUndefined();
  });
});
