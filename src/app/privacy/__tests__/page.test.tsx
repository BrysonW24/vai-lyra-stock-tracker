// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import PrivacyPage from '../page';

afterEach(cleanup);

describe('the privacy page', () => {
  it('lists the notes a person can write about holdings and trades', () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/your plan for a holding \(reason, price level, review date\) and your reason for a trade/)).toBeTruthy();
  });
});
