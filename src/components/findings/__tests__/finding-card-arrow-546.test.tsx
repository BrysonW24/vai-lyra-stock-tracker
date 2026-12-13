// @vitest-environment jsdom
/** Row 546 (V5B-078): finding cards end with the arrow icon, not "->" text; the notice is one plain sentence. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FindingCard } from '@/components/findings/FindingCard';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';

afterEach(cleanup);

describe('finding card', () => {
  it('ends with Open finding and an icon, never the text arrow', () => {
    const finding = DEMO_FINDINGS[0];
    const { container } = render(<FindingCard finding={finding} onOpen={() => {}} />);
    expect(screen.getByText(/^Open finding/).textContent).not.toContain('->');
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
