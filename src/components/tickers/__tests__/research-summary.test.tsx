// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ResearchSummary, readSummary } from '@/components/tickers/ResearchSummary';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('Research summary on the ticker page (row 283)', () => {
  it('reads the agent reply and drops anything that is not text', () => {
    expect(readSummary({ summary: 'Momentum is building.', keyPoints: ['a', 3, ''], citations: ['ev-1'], confidence: 'medium' })).toEqual({ summary: 'Momentum is building.', keyPoints: ['a'], citations: ['ev-1'], confidence: 'medium' });
    expect(readSummary({ summary: '  ' })).toBeNull();
    expect(readSummary(null)).toBeNull();
  });

  it('asks only when pressed, posts the agent and symbol, and shows the sources', async () => {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
    const fetchMock = vi.fn(async () => Response.json({ ok: true, result: { summary: 'MSFT momentum is building.', keyPoints: ['Volume is up'], citations: ['ev-1'], confidence: 'medium' } }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ResearchSummary symbol="MSFT" />);
    expect(fetchMock).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('Summarise the evidence'));
    await screen.findByText('MSFT momentum is building.');
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/ai/agent');
    expect(JSON.parse(String(init.body))).toMatchObject({ agent: 'research_analyst', symbol: 'MSFT' });
    expect(screen.getByText(/Sources: ev-1/)).toBeTruthy();
  });

  it('says why when there is no key or no evidence, in plain words', async () => {
    Object.defineProperty(window, 'localStorage', { configurable: true, value: { getItem: () => null, setItem: () => {}, removeItem: () => {} } });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ ok: false, reason: 'no_key' })));
    render(<ResearchSummary symbol="MSFT" />);
    fireEvent.click(screen.getByText('Summarise the evidence'));
    await screen.findByText(/needs an AI key or the free model/);
  });
});
