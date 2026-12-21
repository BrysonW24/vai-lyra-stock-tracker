import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { FILE_CAP_MS, SUITE_CAP_MS, CMD_CAP_MS, namesOnlyTestFiles, enqueue, dequeue, queuePosition, takeTurn, QUEUE_STALE_MS, judge, recordGroup, tryAcquire, release, commandFor, heartbeat, DEFAULT_LOCK_DIR, DEFAULT_STALE_MS, CONFIRM_MIN_MS, CONFIRM_MAX_MS } from '../test-slot.mjs';

const dirs = [];
const lockPath = () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'slot-test-'));
  dirs.push(base);
  return path.join(base, 'lock');
};
const seed = (lock, info) => {
  fs.mkdirSync(lock);
  fs.writeFileSync(path.join(lock, 'info.json'), JSON.stringify(info));
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('test-slot', () => {
  it('lives under the user home, not the (possibly per-sandbox) temp dir', () => {
    expect(DEFAULT_LOCK_DIR.startsWith(os.homedir())).toBe(true);
  });

  it('judges by the heartbeat: live+beating busy, dead owner dead, silent holder stale, unreadable dead', () => {
    const now = 1_000_000_000;
    expect(judge({ pid: 5, startedAt: now - 3_600_000 }, now - 1000, now, () => true)).toBe('busy'); // long run, still beating
    expect(judge({ pid: 5, startedAt: now - 1000 }, now - 1000, now, () => false)).toBe('dead-owner');
    expect(judge({ pid: 5, startedAt: now - 1000 }, now - DEFAULT_STALE_MS - 1, now, () => true)).toBe('stale');
    expect(judge(null, null, now, () => true)).toBe('dead-owner');
  });

  it('takes a free slot, refuses a second taker while the first is alive, and frees on release', () => {
    const lock = lockPath();
    expect(tryAcquire(lock, { cwd: 'a' }).acquired).toBe(true);
    const second = tryAcquire(lock, { cwd: 'b' });
    expect(second.acquired).toBe(false);
    expect(second.holder.cwd).toBe('a');
    expect(release(lock)).toBe(true);
    expect(tryAcquire(lock, { cwd: 'b' }).acquired).toBe(true);
  });

  it('a dead holder cannot hold the slot for ever', () => {
    const lock = lockPath();
    seed(lock, { pid: 999999, startedAt: Date.now() });
    expect(tryAcquire(lock, {}, { alive: (p) => p !== 999999 }).acquired).toBe(true);
  });

  it('waits for an orphaned command group before recovering its slot', () => {
    const lock = lockPath();
    const wrapper = 999999;
    const group = 999998;
    const now = Date.now();
    seed(lock, { pid: wrapper, groupPid: group, startedAt: now });
    const alive = (pid) => pid !== wrapper;

    expect(tryAcquire(lock, {}, { alive, groupAlive: (pid) => pid === group }).acquired).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(lock, 'info.json'), 'utf8')).pid).toBe(wrapper);
    expect(tryAcquire(lock, {}, { alive, groupAlive: () => false }).acquired).toBe(true);
  });

  it('records a command group only for the current owner', () => {
    const lock = lockPath();
    const infoPath = path.join(lock, 'info.json');
    seed(lock, { pid: process.pid + 1, startedAt: 1 });
    recordGroup(lock, 123);
    expect(JSON.parse(fs.readFileSync(infoPath, 'utf8'))).not.toHaveProperty('groupPid');

    fs.writeFileSync(infoPath, JSON.stringify({ pid: process.pid, startedAt: 1, cwd: 'lane' }));
    recordGroup(lock, 123);
    expect(JSON.parse(fs.readFileSync(infoPath, 'utf8'))).toEqual({ pid: process.pid, startedAt: 1, cwd: 'lane', groupPid: 123 });
  });

  it('a run past the stale time keeps its slot while it beats; a silent one is cleared only on a second look', () => {
    const lock = lockPath();
    expect(tryAcquire(lock, {}, { now: 1000 }).acquired).toBe(true);
    heartbeat(lock);
    const later = Date.now() + 60 * 60 * 1000;
    const seen = new Map();
    const live = { alive: () => true, seen };
    expect(tryAcquire(lock, {}, { ...live, now: later, staleMs: 2 * 60 * 60 * 1000 }).acquired).toBe(false); // still beating
    expect(tryAcquire(lock, {}, { ...live, now: later }).acquired).toBe(false); // silent: first look only notes it
    expect(tryAcquire(lock, {}, { ...live, now: later + CONFIRM_MIN_MS }).acquired).toBe(true); // second look: cleared
  });

  it('a silent holder is cleared by a run that looks every 3 seconds, as a waiting run does', () => {
    const lock = lockPath();
    tryAcquire(lock, {}, { now: 1000 });
    const later = Date.now() + 60 * 60 * 1000;
    const live = { alive: () => true, seen: new Map() };
    const looks = [0, 3000, 6000].map((after) => tryAcquire(lock, {}, { ...live, now: later + after }).acquired);
    expect(looks).toEqual([false, false, true]);
  });

  it('after a sleep (a long gap between looks) the first look no longer counts, so a woken holder keeps its slot', () => {
    const lock = lockPath();
    tryAcquire(lock, {}, { now: 1000 });
    const later = Date.now() + 60 * 60 * 1000;
    const seen = new Map();
    const live = { alive: () => true, seen };
    expect(tryAcquire(lock, {}, { ...live, now: later }).acquired).toBe(false);
    heartbeat(lock); // the holder woke and beat
    expect(tryAcquire(lock, {}, { ...live, now: later + CONFIRM_MAX_MS + 1 }).acquired).toBe(false);
  });

  it('a crashed takeover gate is cleared, and a waiter that judged an old gate cannot remove a newer one', () => {
    const lock = lockPath();
    const gate = `${lock}.takeover`;
    seed(lock, { pid: 999999, startedAt: 1 });
    fs.mkdirSync(gate);
    fs.writeFileSync(path.join(gate, 'owner'), JSON.stringify({ pid: 999998, at: 1, n: 1 })); // crashed owner
    const alive = (p) => p !== 999999 && p !== 999998;
    // One call clears the crashed gate, then the dead holder, and takes the slot.
    expect(tryAcquire(lock, { cwd: 'X' }, { alive }).acquired).toBe(true);
    expect(fs.existsSync(gate)).toBe(false);

    // A fresh live gate (another waiter inside) is left alone.
    release(lock);
    seed(lock, { pid: 999999, startedAt: 1 });
    fs.mkdirSync(gate);
    fs.writeFileSync(path.join(gate, 'owner'), JSON.stringify({ pid: process.pid, at: Date.now(), n: 2 }));
    expect(tryAcquire(lock, {}, { alive }).acquired).toBe(false);
    expect(fs.existsSync(gate)).toBe(true);
  });

  it('two takers that saw the same dead holder cannot both get the slot', () => {
    const lock = lockPath();
    seed(lock, { pid: 999999, startedAt: 1 });
    const alive = (p) => p !== 999999;
    let a;
    // B has judged the dead holder; before B clears it, A clears it and takes the slot.
    const b = tryAcquire(lock, { cwd: 'B' }, { alive, beforeClear: () => { a = tryAcquire(lock, { cwd: 'A' }, { alive }); } });
    expect(a.acquired).toBe(true);
    expect(b.acquired).toBe(false);
    expect(JSON.parse(fs.readFileSync(path.join(lock, 'info.json'), 'utf8')).cwd).toBe('A'); // A's lock survived B
  });

  it('does not release a slot it does not own', () => {
    const lock = lockPath();
    seed(lock, { pid: process.pid + 1, startedAt: Date.now() });
    expect(release(lock)).toBe(false);
    expect(fs.existsSync(lock)).toBe(true);
  });

  it('runs vitest capped at 2 workers with TZ=UTC set, or any command after --cmd as typed', () => {
    expect(commandFor(['src/lib'])).toEqual({ file: 'npx', args: ['vitest', 'run', '--maxWorkers=2', 'src/lib'], env: { TZ: 'UTC' }, maxMs: SUITE_CAP_MS });
    expect(commandFor(['--cmd', 'npx', 'tsc', '--noEmit'])).toEqual({ file: 'npx', args: ['tsc', '--noEmit'], env: {}, maxMs: CMD_CAP_MS });
    expect(() => commandFor(['--cmd'])).toThrow();
  });

  it('caps by kind: 5 min for named test files, 15 for a directory or the suite, 30 for --cmd; typed overrides, 0 lifts', () => {
    expect([FILE_CAP_MS, SUITE_CAP_MS, CMD_CAP_MS]).toEqual([5 * 60_000, 15 * 60_000, 30 * 60_000]);
    expect(commandFor(['src/lib/__tests__/a.test.ts']).maxMs).toBe(FILE_CAP_MS);
    expect(commandFor(['a.test.ts', 'b.test.tsx', '-t', 'some name']).maxMs).toBe(FILE_CAP_MS);
    expect(commandFor(['src/lib']).maxMs).toBe(SUITE_CAP_MS);
    expect(commandFor(['a.test.ts', 'src/lib']).maxMs).toBe(SUITE_CAP_MS);
    expect(commandFor([]).maxMs).toBe(SUITE_CAP_MS);
    expect(commandFor(['--cmd', 'npx', 'tsc']).maxMs).toBe(CMD_CAP_MS);
    expect(commandFor(['--max-minutes', '20', 'a.test.ts']).maxMs).toBe(20 * 60_000);
    expect(commandFor(['--max-minutes', '0', 'src/lib']).maxMs).toBeNull();
    expect(commandFor(['--max-minutes', '0', '--cmd', 'x']).maxMs).toBeNull();
    expect(namesOnlyTestFiles(['--reporter', 'dot', 'a.spec.ts'])).toBe(true);
  });

  it('a waiter knows its place among live waiters, and dead waiters do not count', () => {
    const lock = lockPath();
    const first = enqueue(lock, { cwd: 'a' });
    const dead = path.join(`${lock}.queue`, '000000000000001-999999.json');
    fs.writeFileSync(dead, '{}');
    expect(queuePosition(first, (p) => p !== 999999)).toEqual({ position: 1, total: 1 });
    expect(fs.existsSync(dead)).toBe(false);
    dequeue(first);
    expect(fs.existsSync(first)).toBe(false);
  });

  describe('waiting runs are served in the order they came', () => {
    /** Two waiters in line, the first having come first. A waiter is its file: the name holds its arrival and its process. */
    const twoInLine = () => {
      const lock = lockPath();
      fs.mkdirSync(`${lock}.queue`);
      const [first, second] = ['000000000000001-111.json', '000000000000002-222.json'].map((name) => {
        const file = path.join(`${lock}.queue`, name);
        fs.writeFileSync(file, '{}');
        return file;
      });
      return { lock, first, second };
    };
    const alive = () => true;

    it('the second cannot take a free slot while the first waits, and takes it once the first has had its turn', () => {
      const { lock, first, second } = twoInLine();
      expect(takeTurn(lock, second, {}, { alive })).toMatchObject({ acquired: false, reason: 'queued', position: 2, total: 2 });
      expect(fs.existsSync(lock)).toBe(false); // free, and left for the first
      expect(takeTurn(lock, first, { cwd: 'first' }, { alive })).toMatchObject({ acquired: true, position: 1 });
      dequeue(first);
      expect(takeTurn(lock, second, {}, { alive })).toMatchObject({ acquired: false, reason: 'busy', position: 1, holder: { cwd: 'first' } });
      release(lock);
      expect(takeTurn(lock, second, {}, { alive }).acquired).toBe(true);
    });

    it('a first waiter whose process is gone drops out, and the second takes the slot', () => {
      const { lock, first, second } = twoInLine();
      expect(takeTurn(lock, second, {}, { alive: (pid) => pid !== 111 })).toMatchObject({ acquired: true, position: 1, total: 1 });
      expect(fs.existsSync(first)).toBe(false);
    });

    it('so does one that has stopped looking while its process number is still in use, and it has its place back if it looks again', () => {
      const { lock, first, second } = twoInLine();
      const now = Date.now();
      const silent = new Date(now - QUEUE_STALE_MS - 1000);
      fs.utimesSync(first, silent, silent);
      expect(takeTurn(lock, second, {}, { alive, now })).toMatchObject({ acquired: true, position: 1, total: 1 });
      release(lock);
      expect(takeTurn(lock, first, {}, { alive, now })).toMatchObject({ acquired: true, position: 1 });
      release(lock);
      expect(takeTurn(lock, second, {}, { alive, now })).toMatchObject({ acquired: false, position: 2 });
    });

    it('a waiter whose file was cleared away keeps its place', () => {
      const { lock, first, second } = twoInLine();
      fs.rmSync(`${lock}.queue`, { recursive: true });
      expect(takeTurn(lock, second, {}, { alive }).acquired).toBe(true);
      release(lock);
      takeTurn(lock, first, {}, { alive });
      release(lock);
      expect(takeTurn(lock, second, {}, { alive })).toMatchObject({ acquired: false, position: 2 });
    });
  });

  it('--max-minutes belongs to the slot before --cmd and to the command after it', () => {
    expect(commandFor(['--max-minutes', '10', '--cmd', 'npm', 'run', 'dev']).maxMs).toBe(600_000);
    expect(commandFor(['--cmd', 'node', 'x.js', '--max-minutes', '10'])).toMatchObject({ args: ['x.js', '--max-minutes', '10'], maxMs: CMD_CAP_MS });
    expect(() => commandFor(['--max-minutes', 'abc', '--cmd', 'x'])).toThrow();
    expect(() => commandFor(['--max-minutes', '--cmd', 'x'])).toThrow();
  });
});
