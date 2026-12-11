'use client';

import { useDirectCalls } from '@/components/DirectCalls';
import { stateLabel } from '@/lib/portfolio-actions';
import type { ActionState } from '@/types/scanner';

/**
 * The engine's state on a name, as a chip. It reads the reader's mode itself, so a page that renders
 * on the server still shows "buy review", "do not add" or "hold" only where a direct call is allowed
 * (row 609, V9-S039; check 8) and a measured reading everywhere else.
 */
interface Props {
  actionState: ActionState;
  className?: string;
}

export function ActionStateChip(props: Props) {
  const direct = useDirectCalls();
  return <span className={props.className}>{stateLabel(props.actionState, direct)}</span>;
}
