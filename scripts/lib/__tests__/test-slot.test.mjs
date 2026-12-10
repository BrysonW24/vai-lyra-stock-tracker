import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { judge, tryAcquire, release, commandFor, DEFAULT_STALE_MS } from '../test-slot.mjs';

const dirs = [];
const lockPath = () => {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'slot-test-'));
  dirs.push(base);
  return path.join(base, 'lock');
};
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('test-slot', () => {
  it('judges a live recent holder busy, a dead one or an over-long one stale, and unreadable info dead', () => {
    const now = 1_000_000_000;
    expect(judge({ pid: 5, startedAt: now - 1000 }, now, () => true)).toBe('busy');
    expect(judge({ pid: 5, startedAt: now - 1000 }, now, () => false)).toBe('dead-owner');
    expect(judge({ pid: 5, startedAt: now - DEFAULT_STALE_MS - 1 }, now, () => true)).toBe('stale');
    expect(judge(null, now, () => true)).toBe('dead-owner');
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
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'info.json'), JSON.stringify({ pid: 999999, startedAt: Date.now() }));
    expect(tryAcquire(lock, {}, { alive: () => false }).acquired).toBe(true);
  });

  it('a live holder past the stale timeout is cleared', () => {
    const lock = lockPath();
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'info.json'), JSON.stringify({ pid: process.pid, startedAt: 1000 }));
    expect(tryAcquire(lock, {}, { now: 1000 + DEFAULT_STALE_MS + 1, alive: () => true }).acquired).toBe(true);
  });

  it('does not release a slot it does not own', () => {
    const lock = lockPath();
    fs.mkdirSync(lock);
    fs.writeFileSync(path.join(lock, 'info.json'), JSON.stringify({ pid: process.pid + 1, startedAt: Date.now() }));
    expect(release(lock)).toBe(false);
    expect(fs.existsSync(lock)).toBe(true);
  });

  it('runs vitest capped at 2 workers by default, or any command after --cmd', () => {
    expect(commandFor(['src/lib'])).toEqual({ file: 'npx', args: ['vitest', 'run', '--maxWorkers=2', 'src/lib'] });
    expect(commandFor(['--cmd', 'npx', 'tsc', '--noEmit'])).toEqual({ file: 'npx', args: ['tsc', '--noEmit'] });
    expect(() => commandFor(['--cmd'])).toThrow();
  });
});
