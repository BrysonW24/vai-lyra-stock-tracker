import { describe, expect, it } from 'vitest';
import { choose } from './live.mjs';

const commit = (sha: string, version: string, more = {}) => ({ sha, waiting: false, version: () => version, walks: () => true, ...more });

describe('which code is walked', () => {
  it('is the newest commit of the live version with no release note waiting', () => {
    const main = [commit('new', '0.940.0', { waiting: true }), commit('stamped', '0.940.0'), commit('older', '0.940.0')];
    expect(choose(main, '0.940.0')).toMatchObject({ sha: 'stamped', isLive: true });
  });

  it('is the released commit, not what main has moved on to', () => {
    expect(choose([commit('ahead', '0.941.0'), commit('live', '0.940.0')], '0.940.0')).toMatchObject({ sha: 'live', isLive: true });
  });

  it.each([
    ['the live site does not answer', [commit('here', '0.940.0')], null],
    ['the live site answers something else', [commit('here', '0.940.0')], 'soon; rm -rf'],
    ['main has no such version', [commit('here', '0.941.0')], '0.940.0'],
    ['the live version is from before the walk', [commit('here', '0.941.0'), commit('live', '0.940.0', { walks: () => false })], '0.940.0'],
  ])('walks this checkout, and says it is not the live one, when %s', (_name, main, live) => {
    expect(choose(main, live)).toMatchObject({ sha: 'here', isLive: false });
  });
});
