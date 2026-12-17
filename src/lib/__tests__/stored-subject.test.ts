import { describe, expect, it } from 'vitest';
import { subjectWords } from '@/lib/stored-subject';

describe('a stored subject in words', () => {
  it('reads kind:name:region as a name with its kind and region', () => {
    expect(subjectWords('theme:semiconductors:us')).toBe('Semiconductors (theme, US)');
    expect(subjectWords('theme:cloud-software:au')).toBe('Cloud software (theme, AU)');
    expect(subjectWords('ticker:nvda')).toBe('NVDA (name)');
  });
  it('leaves anything it does not recognise exactly as stored', () => {
    expect(subjectWords('Nasdaq 100')).toBe('Nasdaq 100');
    expect(subjectWords('mystery:a:b:c')).toBe('mystery:a:b:c');
    expect(subjectWords(null)).toBe('-');
  });
});
