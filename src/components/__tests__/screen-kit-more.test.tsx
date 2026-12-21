// @vitest-environment jsdom
/**
 * Three kit pieces asked for on 20 Dec: the renders' tall plain row with no tile, 52px with a 16px name
 * (K3, for /trading, /transparency and More about); a quiet Action that stays pressed, for "Save for
 * research" (K4); and chips that are links, for More about's "Names Lyra scores now" (K5). The pressed
 * toggle and the link chip take the existing chip's two looks, so a chip, a link chip and a pressed
 * toggle cannot drift apart; the muted tag stays a small status that offers no tap.
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Action, ListCard, PlainRow, Tag, kitChipClass, kitChipOnClass } from '@/components/ScreenKit';
import { Chips, LinkChips } from '@/components/ScreenKitForms';

vi.mock('next/navigation', () => ({ useRouter: () => ({ back: () => {}, push: () => {} }) }));

afterEach(cleanup);

const classes = (el: Element) => el.className.split(/\s+/);

describe('the tall plain row (K3)', () => {
  it('is 52px with a 16px name and no tile', () => {
    render(
      <ListCard label="Rows">
        <PlainRow tall name="Daily loss limit" second="Stops at the limit" />
      </ListCard>,
    );
    const name = screen.getByText('Daily loss limit');
    expect(classes(name)).toContain('text-[16px]');
    const row = name.closest('li')!.firstElementChild!;
    expect(classes(row)).toContain('min-h-[52px]');
    expect(row.querySelector('svg')).toBeNull();
    expect(classes(screen.getByText('Stops at the limit'))).toContain('text-xs');
  });

  it('ends in a tag at the centre line, as /trading draws "Not met"', () => {
    render(
      <ListCard label="Rows">
        <PlainRow tall name="Paper trades" second="20 needed" tag={{ label: 'Not met', kind: 'muted' }} />
      </ListCard>,
    );
    const row = screen.getByText('Paper trades').closest('li')!.firstElementChild!;
    expect(classes(row)).toEqual(expect.arrayContaining(['min-h-[52px]', 'items-center']));
    expect(classes(screen.getByText('Not met'))).toEqual(expect.arrayContaining(['bg-well', 'text-ink-2']));
  });

  it('leaves a row without it as the dense 44px row', () => {
    render(
      <ListCard label="Rows">
        <PlainRow name="Dense" />
      </ListCard>,
    );
    const name = screen.getByText('Dense');
    expect(classes(name)).toContain('text-sm');
    expect(classes(name.closest('li')!.firstElementChild!)).toContain('min-h-11');
  });
});

describe('the pressed quiet Action (K4)', () => {
  it('says whether it is on, and takes the pressed chip look when it is', () => {
    const { rerender } = render(<Action quiet pressed={false} onClick={() => {}}>Save for research</Action>);
    const off = screen.getByRole('button', { name: 'Save for research' });
    expect(off.getAttribute('aria-pressed')).toBe('false');
    expect(classes(off)).toEqual(expect.arrayContaining(['border-line-strong', 'bg-panel', 'text-ink']));

    rerender(<Action quiet pressed onClick={() => {}}>Saved for research</Action>);
    const on = screen.getByRole('button', { name: 'Saved for research' });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(classes(on)).toEqual(expect.arrayContaining(kitChipOnClass.split(' ')));
    expect(on.className).not.toContain('brand-gradient');
  });

  it('is never a gradient, even without quiet: the screen keeps one primary', () => {
    render(<Action pressed={false} onClick={() => {}}>Keep</Action>);
    expect(screen.getByRole('button', { name: 'Keep' }).className).not.toContain('brand-gradient');
  });

  it('turns over on a tap and keeps its size', () => {
    function Toggle() {
      const [on, setOn] = useState(false);
      return <Action quiet pressed={on} onClick={() => setOn(!on)}>{on ? 'Saved' : 'Save'}</Action>;
    }
    render(<Toggle />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    const on = screen.getByRole('button', { name: 'Saved' });
    expect(on.getAttribute('aria-pressed')).toBe('true');
    expect(classes(on)).toEqual(expect.arrayContaining(['min-h-11', 'border', 'border-transparent']));
  });

  it('leaves a plain button without aria-pressed', () => {
    render(<Action quiet onClick={() => {}}>Share</Action>);
    expect(screen.getByRole('button', { name: 'Share' }).hasAttribute('aria-pressed')).toBe(false);
  });
});

describe('link chips (K5)', () => {
  it('draws each name as a link in the unpressed chip look, none pressed', () => {
    render(<LinkChips label="Names Lyra scores now" items={[{ label: 'AMD', href: '/tickers/AMD' }, { label: 'CRM', href: '/tickers/CRM' }]} />);
    const list = screen.getByRole('list', { name: 'Names Lyra scores now' });
    const links = [...list.querySelectorAll('a')];
    expect(links.map((a) => [a.textContent, a.getAttribute('href')])).toEqual([
      ['AMD', '/tickers/AMD'],
      ['CRM', '/tickers/CRM'],
    ]);
    for (const a of links) {
      expect(classes(a)).toEqual(expect.arrayContaining(['min-h-11', 'rounded-full', 'px-[16px]', 'text-sub', ...kitChipClass.split(' ')]));
      expect(a.hasAttribute('aria-pressed')).toBe(false);
    }
  });

  it('shares its look with the filter chips, and their pressed look with the pressed toggle', () => {
    render(<Chips label="Show" value="a" onChange={() => {}} options={[{ value: 'a', label: 'All' }, { value: 'b', label: 'Held' }]} />);
    expect(classes(screen.getByRole('button', { name: 'All' }))).toEqual(expect.arrayContaining(kitChipOnClass.split(' ')));
    expect(classes(screen.getByRole('button', { name: 'Held' }))).toEqual(expect.arrayContaining(kitChipClass.split(' ')));
  });

  it('keeps the muted tag a small status, not a chip', () => {
    render(<Tag kind="muted">Inactive</Tag>);
    const tag = screen.getByText('Inactive');
    expect(classes(tag)).not.toContain('min-h-11');
    expect(classes(tag)).not.toContain('border-line-strong');
  });
});
