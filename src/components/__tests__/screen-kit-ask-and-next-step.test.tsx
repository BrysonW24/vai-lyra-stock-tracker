// @vitest-environment jsdom
/** Two kit rows from ask-next-steps-v3.html: a card's "Ask about this" row, and one row of "Next for you". */
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AskRow } from '@/components/ScreenKit';
import { NextStepRow } from '@/components/ScreenKitCards';

afterEach(cleanup);

describe('AskRow', () => {
  it('writes the question out, and hands that same question over on a tap', () => {
    const onAsk = vi.fn();
    render(<AskRow question="Why did NVDA move today?" onAsk={onAsk} />);
    const row = screen.getByRole('button', { name: /Ask about this/ });
    expect(within(row).getByText('Why did NVDA move today?')).toBeTruthy();
    fireEvent.click(row);
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(onAsk).toHaveBeenCalledWith('Why did NVDA move today?');
  });

  it('is one target: the whole row is the button, and nothing else in it can be tapped', () => {
    const { container } = render(<AskRow question="Why is NWR on this list?" onAsk={() => undefined} />);
    expect(screen.getAllByRole('button')).toHaveLength(1);
    expect(screen.queryByRole('link')).toBeNull();
    expect(container.querySelector('li > button')).toBe(screen.getByRole('button'));
  });

  it('hands over what the reader read, with stray spaces taken off', () => {
    const onAsk = vi.fn();
    render(<AskRow question="  Why am I ahead of the S&P 500?  " onAsk={onAsk} />);
    fireEvent.click(screen.getByRole('button'));
    expect(onAsk).toHaveBeenCalledWith('Why am I ahead of the S&P 500?');
  });

  it('draws nothing with no question, so no card offers to ask what it cannot name', () => {
    for (const question of ['', '   ']) {
      const { container } = render(<AskRow question={question} onAsk={() => undefined} />);
      expect(container.innerHTML).toBe('');
      cleanup();
    }
  });
});

describe('NextStepRow', () => {
  const row = (extra: Partial<Parameters<typeof NextStepRow>[0]> = {}) => (
    <ul>
      <NextStepRow fact="KSL reports in 6 days" second="Results on Wed 30 Dec · on your watchlist" action={{ label: 'Open KSL', href: '/tickers/KSL' }} onNotNow={() => undefined} {...extra} />
    </ul>
  );

  it('reads the fact, then its date, then one button and Not now, in that order', () => {
    render(row());
    const words = screen.getByRole('listitem').textContent ?? '';
    const places = ['KSL reports in 6 days', 'Results on Wed 30 Dec · on your watchlist', 'Open KSL', 'Not now'].map((part) => words.indexOf(part));
    expect(places.every((place) => place >= 0)).toBe(true);
    expect([...places].sort((a, b) => a - b)).toEqual(places);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getAllByRole('button')).toHaveLength(1);
  });

  it('opens a page as a link, or runs something as a button', () => {
    const { unmount } = render(row());
    expect(screen.getByRole('link', { name: 'Open KSL' }).getAttribute('href')).toBe('/tickers/KSL');
    unmount();
    const onClick = vi.fn();
    render(row({ action: { label: 'Load your file', onClick } }));
    fireEvent.click(screen.getByRole('button', { name: 'Load your file' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('puts the row away on Not now, and runs nothing else', () => {
    const onNotNow = vi.fn();
    const onClick = vi.fn();
    render(row({ action: { label: 'Set an alert', onClick }, onNotNow }));
    fireEvent.click(screen.getByRole('button', { name: /^Not now/ }));
    expect(onNotNow).toHaveBeenCalledTimes(1);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('says aloud which row each Not now puts away', () => {
    render(
      <ul>
        <NextStepRow fact="Telegram is not connected" second="Your evening read has nowhere to go" action={{ label: 'Connect Telegram', href: '/account/telegram' }} onNotNow={() => undefined} />
        <NextStepRow fact="No price alert on CBA.AX" second="Your largest holding has no level set" action={{ label: 'Set an alert', onClick: () => undefined }} onNotNow={() => undefined} />
      </ul>,
    );
    expect(screen.getByRole('button', { name: 'Not now: Telegram is not connected' }).textContent).toBe('Not now');
    expect(screen.getByRole('button', { name: 'Not now: No price alert on CBA.AX' }).textContent).toBe('Not now');
  });

  it('tells the kinds apart by the dot, which a screen reader is never given alone', () => {
    const dots = (['setup', 'look', 'failed'] as const).map((kind) => {
      const { container } = render(row({ kind }));
      const dot = container.querySelector(`[data-step-dot="${kind}"]`);
      expect(dot?.getAttribute('aria-hidden')).toBe('true');
      const look = dot?.getAttribute('class');
      cleanup();
      return look;
    });
    expect(new Set(dots).size).toBe(3);
  });

  it('is a fact to look at unless told otherwise', () => {
    const { container } = render(row());
    expect(container.querySelector('[data-step-dot]')?.getAttribute('data-step-dot')).toBe('look');
  });
});
