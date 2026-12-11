// @vitest-environment jsdom
/**
 * Rows 614 and 582: the controls still under 44px on a touch screen after #593 and #603, from the
 * dark walk with touch on (V9-D020 to D028) and the /subscribe recheck. Each is a link inside a
 * paragraph, list item or table cell, where the global coarse-pointer hit area does not reach, or a
 * subscribe button whose box came to 41-43px.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SubscribeForm } from '@/components/subscribe/SubscribeForm';

afterEach(cleanup);

const src = join(__dirname, '../..');

/** The opening tag of the element that holds `marker`: from the last `<` before it to its `>`. */
function tagAround(file: string, marker: string): string {
  const text = readFileSync(join(src, file), 'utf8');
  const at = text.indexOf(marker);
  expect(at, `${marker} in ${file}`).toBeGreaterThan(-1);
  const open = text.lastIndexOf('<', at);
  return text.slice(open, at);
}

const coarse44 = /\$\{TAP(?:_INLINE)?\}|\[@media\(pointer:coarse\)\]:min-h-11/;

describe('links that the global hit area skips get their own (row 614)', () => {
  const cases: [string, string, string][] = [
    ['briefing and updates source links', 'components/briefing/BriefingView.tsx', '{source.label}'],
    ['briefing "Updates" link', 'components/briefing/BriefingView.tsx', 'Updates\n'],
    ['NVDA "Open the calendar"', 'components/tickers/TickerInsightsPanel.tsx', 'Open the calendar'],
    ['"How past signals turned out" at tablet width', 'components/track-record/TrackRecordLink.tsx', 'How past signals turned out'],
    ['/auth/login "Create an account"', 'components/auth/AuthForm.tsx', 'Create an account</Link>'],
    ['/auth/signup "Sign in"', 'components/auth/AuthForm.tsx', 'Sign in</Link></>'],
    ['Today "Portfolio" action link', 'components/NextBestActions.tsx', '{a.cta.label} <ArrowUpRight'],
    ['"Sign in to save" link', 'components/NextBestActions.tsx', 'Sign in</Link> to save'],
  ];
  for (const [name, file, marker] of cases) {
    it(name, () => {
      expect(tagAround(file, marker)).toMatch(coarse44);
    });
  }

  it('every inline link on /support and /terms', () => {
    for (const file of ['app/support/page.tsx', 'app/terms/page.tsx']) {
      const text = readFileSync(join(src, file), 'utf8');
      const links = text.match(/<(?:a|Link) [^>]*className=[^>]*text-blue-info underline[^>]*>/g) ?? [];
      expect(links.length).toBeGreaterThan(0);
      for (const tag of links) expect(tag).toMatch(coarse44);
    }
  });
});

describe('the subscribe form choices and button are 44px boxes (row 582)', () => {
  it('Telegram, Email and the submit button carry min-h-11', () => {
    render(<SubscribeForm telegram email />);
    for (const name of [/telegram/i, /email/i]) {
      expect(screen.getByRole('radio', { name }).className.split(/\s+/)).toContain('min-h-11');
    }
    expect(screen.getByRole('button', { name: /continue to telegram|send me the briefing/i }).className.split(/\s+/)).toContain('min-h-11');
  });
});
