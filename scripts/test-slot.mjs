#!/usr/bin/env node
/**
 * npm run test:slot -- [vitest args]            vitest run, capped at 2 workers
 * npm run test:slot -- --cmd <command> [args]   any other heavy local command (tsc, pytest, a build)
 *
 * Takes the machine-wide slot (one heavy local run at a time), queues if another lane has it, and frees it
 * on exit. The holder beats every minute; a dead holder, or one silent for LYRA_SLOT_STALE_MIN (default 5), never
 * blocks, while a long legitimate run keeps its slot. The lock is ~/.cache/lyra/test-slot (LYRA_SLOT_DIR overrides);
 * `cat ~/.cache/lyra/test-slot/info.json` says who holds it. LYRA_SLOT_WAIT_MIN (default 60) is how long this run will queue before giving
 * up with exit 3. CI on the pull request is still the evidence for the full suite.
 */
import { spawn } from 'node:child_process';
import { DEFAULT_LOCK_DIR, HEARTBEAT_MS, commandFor, heartbeat, release, tryAcquire } from './lib/test-slot.mjs';

const lockDir = process.env.LYRA_SLOT_DIR || DEFAULT_LOCK_DIR;
const staleMs = Number(process.env.LYRA_SLOT_STALE_MIN || 5) * 60_000;
const waitMs = Number(process.env.LYRA_SLOT_WAIT_MIN || 60) * 60_000;
const cmd = commandFor(process.argv.slice(2));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const started = Date.now();
let lastNote = 0;
for (;;) {
  const taken = tryAcquire(lockDir, { cwd: process.cwd(), cmd: [cmd.file, ...cmd.args].join(' ') }, { staleMs });
  if (taken.acquired) break;
  if (Date.now() - started > waitMs) {
    console.error(`[test-slot] gave up after ${Math.round(waitMs / 60_000)} min queued behind ${taken.holder?.cwd ?? 'another run'}`);
    process.exit(3);
  }
  if (Date.now() - lastNote > 30_000) {
    const h = taken.holder;
    const mins = h ? Math.round((Date.now() - h.startedAt) / 60_000) : 0;
    console.error(`[test-slot] waiting: ${h ? `${h.cwd} (pid ${h.pid}) has run ${mins} min` : 'another run is starting'}`);
    lastNote = Date.now();
  }
  await sleep(3000);
}

const beat = setInterval(() => heartbeat(lockDir), HEARTBEAT_MS);
const child = spawn(cmd.file, cmd.args, { stdio: 'inherit' });
const free = () => {
  clearInterval(beat);
  release(lockDir);
};
const stop = (signal) => () => {
  child.kill(signal);
};
process.on('SIGINT', stop('SIGINT'));
process.on('SIGTERM', stop('SIGTERM'));
child.on('error', (error) => {
  free();
  console.error(`[test-slot] could not start ${cmd.file}: ${error.message}`);
  process.exit(127);
});
child.on('exit', (code, signal) => {
  free();
  process.exit(code ?? (signal ? 1 : 0));
});
