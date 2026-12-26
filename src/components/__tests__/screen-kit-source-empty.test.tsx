// @vitest-environment jsdom
/**
 * Two kit pieces asked for on 20 Dec (Lyra-marketing, /ai-ops): a source line whose link names the
 * screen's own explainer (K7: "AI system card" to /transparency, as the renders also draw "How alerts
 * work" and "How the score works"), and the empty state with an icon at the renders' sizes (K8: a 36px
 * tile, a 16px line and a 12px line under it, as system-states.html and account-usage.html draw it).
 */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Briefcase } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Action, EmptyState, SourceLine } from '@/components/ScreenKit';

afterEach(cleanup);

const classes = (el: Element) => el.className.split(/\s+/);

describe('a source line with its own link (K7)', () => {
  it('names and aims the link as the screen asks, the disclaimer unchanged', () => {
    const { container } = render(<SourceLine source="Model: Claude, read 4:00pm" linkLabel="AI system card" href="/transparency" />);
    const link = screen.getByRole('link', { name: 'AI system card' });
    expect(link.getAttribute('href')).toBe('/transparency');
    expect(container.textContent?.replace(/\s/g, ' ')).toBe('Model: Claude, read 4:00pm · Research, not advice · AI system card');
    expect(classes(link)).toEqual(expect.arrayContaining(['text-blue-info', 'underline']));
  });

  it('ends the screen\'s own words with it too', () => {
    const { container } = render(<SourceLine words="Alerts reach you on Telegram." linkLabel="How alerts work" href="/account/notifications" />);
    expect(container.textContent).toBe('Alerts reach you on Telegram. How alerts work');
  });

  it('stays How it works without it', () => {
    render(<SourceLine source="Prices: Yahoo Finance" />);
    expect(screen.getByRole('link', { name: 'How it works' }).getAttribute('href')).toBe('/account/how-it-works');
  });

  it('is a button that opens the screen\'s own sheet when asked to be', () => {
    const open = vi.fn();
    render(<><SourceLine source="Prices: Yahoo Finance" /><SourceLine source="Prices: Yahoo Finance" linkLabel="How it is counted" onOpen={open} /></>);
    const button = screen.getByRole('button', { name: 'How it is counted' });
    expect([button.getAttribute('type'), button.getAttribute('aria-haspopup')]).toEqual(['button', 'dialog']);
    // The link and the button look the same.
    expect(button.className).toBe(screen.getByRole('link', { name: 'How it works' }).className);
    fireEvent.click(button);
    expect(open).toHaveBeenCalledOnce();
  });
});

describe('the empty state with an icon (K8)', () => {
  it('draws a 36px tile, a 16px line and a 12px line under it, then the action and the link', () => {
    const { container } = render(
      <EmptyState
        icon={Briefcase}
        line="That page does not exist"
        second="The link may be old."
        action={<Action>Back to Home</Action>}
        link={{ label: 'Open the scan', href: '/radar' }}
      />,
    );
    const box = container.firstElementChild!;
    expect(classes(box)).toEqual(expect.arrayContaining(['gap-[12px]', 'px-[16px]', 'py-[32px]']));
    const [tile, line, second, action, link] = [...box.children];
    expect(classes(tile)).toEqual(expect.arrayContaining(['h-[36px]', 'w-[36px]']));
    expect(line.textContent).toBe('That page does not exist');
    expect(classes(line)).toEqual(expect.arrayContaining(['text-body', 'font-semibold', 'text-ink']));
    expect(second.textContent).toBe('The link may be old.');
    // At most 26 characters wide, as system-states.html draws it (.empty .src).
    expect(classes(second)).toEqual(expect.arrayContaining(['max-w-[26ch]', 'text-xs', 'text-ink-3']));
    expect(action.textContent).toBe('Back to Home');
    expect(link.getAttribute('href')).toBe('/radar');
    expect(classes(link)).toContain('min-h-11');
  });

  it('leaves out the second line and the link when not given', () => {
    const { container } = render(<EmptyState icon={Briefcase} line="No activity yet" action={<Action>Go to Home</Action>} />);
    expect(container.firstElementChild!.children).toHaveLength(3);
  });
});
