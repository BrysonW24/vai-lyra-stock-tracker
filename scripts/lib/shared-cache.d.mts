type Health = { cache?: string } | null;

export function cacheWarning(health: Health): string | null;
export function checkSharedCache(
  health: Health,
  askAgain: () => Promise<Health>,
  options?: { waitMs?: number; sleep?: (ms: number) => Promise<void> },
): Promise<string | null>;
