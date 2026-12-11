#!/usr/bin/env node
/**
 * Orphan guard for test-slot. The wrapper runs its command in a process group of its own, so a SIGKILLed or crashed
 * wrapper (which cannot clean up) would leave the command running outside the slot. This small separate process
 * watches the wrapper: if the wrapper disappears it ends the command's group (TERM, then KILL) and frees the slot if
 * the wrapper still owned it. It exits by itself once the command's group is gone.
 *
 * node scripts/lib/slot-watch.mjs <wrapperPid> <groupPid> <lockDir>
 */
import { groupAlive, pidAlive, releaseOrphan } from './test-slot.mjs';

const [wrapperArg, groupArg, lockDir] = process.argv.slice(2);
const wrapper = Number(wrapperArg);
const group = Number(groupArg);

if (!(wrapper > 0 && group > 1 && lockDir)) process.exit(2);

function signalGroup(signal) {
  try {
    process.kill(-group, signal);
  } catch {
    /* already gone */
  }
}

let terminateAt = null;
let killed = false;
const timer = setInterval(() => {
  if (!groupAlive(group)) {
    releaseOrphan(lockDir, wrapper, group);
    clearInterval(timer);
    return;
  }
  if (pidAlive(wrapper)) return;
  if (terminateAt === null) {
    terminateAt = Date.now();
    signalGroup('SIGTERM');
  } else if (!killed && Date.now() - terminateAt >= 5000) {
    killed = true;
    signalGroup('SIGKILL');
  }
}, 250);
