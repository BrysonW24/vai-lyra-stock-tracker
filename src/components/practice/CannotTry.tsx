import type { NotTried } from '@/lib/trading/can-try';

/** In the place of "Try it with pretend money" when the order could only be refused: why, before anything is pressed. */
export function CannotTry({ why }: { why: NotTried }) {
  return <p data-cannot-try className="text-sub text-ink-2">You can&apos;t try this one with pretend money yet, because {why.because}.</p>;
}
