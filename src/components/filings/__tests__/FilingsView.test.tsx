// @vitest-environment jsdom
/** Every filing and quote on this screen is an example, and the screen has to say so first. */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { FilingsView } from '@/components/filings/FilingsView';
import { listFilings } from '@/lib/filings';
import { listTranscripts } from '@/lib/transcripts';

afterEach(cleanup);

describe('FilingsView', () => {
  it('says the rows are examples before the first row', () => {
    render(<FilingsView />);
    const note = screen.getByRole('note');
    expect(note.textContent).toMatch(/not\s+live EDGAR or transcript data/);
    const firstRow = screen.getByText(listFilings()[0].whatChanged);
    expect(note.compareDocumentPosition(firstRow) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('labels every source link as a sample, so none reads as a real filing', () => {
    render(<FilingsView />);
    expect(screen.getAllByRole('link', { name: /Sample - not a real filing/ })).toHaveLength(listFilings().length);
    expect(screen.getAllByRole('link', { name: /Sample - investor relations page/ })).toHaveLength(listTranscripts().length);
    expect(screen.getAllByRole('link')).toHaveLength(listFilings().length + listTranscripts().length);
  });
});
