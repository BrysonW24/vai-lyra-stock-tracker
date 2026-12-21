/**
 * One machine-wide slot for local test runs. Many lanes share one Mac; several full suites at once
 * (each using every core) pushed the load to 40 and made tests time out. A run takes the slot, others
 * queue behind it and are served in the order they came. The slot is a directory created atomically (mkdir
 * fails if it exists) holding info.json (owner) and beat (a heartbeat the owner refreshes every minute). A dead owner, or one whose heartbeat has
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
/** The holder beats this often; on a wake from sleep the timer fires at once, so the beat is fresh within seconds. */
export const HEARTBEAT_MS = 20 * 1000;

export function pidAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM'; // exists, just not ours
  }
}

export function groupAlive(groupPid) {
  if (!Number.isInteger(groupPid) || groupPid <= 1) return false;
  try {
    process.kill(-groupPid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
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

/** Publish the group ID before a contender can recover an orphaned slot. */
export function recordGroup(lockDir, groupPid) {
  const owner = readInfo(lockDir);
  if (!groupPid || owner?.pid !== process.pid) return;
  const pending = path.join(lockDir, `info.${process.pid}.tmp`);
  fs.writeFileSync(pending, JSON.stringify({ ...owner, groupPid }));
  fs.renameSync(pending, path.join(lockDir, 'info.json'));
}

/** Refresh the heartbeat (the owner calls this every HEARTBEAT_MS). */
export function heartbeat(lockDir = DEFAULT_LOCK_DIR) {
  try {
    fs.writeFileSync(path.join(lockDir, 'beat'), String(Date.now()));
  } catch {
    /* the slot was cleared under us: nothing to beat */
  }
}

/** Take the slot, then check the directory is really ours: back off if info.json is not our own. */
function take(lockDir, meta, now) {
  fs.mkdirSync(lockDir, { recursive: false });
  fs.writeFileSync(path.join(lockDir, 'info.json'), JSON.stringify({ pid: process.pid, startedAt: now, ...meta }));
  heartbeat(lockDir);
  const info = readInfo(lockDir);
  if (!info || info.pid !== process.pid || info.startedAt !== now) {
    const error = new Error('slot taken by another run while being written');
    error.code = 'EEXIST';
    throw error;
  }
}

let moves = 0;
/**
 * Move a directory aside under a unique name (only one rename of a given path can win), then check that what was
 * moved is what the caller judged. If it is not (the path was replaced after the caller looked), put it back.
 * Returns true when the judged directory was removed.
 */
function removeIfStill(dir, matches) {
  const aside = `${dir}.dead.${process.pid}.${(moves += 1)}.${Date.now()}`;
  try {
    fs.renameSync(dir, aside);
  } catch (error) {
    if (error.code === 'ENOENT') return false; // someone else cleared it first
    throw error;
  }
  if (matches(aside)) {
    fs.rmSync(aside, { recursive: true, force: true });
    return true;
  }
  try {
    fs.renameSync(aside, dir); // we moved a live one: put it back (fails harmlessly if the path was retaken, the copy is then removed)
  } catch {
    /* a newer one owns the path now; the copy was not the judged one, drop it only if it is dead-looking */
  }
  return false;
}

const sameInfo = (judged) => (dir) => {
  const now = readInfo(dir);
  return judged === null ? now === null : now != null && now.pid === judged.pid && now.startedAt === judged.startedAt;
};

/**
 * Clear a dead or stale holder, but only if it is STILL the holder we judged. Several waiters can see the same
 * dead holder at once; a second atomic directory (the gate) lets one waiter at a time re-check and clear. The
 * gate holds an owner file so it is never empty; a crashed gate (owner dead, or silent 30 s) is removed with the
 * same move-aside-and-verify step, so a waiter that judged an old gate cannot remove a newer one.
 */
function clearIfStill(lockDir, judged, opts) {
  const gate = `${lockDir}.takeover`;
  const ownerFile = path.join(gate, 'owner');
  const mine = JSON.stringify({ pid: process.pid, at: opts.now, n: (moves += 1) });
  try {
    fs.mkdirSync(gate);
    fs.writeFileSync(ownerFile, mine);
  } catch (error) {
    if (error.code !== 'EEXIST' && error.code !== 'ENOENT') throw error;
    let seen = null;
    let age = 0;
    try {
      seen = fs.readFileSync(ownerFile, 'utf8');
      age = opts.now - fs.statSync(ownerFile).mtimeMs;
    } catch {
      return false;
    }
    let ownerPid = -1;
    try {
      ownerPid = JSON.parse(seen).pid;
    } catch {
      /* unreadable owner */
    }
    if (age > 30_000 || !opts.alive(ownerPid)) removeIfStill(gate, (dir) => {
      try {
        return fs.readFileSync(path.join(dir, 'owner'), 'utf8') === seen;
      } catch {
        return false;
      }
    });
    return false;
  }
  try {
    if (fs.readFileSync(ownerFile, 'utf8') !== mine) return false; // our gate was swapped under us: back off
    const matches = sameInfo(judged);
    return matches(lockDir) && removeIfStill(lockDir, matches);
  } finally {
    try {
      if (fs.readFileSync(ownerFile, 'utf8') === mine) fs.rmSync(gate, { recursive: true, force: true });
    } catch {
      /* not ours any more */
    }
  }
}

/** The watcher and contenders use the same takeover gate to clear an orphan. */
export function releaseOrphan(lockDir, wrapper, group) {
  const holder = readInfo(lockDir);
  if (holder?.pid !== wrapper || holder.groupPid !== group || pidAlive(wrapper) || groupAlive(group)) return false;
  return clearIfStill(lockDir, holder, { now: Date.now(), alive: pidAlive });
}

/** First sight of a silent (not dead) holder only notes it; it is cleared on a second look a few seconds later. */
const staleSeen = new Map();
export const CONFIRM_MIN_MS = 5000;
/** A gap this long between two looks means this process slept (a closed lid): the first look no longer counts. */
export const CONFIRM_MAX_MS = 60_000;

function confirmed(lockDir, holder, beatAt, now, seen) {
  const key = `${lockDir}|${holder?.pid}|${holder?.startedAt}|${beatAt}`;
  const first = seen.get(lockDir);
  if (!first || first.key !== key || now - first.at > CONFIRM_MAX_MS) {
    seen.set(lockDir, { key, at: now });
    return false;
  }
  // A look sooner than CONFIRM_MIN_MS keeps the first look's time: a waiting run looks every 3 s, so starting the
  // count again at each look would mean a silent holder is never cleared.
  if (now - first.at < CONFIRM_MIN_MS) return false;
  seen.delete(lockDir);
  return true;
}

/**
 * Try once to take the slot, whoever is waiting: a run that queues calls takeTurn, which keeps the order.
 * Returns { acquired: true } or { acquired: false, holder, reason }.
 * opts.beforeClear is a test hook that runs after a dead holder is judged and before it is cleared.
 * A holder whose process is gone is cleared at once; one that is alive but silent only after two looks.
 */
export function tryAcquire(lockDir = DEFAULT_LOCK_DIR, meta = {}, opts = {}) {
  const now = opts.now ?? Date.now();
  const alive = opts.alive ?? pidAlive;
  const staleMs = opts.staleMs ?? DEFAULT_STALE_MS;
  const seen = opts.seen ?? staleSeen;
  fs.mkdirSync(path.dirname(lockDir), { recursive: true });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      take(lockDir, meta, now);
      return { acquired: true };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
    const holder = readInfo(lockDir);
    const beatAt = readBeat(lockDir);
    const verdict = judge(holder, beatAt, now, alive, staleMs);
    if (verdict === 'busy' || (verdict === 'dead-owner' && (opts.groupAlive ?? groupAlive)(holder?.groupPid))) {
      seen.delete(lockDir);
      return { acquired: false, holder, reason: 'busy' };
    }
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
    if (verdict === 'stale' && !confirmed(lockDir, holder, beatAt, now, seen)) return { acquired: false, holder, reason: 'busy' };
    opts.beforeClear?.();
    if (!clearIfStill(lockDir, holder, { now, alive })) {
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

/**
 * What a slot run executes. Flags before --cmd belong to the slot (--max-minutes <n>); after --cmd everything is
 * the command's own. The default path is vitest capped at 2 workers with TZ=UTC set here, so a lane cannot forget
 * it (the suite's timezone tests expect the CI runner's UTC). --cmd runs its command as typed.
 * Returns { file, args, env, maxMs } (maxMs null = no limit, only by typing --max-minutes 0; defaults: 5 min
 * when the arguments name only test files, 15 min for a directory or the whole suite, 30 min for --cmd; a typed --max-minutes overrides all).
 */
/**
 * Default caps. A hung vitest keeps the heartbeat alive, so the cap is the only thing that ends it. Tests of named
 * files take seconds; a directory or the whole suite takes minutes; --cmd (tsc, pytest, build) gets the ceiling.
 */
export const FILE_CAP_MS = 5 * 60_000;
export const SUITE_CAP_MS = 15 * 60_000;
export const CMD_CAP_MS = 30 * 60_000;

/** vitest flags that take a value, so the value is not mistaken for a file or directory. */
const VALUE_FLAGS = new Set(['-t', '--testNamePattern', '-c', '--config', '--reporter', '--project', '--root', '-r', '--shard', '--outputFile', '--environment']);
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;

/** True when every positional argument names one test file (so the run is short); none or any directory/filter = false. */
export function namesOnlyTestFiles(args) {
  const positional = [];
  for (let i = 0; i < args.length; i += 1) {
    if (args[i].startsWith('-')) {
      if (VALUE_FLAGS.has(args[i])) i += 1;
      continue;
    }
    positional.push(args[i]);
  }
  return positional.length > 0 && positional.every((arg) => TEST_FILE.test(arg));
}

export function commandFor(args) {
  const at = args.indexOf('--cmd');
  const own = at >= 0 ? args.slice(0, at) : args;
  let maxMs = null;
  let typed = false;
  const rest = [];
  for (let i = 0; i < own.length; i += 1) {
    if (own[i] === '--max-minutes') {
      const minutes = Number(own[i + 1]);
      if (!(minutes >= 0) || own[i + 1] === undefined) throw new Error('--max-minutes needs a number of minutes, e.g. --max-minutes 10 (0 = no limit)');
      typed = true;
      maxMs = minutes > 0 ? minutes * 60_000 : null;
      i += 1;
    } else {
      rest.push(own[i]);
    }
  }
  if (at >= 0) {
    const command = args.slice(at + 1);
    if (command.length === 0) throw new Error('--cmd needs a command, e.g. npm run test:slot -- --cmd npx tsc --noEmit');
    return { file: command[0], args: command.slice(1), env: {}, maxMs: typed ? maxMs : CMD_CAP_MS };
  }
  // The default suite run is capped (a hung or orphaned run must not hold the CPU for ever); --max-minutes 0 lifts it.
  return { file: 'npx', args: ['vitest', 'run', '--maxWorkers=2', ...rest], env: { TZ: 'UTC' }, maxMs: typed ? maxMs : namesOnlyTestFiles(rest) ? FILE_CAP_MS : SUITE_CAP_MS };
}

/**
 * Waiters stand in line: each keeps a small file in a queue folder beside the lock, named by when it arrived, and
 * only the first live one may take a free slot (takeTurn). A waiter touches its file on every look (3 s). One whose
 * process is gone is removed. One that has not touched its file for QUEUE_STALE_MS is passed over even if its
 * process number is alive: the number may belong to another program by now, and a stopped run would hold up the rest.
 */
export const QUEUE_STALE_MS = 60_000;

export function enqueue(lockDir, meta = {}) {
  const dir = `${lockDir}.queue`;
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${String(Date.now()).padStart(15, '0')}-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify({ pid: process.pid, ...meta }));
  return file;
}
export function dequeue(file) {
  try {
    fs.rmSync(file, { force: true });
  } catch {
    /* gone */
  }
}
/** Say this waiter is still here. A file that was removed is written again under its own name, so it keeps its place. */
function stayInLine(file, meta, now) {
  try {
    fs.utimesSync(file, new Date(now), new Date(now));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ pid: process.pid, ...meta }));
  }
}
/** { position, total } of this waiter among live waiters (1 = next). */
export function queuePosition(file, alive = pidAlive, now = Date.now()) {
  const dir = path.dirname(file);
  let names = [];
  try {
    names = fs.readdirSync(dir).sort();
  } catch {
    return { position: 1, total: 1 };
  }
  const live = [];
  for (const name of names) {
    const waiter = path.join(dir, name);
    const pid = Number(name.split('-')[1]?.replace('.json', ''));
    if (!alive(pid)) {
      fs.rmSync(waiter, { force: true });
      continue;
    }
    try {
      if (now - fs.statSync(waiter).mtimeMs <= QUEUE_STALE_MS) live.push(name);
    } catch {
      /* it left the line while we looked */
    }
  }
  const at = live.indexOf(path.basename(file));
  return { position: at < 0 ? live.length + 1 : at + 1, total: Math.max(live.length, 1) };
}
/**
 * One look by a waiter in line (`file`, from enqueue): it tries for the slot only when nobody live is ahead of it.
 * Returns what tryAcquire returns, with { position, total }. opts are tryAcquire's.
 */
export function takeTurn(lockDir, file, meta = {}, opts = {}) {
  const now = opts.now ?? Date.now();
  stayInLine(file, meta, now);
  const place = queuePosition(file, opts.alive ?? pidAlive, now);
  if (place.position > 1) return { acquired: false, holder: readInfo(lockDir), reason: 'queued', ...place };
  return { ...tryAcquire(lockDir, meta, opts), ...place };
}
