// @vitest-environment jsdom
/** Row 491: "Look around first" only exists where its cookie is honoured. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const configured = vi.hoisted(() => ({ value: false }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ isSupabaseConfigured: () => configured.value }));

import { ExploreFirstLink } from '@/components/simple/ExploreFirstLink';

afterEach(cleanup);

describe('Look around first', () => {
  it('is drawn on Solo and demo, where the explore cookie lets the visitor in', () => {
    configured.value = false;
    const { container } = render(<ExploreFirstLink />);
    expect(container.textContent).toContain('Look around first');
  });

  it('is not drawn on a configured site, where it would bounce the visitor back to /welcome', () => {
    configured.value = true;
    const { container } = render(<ExploreFirstLink />);
    expect(container.textContent).toBe('');
  });
});
