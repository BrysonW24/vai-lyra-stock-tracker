import { useEffect, useState } from 'react';

/** Where feedback goes on this copy of Lyra, from GET /api/feedback. Null when it could not be read. */
export type Channel = { publicRepo: string | null; privateContact: boolean } | null;

export async function readChannel(): Promise<Channel> {
  try {
    const res = await fetch('/api/feedback', { cache: 'no-store', signal: AbortSignal.timeout(5_000) });
    const data = (await res.json()) as { publicRepo?: unknown; privateContact?: unknown };
    return { publicRepo: typeof data.publicRepo === 'string' ? data.publicRepo : null, privateContact: data.privateContact === true };
  } catch {
    return null;
  }
}

/**
 * Whether feedback becomes a GitHub issue here, for a page that is built ahead and so cannot ask the
 * server as it draws (Support). False until the answer is in: nothing promises a link before it is known.
 */
export function useIssuesOn(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    let live = true;
    void readChannel().then((channel) => {
      if (live) setOn(Boolean(channel?.publicRepo));
    });
    return () => {
      live = false;
    };
  }, []);
  return on;
}
