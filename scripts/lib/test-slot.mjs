/**
 * One machine-wide slot for local test runs. Many lanes share one Mac; several full suites at once
 * (each using every core) pushed the load to 40 and made tests time out. A run takes the slot, others
 * queue behind it. The slot is a directory created atomically (mkdir fails if it exists) holding info.json
 * (owner) and beat (a heartbeat the owner refreshes every minute). A dead owner, or one whose heartbeat has
 * stopped, never blocks anyone; a legitimately long run keeps its slot because it keeps beating.
 *
 * The path is fixed under the user's home, NOT os.tmpdir(): a sandboxed lane has its own TMPDIR and would get
 * its own private lock, defeating the point. Override with LYRA_SLOT_DIR (tests do).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const DEFAULT_LOCK_DIR = path.join(os.homedir(), '.cache', 'lyra', 'test-slot');
/** A holder whose heartbeat is older than this is treated as dead (it beats every HEARTBEAT_MS). */
export const DEFAULT_STALE_MS = 5 * 60 * 1000;
export const HEARTBEAT_MS = 60 * 1000;

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM'; // exists, just not ours
  }
}

/** busy | dead-owner | stale, from the lock's info and last heartbeat time (null info = unreadable). */
export function judge(info, beatAt, now, alive = pidAlive, staleMs = DEFAULT_STALE_MS) {
  if (!info || typeof info.pid !== 'number' || typeof info.startedAt !== 'number') return 'dead-owner';
  if (!alive(info.pid)) return 'dead-owner';
  if (now - (beatAt ?? info.startedAt) > staleMs) return 'stale';
  return 'busy';
}

function readInfo(lockDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(lockDir, 'info.json'), 'utf8'));
  } catch {
    return null;
  }
}
function readBeat(lockDir) {
  try {
    return fs.statSync(path.join(lockDir, 'beat')).mtimeMs;
  } catch {
    return null;
  }
}

/** Refresh the heartbeat (the owner calls this every HEARTBEAT_MS). */
export function heartbeat(lockDir = DEFAULT_LOCK_DIR) {
  try {
    fs.writeFileSync(path.join(lockDir, 'beat'), String(Date.now()));
  } catch {
    /* the slot was cleared under us: nothing to beat */
  }
}

function take(lockDir, meta, now) {
  fs.mkdirSync(lockDir, { recursive: false });
  fs.writeFileSync(path.join(lockDir, 'info.json'), JSON.stringify({ pid: process.pid, startedAt: now, ...meta }));
  heartbeat(lockDir);
}

/**
 * Remove a dead or stale holder, but only if it is STILL the holder we judged. Several waiters can see the same
 * dead holder at once; if each simply deleted the directory, a slow one would delete the fresh lock a faster one
 * had just taken, and two suites would run. A second directory, created atomically, lets one waiter at a time
 * re-check and clear; the holder is moved aside (rename) rather than deleted in place.
 */
function clearIfStill(lockDir, judged, opts) {
  const gate = `${lockDir}.takeover`;
  try {
    fs.mkdirSync(gate);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    try {
      if (opts.now - fs.statSync(gate).mtimeMs > 30_000) fs.rmSync(gate, { recursive: true, force: true }); // a crashed clearer
    } catch {
      /* gone already */
    }
    return false;
  }
  try {
    const nowHolder = readInfo(lockDir);
    const same = nowHolder && judged && nowHolder.pid === judged.pid && nowHolder.startedAt === judged.startedAt;
    const unreadable = nowHolder === null && judged === null;
    if (!same && !unreadable) return false; // someone else already took it: it is theirs now
    const aside = `${lockDir}.dead.${process.pid}`;
    try {
      fs.renameSync(lockDir, aside);
    } catch (error) {
      if (error.code === 'ENOENT') return true; // already gone
      throw error;
    }
    fs.rmSync(aside, { recursive: true, force: true });
    return true;
  } finally {
    fs.rmSync(gate, { recursive: true, force: true });
  }
}

/**
 * Try once to take the slot. Returns { acquired: true } or { acquired: false, holder, reason }.
 * opts.beforeClear is a test hook that runs after a dead holder is judged and before it is cleared.
 */
export function tryAcquire(lockDir = DEFAULT_LOCK_DIR, meta = {}, opts = {}) {
  const now = opts.now ?? Date.now();
  const alive = opts.alive ?? pidAlive;
  const staleMs = opts.staleMs ?? DEFAULT_STALE_MS;
  fs.mkdirSync(path.dirname(lockDir), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      take(lockDir, meta, now);
      return { acquired: true };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const holder = readInfo(lockDir);
    const verdict = judge(holder, readBeat(lockDir), now, alive, staleMs);
    if (verdict === 'busy') return { acquired: false, holder, reason: 'busy' };
    // A holder that has only just created the directory has not written info.json yet: give it a beat.
    if (holder === null) {
      let age = Infinity;
      try {
        age = now - fs.statSync(lockDir).mtimeMs;
      } catch {
        /* vanished: retry the mkdir */
      }
      if (age >= 0 && age < 2000) return { acquired: false, holder: null, reason: 'busy' };
    }
    opts.beforeClear?.();
    if (!clearIfStill(lockDir, holder, { now })) {
      const again = readInfo(lockDir);
      if (again && judge(again, readBeat(lockDir), now, alive, staleMs) === 'busy') return { acquired: false, holder: again, reason: 'busy' };
    }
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
