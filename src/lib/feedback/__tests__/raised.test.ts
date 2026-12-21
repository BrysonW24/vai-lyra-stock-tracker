// @vitest-environment jsdom
/** "Your feedback": a row is ours before it is a link, and no state is shown that GitHub did not give. */
import { beforeEach, describe, expect, it } from 'vitest';
import { RAISED_KEY, deviceRaised, keepOnDevice } from '../device';
import { RAISED_LIMIT, asRaised, issueNumbers, joinRaised, withStates, type RaisedIssue } from '../raised';

const raised = (number: number, at = `2026-12-${String(number).padStart(2, '0')}T04:00:00Z`): RaisedIssue => ({
  number, url: `https://github.com/owner/repo/issues/${number}`, kind: 'idea', title: `Idea ${number}`, at,
});

describe('a kept row', () => {
  it('is read back as it was kept', () => {
    expect(asRaised(raised(12))).toEqual(raised(12));
  });

  it.each([
    ['a link that is not a GitHub issue', { url: 'https://example.com/issues/12' }],
    ['a script', { url: 'javascript:alert(1)//github.com/owner/repo/issues/12' }],
    ['a link to another number', { url: 'https://github.com/owner/repo/issues/13' }],
    ['a kind Lyra does not have', { kind: 'praise' }],
    ['no words', { title: '' }],
    ['no time', { at: 'yesterday' }],
  ])('is dropped when it holds %s', (_what, change) => {
    expect(asRaised({ ...raised(12), ...change })).toBeNull();
  });
});

describe('the state of an issue', () => {
  const state = (read: Parameters<typeof withStates>[1]) => withStates([raised(12)], read)[0]!.state;

  it('is what GitHub said', () => {
    expect(state({ 12: { state: 'open', at: '2026-12-12T04:00:00Z' } })).toBe('open');
    expect(state({ 12: { state: 'closed', at: '2026-12-12T04:00:00.000Z' } })).toBe('closed');
    expect(state({ 12: { state: 'missing', at: null } })).toBe('missing');
  });

  it('is not known when GitHub was not read', () => {
    expect(state({})).toBe('unread');
  });

  it('is not taken from the same number in another repository', () => {
    expect(state({ 12: { state: 'closed', at: '2024-01-01T00:00:00Z' } })).toBe('unread');
  });
});

describe('the list', () => {
  beforeEach(() => window.localStorage.clear());

  it('joins the account and the device, each issue once, newest first', () => {
    expect(joinRaised([raised(3), raised(1)], [raised(2), raised(3)]).map((issue) => issue.number)).toEqual([3, 2, 1]);
  });

  it('on a device keeps the newest fifty', () => {
    for (let n = 1; n <= RAISED_LIMIT + 2; n += 1) keepOnDevice(raised(n, new Date(Date.UTC(2026, 11, 1, 0, n)).toISOString()));
    const numbers = deviceRaised().map((issue) => issue.number);
    expect(numbers).toHaveLength(RAISED_LIMIT);
    expect([numbers[0], numbers.at(-1)]).toEqual([RAISED_LIMIT + 2, 3]);
  });

  it('reads as empty when what is stored is not a list', () => {
    window.localStorage.setItem(RAISED_KEY, '{"number":1}');
    expect(deviceRaised()).toEqual([]);
    window.localStorage.setItem(RAISED_KEY, 'not json');
    expect(deviceRaised()).toEqual([]);
  });

  it('asks GitHub for whole numbers only, each once', () => {
    expect(issueNumbers(['12', 12, '', 'abc', '-1', '1.5', 'i1:issue(number:1){body}', 7])).toEqual([12, 7]);
  });
});
