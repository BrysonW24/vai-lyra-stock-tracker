import { describe, it, expect } from 'vitest';
import { summarise, checkResult, EXPECTED_JOBS } from '../pr-ready.mjs';

const run = (name, conclusion = 'SUCCESS', status = 'COMPLETED') => ({ __typename: 'CheckRun', name, status, conclusion });
const allGreen = () => EXPECTED_JOBS.map((n) => run(n));
const view = (over = {}) => ({ number: 309, state: 'OPEN', mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', headRefOid: 'a'.repeat(40), statusCheckRollup: allGreen(), ...over });

describe('pr-ready', () => {
  it('is green only when open, mergeable and every expected job passed', () => {
    const r = summarise(view());
    expect(r.ok).toBe(true);
    expect(r.line).toContain('=> GREEN');
    expect(r.line).toContain('head=' + 'a'.repeat(40));
  });

  it('a conflicting pull request with no checks is NOT ready, and says why (the misread that started this)', () => {
    const r = summarise(view({ mergeable: 'CONFLICTING', mergeStateStatus: 'DIRTY', statusCheckRollup: [] }));
    expect(r.ok).toBe(false);
    expect(r.problems).toEqual(expect.arrayContaining(['conflicts with main, so CI did not run', 'no checks at all']));
    expect(r.line).toContain('NOT READY');
  });

  it('a red job is NOT ready and is named', () => {
    const rollup = allGreen().map((c) => (c.name === 'frontend' ? run('frontend', 'FAILURE') : c));
    const r = summarise(view({ statusCheckRollup: rollup }));
    expect(r.ok).toBe(false);
    expect(r.line).toContain('frontend=fail');
    expect(r.problems).toContain('job frontend failed');
  });

  it('a missing expected job is NOT ready - absence is not a pass', () => {
    const r = summarise(view({ statusCheckRollup: allGreen().filter((c) => c.name !== 'worker') }));
    expect(r.ok).toBe(false);
    expect(r.problems).toContain('job worker is missing');
  });

  it('a job still running is NOT ready', () => {
    const rollup = allGreen().map((c) => (c.name === 'e2e' ? run('e2e', null, 'IN_PROGRESS') : c));
    const r = summarise(view({ statusCheckRollup: rollup }));
    expect(r.ok).toBe(false);
    expect(r.problems).toContain('job e2e has not finished');
  });

  it('a skipped job (the notify job) does not block, and a rerun supersedes the earlier result', () => {
    const rollup = [run('frontend', 'FAILURE'), ...allGreen(), run('notify', 'SKIPPED')];
    const r = summarise(view({ statusCheckRollup: rollup }));
    expect(r.ok).toBe(true);
    expect(r.line).toContain('notify=skip');
  });

  it('an unknown mergeable state, or a closed pull request, is NOT ready', () => {
    expect(summarise(view({ mergeable: 'UNKNOWN' })).ok).toBe(false);
    expect(summarise(view({ state: 'MERGED' })).ok).toBe(false);
  });

  it('--sha refuses a head that moved since the caller looked', () => {
    expect(summarise(view(), { sha: 'a'.repeat(40) }).ok).toBe(true);
    const r = summarise(view(), { sha: 'b'.repeat(40) });
    expect(r.ok).toBe(false);
    expect(r.problems[0]).toContain('not the bbbbbbbb being vouched for');
  });

  it('reads a status context as well as a check run', () => {
    expect(checkResult({ __typename: 'StatusContext', context: 'x', state: 'SUCCESS' })).toBe('pass');
    expect(checkResult({ __typename: 'StatusContext', context: 'x', state: 'FAILURE' })).toBe('fail');
    expect(checkResult({ __typename: 'StatusContext', context: 'x', state: 'PENDING' })).toBe('pending');
  });
});
