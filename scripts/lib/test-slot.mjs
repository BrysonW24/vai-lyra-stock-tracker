/**
 * One machine-wide slot for local test runs. Many lanes share one Mac; several full suites at once
 * (each using every core) pushed the load to 40 and made tests time out. A run takes the slot, others
 * queue behind it. The slot is a directory created atomically (mkdir fails if it exists), holding an
 * info.json with the owner. A dead owner, or one older than the stale timeout, never blocks anyone.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_LOCK_DIR = path.join(os.tmpdir(), 'lyra-suite.lock');
/** A run holding the slot longer than this is treated as dead (a full suite takes about 3-5 minutes). */
export const DEFAULT_STALE_MS = 25 * 60 * 1000;

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM'; // exists, just not ours
  }
}

/** free | dead-owner | stale | busy, from what is in the lock's info (null = unreadable or missing). */
export function judge(info, now, alive = pidAlive, staleMs = DEFAULT_STALE_MS) {
  if (!info || typeof info.pid !== 'number' || typeof info.startedAt !== 'number') return 'dead-owner';
  if (!alive(info.pid)) return 'dead-owner';
  if (now - info.startedAt > staleMs) return 'stale';
  return 'busy';
}

function readInfo(lockDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(lockDir, 'info.json'), 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Try once to take the slot. Returns { acquired: true } or { acquired: false, holder, reason }.
 * A stale or dead holder is cleared and the take retried once.
 */
export function tryAcquire(lockDir = DEFAULT_LOCK_DIR, meta = {}, opts = {}) {
  const now = opts.now ?? Date.now();
  const alive = opts.alive ?? pidAlive;
  const staleMs = opts.staleMs ?? DEFAULT_STALE_MS;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      fs.mkdirSync(lockDir);
      fs.writeFileSync(path.join(lockDir, 'info.json'), JSON.stringify({ pid: process.pid, startedAt: now, ...meta }));
      return { acquired: true };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const holder = readInfo(lockDir);
    const verdict = judge(holder, now, alive, staleMs);
    if (verdict === 'busy') return { acquired: false, holder, reason: 'busy' };
    // A holder that has only just created the directory has not written info.json yet: give it a beat.
    if (holder === null) {
      let age = 0;
      try {
        age = now - fs.statSync(lockDir).mtimeMs;
      } catch {
        /* vanished: retry the mkdir */
      }
      if (age >= 0 && age < 2000) return { acquired: false, holder: null, reason: 'busy' };
    }
    fs.rmSync(lockDir, { recursive: true, force: true });
  }
  return { acquired: false, holder: readInfo(lockDir), reason: 'busy' };
}

/** Release the slot, but only if this process owns it. */
export function release(lockDir = DEFAULT_LOCK_DIR) {
  const holder = readInfo(lockDir);
  if (holder && holder.pid !== process.pid) return false;
  fs.rmSync(lockDir, { recursive: true, force: true });
  return true;
}

/** The command a slot run executes: vitest capped at 2 workers, or any command after --cmd. */
export function commandFor(args) {
  const at = args.indexOf('--cmd');
  if (at >= 0) {
    const rest = args.slice(at + 1);
    if (rest.length === 0) throw new Error('--cmd needs a command, e.g. npm run test:slot -- --cmd npx tsc --noEmit');
    return { file: rest[0], args: rest.slice(1) };
  }
  return { file: 'npx', args: ['vitest', 'run', '--maxWorkers=2', ...args] };
}
