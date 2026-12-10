// @vitest-environment jsdom
/** Row 428 (V4-038): the import says which currency and which columns it reads, before the upload. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
import { ImportHoldings } from '@/components/portfolio/ImportHoldings';

afterEach(cleanup);

describe('row 428', () => {
  it('states currency and required columns up front', () => {
    const { container } = render(<ImportHoldings heldSymbols={[]} />);
    const text = container.textContent ?? '';
    expect(text).toContain("own currency");
    expect(text).toContain('ticker, a quantity and an average price');
  });
});
