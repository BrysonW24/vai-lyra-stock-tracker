// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ResearchSummary } from '@/components/tickers/ResearchSummary';

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
});

describe('a written research summary is kept for the visit', () => {
  it('shows it again when the row is shut and opened, with no button to ask again', async () => {
    window.sessionStorage.setItem(
      'lyra.researchSummary.v1.NVDA',
      JSON.stringify({ summary: 'Demand held up.', keyPoints: ['Data centre sales rose'], citations: ['EDGAR 10-Q'], confidence: 'medium' }),
    );
    render(<ResearchSummary symbol="NVDA" />);
    expect(await screen.findByText('Demand held up.')).toBeTruthy();
    expect(screen.queryByText('Summarise the evidence')).toBeNull();
  });

  it('keeps one name apart from another', async () => {
    window.sessionStorage.setItem('lyra.researchSummary.v1.NVDA', JSON.stringify({ summary: 'Demand held up.', keyPoints: [], citations: [], confidence: '' }));
    render(<ResearchSummary symbol="AMD" />);
    expect(screen.getByText('Summarise the evidence')).toBeTruthy();
    expect(screen.queryByText('Demand held up.')).toBeNull();
  });
});
