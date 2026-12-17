// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, waitFor } from '@testing-library/react';
import { TradingViewChart } from '@/components/TradingViewChart';

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('data-theme');
});

const sent = (el: HTMLElement) => JSON.parse(el.querySelector('script')?.textContent ?? '{}').theme;

describe('price chart theme', () => {
  it('follows the page theme, including a switch while it is open', async () => {
    document.documentElement.setAttribute('data-theme', 'light');
    const { container } = render(<TradingViewChart symbol="NVDA" exchange="NASDAQ" />);
    await waitFor(() => expect(sent(container)).toBe('light'));
    document.documentElement.removeAttribute('data-theme');
    await waitFor(() => expect(sent(container)).toBe('dark'));
  });
});
