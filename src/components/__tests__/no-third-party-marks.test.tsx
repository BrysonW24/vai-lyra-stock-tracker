// @vitest-environment jsdom
/** No reader's browser asks a third party for an image: channel, exchange and source marks are drawn locally. */
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: () => undefined, refresh: () => undefined }), usePathname: () => '/' }));

import { ExchangeStrip } from '@/components/ExchangeStrip';
import { LetterMark } from '@/components/LetterMark';
import { SourceFavicon } from '@/components/SourceFavicon';

afterEach(cleanup);

describe('marks never call a third party', () => {
  it('draws the exchange strip as letters, with no img element', () => {
    const { container } = render(<ExchangeStrip />);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.querySelectorAll('[data-letter-mark]')).toHaveLength(3);
  });

  it('draws a source as a letter badge, not a favicon request', () => {
    const { container } = render(<SourceFavicon domain="reuters.com" sourceName="Reuters" />);
    expect(container.querySelectorAll('img')).toHaveLength(0);
    expect(container.textContent).toBe('R');
  });

  it('draws a channel mark with its name for assistive tech', () => {
    const { getByLabelText } = render(<LetterMark name="Telegram" />);
    expect(getByLabelText('Telegram').textContent).toBe('T');
  });
});
