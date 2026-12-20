// @vitest-environment jsdom
/** Row 546 (V5B-078): a finding card never ends in "->" text; as explore-findings.html draws it, it ends with its status. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FindingCard } from '@/components/findings/FindingCard';
import { DEMO_FINDINGS } from '@/lib/findings/demo-findings';
import { STATE_WORD } from '@/lib/findings/types';

afterEach(cleanup);

describe('finding card', () => {
  it('ends with its status, never the text arrow', () => {
    const finding = DEMO_FINDINGS[0];
    render(<FindingCard finding={finding} onOpen={() => {}} />);
    const row = screen.getByRole('button');
    expect(row.textContent).not.toContain('->');
    expect(row.lastElementChild?.textContent).toContain(STATE_WORD[finding.state]);
  });
});
