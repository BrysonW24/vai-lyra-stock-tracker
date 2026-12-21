#!/usr/bin/env node
/**
 * npm run test:slot -- [vitest args]            vitest run, capped at 2 workers
 * npm run test:slot -- --cmd <command> [args]   any other heavy local command (tsc, pytest, a build)
 * npm run test:slot -- --max-minutes 10 --cmd <command>   end the command after 10 min (a dev server) and free the slot
 * Default caps: 5 min when the args name only test files, 15 min for a directory or the whole suite, 30 min for --cmd
 * (--max-minutes <n> overrides all, --max-minutes 0 = none). A watcher process ends
 * the command if this wrapper is SIGKILLed or crashes.
 * The default vitest path sets TZ=UTC itself. SIGINT/SIGTERM/SIGHUP end the child's whole process group too.
 *
 * Takes the machine-wide slot (one heavy local run at a time), queues if another lane has it (first come, first
 * served), and frees it on exit. The holder beats every 20 s; a dead holder, or one silent for LYRA_SLOT_STALE_MIN (default 5), never
 * blocks, while a long legitimate run keeps its slot. The lock is ~/.cache/lyra/test-slot (LYRA_SLOT_DIR overrides);
 * `cat ~/.cache/lyra/test-slot/info.json` says who holds it. LYRA_SLOT_WAIT_MIN (default 60) is how long this run will queue before giving
 * up with exit 3. CI on the pull request is still the evidence for the full suite.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCK_DIR, HEARTBEAT_MS, commandFor, dequeue, enqueue, heartbeat, recordGroup, release, takeTurn } from './lib/test-slot.mjs';

const lockDir = process.env.LYRA_SLOT_DIR || DEFAULT_LOCK_DIR;
const staleMs = Number(process.env.LYRA_SLOT_STALE_MIN || 5) * 60_000;
const waitMs = Number(process.env.LYRA_SLOT_WAIT_MIN || 60) * 60_000;
const cmd = commandFor(process.argv.slice(2));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const started = Date.now();
let lastNote = 0;
const label = [cmd.file, ...cmd.args].join(' ');
const meta = { cwd: process.cwd(), cmd: label };
// Every run stands in line before its first try, so one that has just arrived cannot pass the ones waiting.
const queued = enqueue(lockDir, meta);
for (;;) {
  const taken = takeTurn(lockDir, queued, meta, { staleMs });
  if (taken.acquired) break;
  if (Date.now() - started > waitMs) {
    dequeue(queued);
    console.error(`[test-slot] gave up after ${Math.round(waitMs / 60_000)} min queued behind ${taken.holder?.cwd ?? 'another run'}`);
    process.exit(3);
  }
  if (Date.now() - lastNote > 30_000) {
    const h = taken.holder;
    const mins = h ? Math.round((Date.now() - h.startedAt) / 60_000) : 0;
    const where = h ? `holder: ${h.cwd} (pid ${h.pid}) has held it ${mins} min, running: ${String(h.cmd ?? '').slice(0, 100)}` : 'another run is starting';
    console.error(`[test-slot] waiting: queue position ${taken.position} of ${taken.total}. ${where}`);
    lastNote = Date.now();
  }
  await sleep(3000);
}
dequeue(queued);
console.error(`[test-slot] ${cmd.maxMs ? `ends after ${cmd.maxMs / 60_000} min` : 'no time limit'}`);

const beat = setInterval(() => heartbeat(lockDir), HEARTBEAT_MS);
// detached = the child leads its own process group, so one kill reaches npm/node/vitest children too.
const child = spawn(cmd.file, cmd.args, { stdio: 'inherit', detached: true, env: { ...process.env, ...cmd.env } });
recordGroup(lockDir, child.pid);
// A separate watcher ends the command's group (and frees the slot) if this wrapper is ever SIGKILLed or crashes.
const watcher = spawn(process.execPath, [fileURLToPath(new URL('./lib/slot-watch.mjs', import.meta.url)), String(process.pid), String(child.pid), lockDir], { stdio: 'ignore', detached: true });
watcher.unref();
let ending = false;
const killGroup = (signal) => {
  try {
    process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      /* already gone */
    }
  }
};
const free = () => {
  clearInterval(beat);
  try {
    watcher.kill('SIGTERM');
  } catch {
    /* already gone */
  }
  release(lockDir);
};
/** End the child (TERM, then KILL after 5 s), free the slot, and leave. Used by signals and --max-minutes. */
const end = (code, why) => {
  if (ending) return;
  ending = true;
  if (why) console.error(`[test-slot] ${why}`);
  killGroup('SIGTERM');
  const hard = setTimeout(() => killGroup('SIGKILL'), 5000);
  child.on('exit', () => {
    clearTimeout(hard);
    free();
    process.exit(code);
  });
  setTimeout(() => {
    free();
    process.exit(code);
  }, 7000).unref();
};
for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129]]) process.on(signal, () => end(code, `${signal}: ending the run and freeing the slot`));
if (cmd.maxMs) {
  setTimeout(
    () => end(124, `ended after ${cmd.maxMs / 60_000} min: ${label.slice(0, 160)}. A hang, not slowness, is the likely cause (a run of this kind normally finishes well inside the cap). Freed the slot. If it really needs longer, rerun with --max-minutes <n>.`),
    cmd.maxMs,
  ).unref();
}
child.on('error', (error) => {
  free();
  console.error(`[test-slot] could not start ${cmd.file}: ${error.message}`);
  process.exit(127);
});
child.on('exit', (code, signal) => {
  if (ending) return;
  free();
  process.exit(code ?? (signal ? 1 : 0));
});
