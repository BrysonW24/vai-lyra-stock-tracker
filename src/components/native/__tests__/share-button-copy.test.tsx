// @vitest-environment jsdom
/**
 * More about draws Share on every screen (mockups/ticker-more.html). Where the browser has no share sheet,
 * as on most laptops, Share copies the page's link instead; elsewhere Share still shows only with a sheet.
 */
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShareButton } from '@/components/native/ShareButton';

const setNavigator = (key: 'share' | 'clipboard', value: unknown) =>
  Object.defineProperty(window.navigator, key, { value, configurable: true, writable: true });

afterEach(() => {
  cleanup();
  setNavigator('share', undefined);
  setNavigator('clipboard', undefined);
});

describe('Share without a share sheet', () => {
  it('copies the link where only the clipboard is there, and says so', async () => {
    const writeText = vi.fn(async () => {});
    setNavigator('clipboard', { writeText });
    render(<ShareButton title="AAPL on Lyra" url="/tickers/AAPL" copyWithoutSheet />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: /Share/ }));
    });
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/tickers/AAPL`);
    expect(screen.getByRole('button').textContent).toBe('Copied');
  });

  it('stays hidden without a sheet on screens that do not ask for the copy', async () => {
    setNavigator('clipboard', { writeText: vi.fn() });
    const { container } = render(<ShareButton title="Track record" url="/track-record" />);
    await act(async () => {});
    expect(container.innerHTML).toBe('');
  });

  it('says what it sends where the page names it', async () => {
    const writeText = vi.fn(async () => {});
    setNavigator('clipboard', { writeText });
    render(<ShareButton variant="wide" title="Track record" url="/track-record" label="Share the score test" copyWithoutSheet />);
    const button = await screen.findByRole('button', { name: 'Share the score test' });
    await act(async () => {
      fireEvent.click(button);
    });
    // The page alone: never a part of it that is the reader's own.
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/track-record`);
  });

  it('opens the share sheet where there is one', async () => {
    const share = vi.fn(async () => {});
    setNavigator('share', share);
    render(<ShareButton title="AAPL on Lyra" url="/tickers/AAPL" copyWithoutSheet />);
    await act(async () => {
      fireEvent.click(await screen.findByRole('button', { name: /Share/ }));
    });
    expect(share).toHaveBeenCalledWith({ title: 'AAPL on Lyra', text: undefined, url: `${window.location.origin}/tickers/AAPL` });
  });
});
