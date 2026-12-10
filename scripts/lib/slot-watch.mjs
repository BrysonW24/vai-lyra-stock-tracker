#!/usr/bin/env node
/**
 * Orphan guard for test-slot. The wrapper runs its command in a process group of its own, so a SIGKILLed or crashed
 * wrapper (which cannot clean up) would leave the command running outside the slot. This small separate process
 * watches the wrapper: if the wrapper disappears it ends the command's group (TERM, then KILL) and frees the slot if
 * the wrapper still owned it. It exits by itself once the command's group is gone.
 *
 * node scripts/lib/slot-watch.mjs <wrapperPid> <groupPid> <lockDir>
 */
import fs from 'node:fs';
import path from 'node:path';

const [wrapperArg, groupArg, lockDir] = process.argv.slice(2);
const wrapper = Number(wrapperArg);
const group = Number(groupArg);
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};
const groupAlive = () => {
  try {
    process.kill(-group, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
};

if (!(wrapper > 0 && group > 1 && lockDir)) process.exit(2);

const timer = setInterval(() => {
  if (!groupAlive()) process.exit(0); // the command ended normally
  if (alive(wrapper)) return;
  try {
    process.kill(-group, 'SIGTERM');
  } catch {
    /* gone */
  }
  setTimeout(() => {
    try {
      process.kill(-group, 'SIGKILL');
    } catch {
      /* gone */
    }
    try {
      const info = JSON.parse(fs.readFileSync(path.join(lockDir, 'info.json'), 'utf8'));
      if (info.pid === wrapper) fs.rmSync(lockDir, { recursive: true, force: true });
    } catch {
      /* not ours to free */
    }
    process.exit(0);
  }, 5000);
  clearInterval(timer);
}, 2000);
