import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judge, tryAcquire, release, commandFor, heartbeat, DEFAULT_LOCK_DIR, DEFAULT_STALE_MS } from '../test-slot.mjs';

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

  it('a run past the stale time keeps its slot while it beats, and loses it when the beat stops', () => {
    const lock = lockPath();
    expect(tryAcquire(lock, {}, { now: 1000 }).acquired).toBe(true);
    heartbeat(lock); // beat is "now" in real time
    const later = Date.now() + 60 * 60 * 1000;
    expect(tryAcquire(lock, {}, { now: later, alive: () => true, staleMs: 2 * 60 * 60 * 1000 }).acquired).toBe(false);
    expect(tryAcquire(lock, {}, { now: later, alive: () => true }).acquired).toBe(true); // beat is an hour old: stale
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

  it('runs vitest capped at 2 workers by default, or any command after --cmd', () => {
    expect(commandFor(['src/lib'])).toEqual({ file: 'npx', args: ['vitest', 'run', '--maxWorkers=2', 'src/lib'] });
    expect(commandFor(['--cmd', 'npx', 'tsc', '--noEmit'])).toEqual({ file: 'npx', args: ['tsc', '--noEmit'] });
    expect(() => commandFor(['--cmd'])).toThrow();
  });
});
