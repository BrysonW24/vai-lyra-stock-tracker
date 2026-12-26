// @vitest-environment jsdom
/** The price row of an answer about one name: the move's day is short, so the ticker beside it has room at 320. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { IdeaEvidence } from '@/components/chat/IdeaEvidence';

afterEach(cleanup);

describe('the move beside a name', () => {
  it.each([
    ['+0.7% on Wednesday', '+0.7% Wed'],
    ['-12.4% on Thursday', '-12.4% Thu'],
    ['+0.7% on Fri 11 Dec', '+0.7% Fri 11 Dec'],
    ['+0.7% today', '+0.7% today'],
    ['Day not known', 'Day not known'],
  ])('draws %s as %s', (text, drawn) => {
    render(<ul><IdeaEvidence idea={{ symbol: 'EXMP', company: 'Example Works', price: 'US$182.40', move: { text, tone: 'up' }, groups: [], note: [] }} /></ul>);
    expect(screen.getByText(drawn)).toBeTruthy();
    expect(screen.getByText('EXMP')).toBeTruthy();
  });
});
