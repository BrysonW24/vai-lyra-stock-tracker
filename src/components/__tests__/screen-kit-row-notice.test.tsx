// @vitest-environment jsdom
/**
 * Two kit pieces asked for on 21 Dec: opening rows that open one at a time (Lyra-marketing's /support
 * questions), and a notice that ends with one link (Lyra-ux-features' /plan: "Your money, in setup",
 * as desk-plan.html draws it).
 */
import { cleanup, render, screen } from '@testing-library/react';
import { Clock } from 'lucide-react';
import { afterEach, describe, expect, it } from 'vitest';
import { Notice } from '@/components/ScreenKit';
import { OpeningRow } from '@/components/ScreenKitForms';

afterEach(cleanup);

const classes = (el: Element) => el.className.split(/\s+/);

describe('opening rows that open one at a time', () => {
  it('gives rows the same group the same details name, so opening one closes the others', () => {
    const { container } = render(
      <ul>
        <OpeningRow name="Is Lyra free?" openGroup="support">Yes, for friends.</OpeningRow>
        <OpeningRow name="Where does the data come from?" openGroup="support">Yahoo Finance.</OpeningRow>
      </ul>,
    );
    const rows = [...container.querySelectorAll('details')];
    expect(rows.map((row) => row.getAttribute('name'))).toEqual(['support', 'support']);
  });

  it('leaves rows to open on their own when no group is given', () => {
    const { container } = render(
      <ul>
        <OpeningRow name="Why the score fell">RSI rose out of the reset band.</OpeningRow>
      </ul>,
    );
    expect(container.querySelector('details')!.hasAttribute('name')).toBe(false);
  });
});

describe('a notice with a link', () => {
  it('opens another site in a new tab with the arrow out, and a page of Lyra in this one', () => {
    render(<><Notice headline="Removed from this list." link={{ label: 'Open #12', href: 'https://example.com/12', external: true }} /><Notice headline="Add your cash." link={{ label: 'Your money', href: '/onboarding' }} /></>);
    const out = screen.getByRole('link', { name: 'Open #12' });
    expect([out.getAttribute('target'), out.getAttribute('rel')]).toEqual(['_blank', 'noopener noreferrer']);
    expect(out.querySelector('svg')).toBeTruthy();
    const inside = screen.getByRole('link', { name: 'Your money' });
    expect(inside.getAttribute('target')).toBeNull();
    expect(inside.querySelector('svg')).toBeNull();
  });

  it('ends with the link on its own 12px line, blue and underlined, 44px to tap without moving the line', () => {
    render(<Notice headline="Add your cash to size against it." lines={['Lyra is using an example $10,000.']} link={{ label: 'Your money, in setup', href: '/onboarding?resume=1' }} />);
    const notice = screen.getByRole('status');
    const link = screen.getByRole('link', { name: 'Your money, in setup' });
    expect(link.getAttribute('href')).toBe('/onboarding?resume=1');
    expect(notice.contains(link)).toBe(true);
    expect(notice.textContent?.trim().endsWith('Your money, in setup')).toBe(true);
    const line = link.parentElement!;
    expect(classes(line)).toEqual(expect.arrayContaining(['mt-1', 'block', 'text-xs']));
    expect(line.nextElementSibling).toBeNull();
    expect(classes(link)).toEqual(expect.arrayContaining(['inline-block', 'min-w-11', 'py-[calc((44px-1lh)/2)]', '-my-[calc((44px-1lh)/2)]', 'text-blue-info', 'underline']));
  });

  it('keeps the link last beside an icon, after the facts', () => {
    render(<Notice icon={Clock} headline="Research from June." facts={['Read 9:41pm, 13 Dec']} link={{ label: 'How it works', href: '/account/how-it-works' }} />);
    const link = screen.getByRole('link', { name: 'How it works' });
    const words = link.parentElement!.parentElement!;
    expect(words.lastElementChild).toBe(link.parentElement);
    expect(words.textContent).toMatch(/Read 9:41pm, 13 Dec How it works$/);
  });

  it('draws no link when none is given', () => {
    render(<Notice headline="Example: you are looking around." />);
    expect(screen.getByRole('status').querySelector('a')).toBeNull();
  });
});
