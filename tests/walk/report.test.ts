import { describe, expect, it } from 'vitest';
import { missingPages, reportOf } from './report.mjs';

const page = (as: string, width: string, more = {}) => ({
  as, width, page: '/radar', pressed: ['button "Filters"'], followed: ['/tickers/NVDA'], asked: ['/tickers/AMD', '/tickers/MU'], elsewhere: 2, alike: { 'button "More"': 5 },
  skipped: [{ control: 'button "Sign out"', why: 'signs out' }], samples: [] as string[], stopped: ['POST /api/chat'], faults: [], seconds: 3, ...more,
});
const fault = { what: 'not found', path: ['/radar', 'Old | link'], detail: '/old is not found' };

describe('the report', () => {
  it('counts what was opened, pressed, followed and left alone, for each reader and width', () => {
    const text = reportOf([page('look around', 'phone'), page('look around', 'phone', { page: '/', sentTo: '/welcome', pressed: [], skipped: [] })]);
    expect(text).toContain('| look around, phone | 2 | 1 | 1 | 2 | 4 | 1 | 0 |');
    expect(text).toContain('## Faults: 0');
  });

  it('prints every control that was not pressed, with the reason and the page', () => {
    expect(reportOf([page('signed in', 'laptop')])).toMatch(/signs out: 1<\/summary>\s+- button "Sign out" on \/radar/);
  });

  it('prints every write that was asked for and stopped', () => {
    expect(reportOf([page('signed in', 'laptop')])).toContain('- POST /api/chat from /radar');
  });

  it('lists the sample buttons once each, with their count', () => {
    const sample = { page: '/visual-library', samples: ['Undo', 'Skip'] };
    const text = reportOf([page('look around', 'phone', sample), page('signed in', 'phone', sample)]);
    expect(text).toContain('wired to nothing on purpose: 2');
    expect(text).toContain('- Skip on /visual-library\n- Undo on /visual-library');
  });

  it('says which part did not visit every page', () => {
    const pages = [page('look around', 'phone'), page('look around', 'phone', { page: '/' }), page('signed in', 'phone')];
    expect(missingPages(pages, 2)).toEqual(['signed in, phone: 1 of 2 pages were visited']);
    expect(missingPages(pages, 1)).toEqual([]);
  });

  it('names a fault once with the path taken and who met it', () => {
    const text = reportOf([page('look around', 'phone', { faults: [fault] }), page('signed in', 'phone', { faults: [fault] }), page('signed in', 'laptop')]);
    expect(text).toContain('## Faults: 1');
    expect(text).toContain('| not found | /old is not found | /radar > Old \\| link | look around, phone; signed in, phone |');
  });
});
