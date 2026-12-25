// @vitest-environment jsdom
/** The kit's controls and page furniture. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Briefcase, GraduationCap, Send, Smartphone } from 'lucide-react';
import { kitChipOnClass } from '@/components/ScreenKit';
import { ChoiceList, Chips, ConfirmSheet, LessonAnswers, OpeningRow, PageHeader, Segmented, SelectField, Sheet, StaticChips, StepHeader, SwitchRow, TextArea, TextField } from '@/components/ScreenKitForms';

afterEach(cleanup);

const sizes = [{ value: 'small', label: 'Small' }, { value: 'medium', label: 'Medium' }, { value: 'large', label: 'Large' }];

describe('PageHeader', () => {
  it('names the page as its heading and goes back where told', () => {
    render(<PageHeader title="Small caps" sub="42 names" backHref="/explore" />);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Small caps');
    expect(screen.getByRole('link', { name: 'Back' }).getAttribute('href')).toBe('/explore');
  });

  it('has no back link when there is nowhere to go back to', () => {
    render(<PageHeader title="Home" />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('SwitchRow', () => {
  it('is a switch named by its row that reports the new state', () => {
    const change = vi.fn();
    render(<ul><SwitchRow name="Evening briefing" second="8pm Sydney" checked={false} onChange={change} /></ul>);
    const control = screen.getByRole('switch', { name: 'Evening briefing' });
    expect(control.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(control);
    expect(change).toHaveBeenCalledWith(true);
  });

  it('is blue when on, never green', () => {
    render(<ul><SwitchRow name="Evening briefing" checked onChange={() => undefined} /></ul>);
    const html = screen.getByRole('switch').outerHTML;
    expect(html).toContain('bg-blue');
    expect(html).not.toContain('bg-positive');
  });

  it("starts its knob at the track's left edge, so it slides from 2px to 20px inside the 46px track, as .sw2 draws it", () => {
    const { rerender } = render(<ul><SwitchRow name="Evening briefing" checked={false} onChange={() => undefined} /></ul>);
    const knob = () => screen.getByRole('switch').querySelector<HTMLElement>('span > span');
    expect(knob()?.className).toContain('left-0');
    expect(knob()?.className).toContain('translate-x-[2px]');
    rerender(<ul><SwitchRow name="Evening briefing" checked onChange={() => undefined} /></ul>);
    expect(knob()?.className).toContain('translate-x-[20px]');
  });
});
describe('SwitchRow in the alerts sheet (K13)', () => {
  it('puts a 36px tile first and a word where the switch goes, with the name 16px medium', () => {
    const connect = vi.fn();
    const { container } = render(
      <ul>
        <SwitchRow name="This phone" icon={Smartphone} checked onChange={() => undefined} />
        <SwitchRow name="Telegram" icon={Send} action={{ label: 'Connect', onClick: connect }} />
      </ul>,
    );
    const tiles = container.querySelectorAll('span[aria-hidden].grid');
    expect(tiles).toHaveLength(2);
    expect(tiles[0].className).toContain('h-[36px]');
    expect(screen.getByRole('switch', { name: 'This phone' })).toBeTruthy();
    const word = screen.getByRole('button', { name: 'Connect' });
    expect(word.className).toContain('text-blue-info');
    expect(word.className).toContain('min-h-11');
    expect(screen.queryByRole('switch', { name: 'Telegram' })).toBeNull();
    fireEvent.click(word);
    expect(connect).toHaveBeenCalledOnce();
    expect(screen.getByText('Telegram').className).toContain('text-body font-medium');
  });
});


describe('the sign-in pieces (auth renders, 15 Dec)', () => {
  it('puts the title on its own line at 34px under the back arrow and the mark', () => {
    render(<PageHeader large title="Sign in" backHref="/" mark={<span data-testid="mark" />} />);
    const title = screen.getByRole('heading', { level: 1, name: 'Sign in' });
    expect(title.className).toContain('text-figure');
    expect(title.className).toContain('leading-[1.1]');
    expect(title.className).toContain('tracking-[-0.02em]');
    const back = screen.getByRole('link', { name: 'Back' });
    expect(back.parentElement?.contains(screen.getByTestId('mark'))).toBe(true);
    expect(back.parentElement?.contains(title)).toBe(false);
  });

  it('takes a back button for a step inside one page, which wins over a link', () => {
    const back = vi.fn();
    render(<PageHeader large title="Check your email" onBack={back} backHref="/" />);
    expect(screen.queryByRole('link', { name: 'Back' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(back).toHaveBeenCalledOnce();
  });

  it('sets the line under a large title at 14px in ink-2, as the renders draw .sub', () => {
    render(<PageHeader large title="What do you hold?" sub="Optional. News on these comes first." />);
    const sub = screen.getByText('Optional. News on these comes first.');
    expect(sub.className).toContain('text-sub');
    expect(sub.className).toContain('text-ink-2');
  });

  it('keeps the one-line header as it was when not large', () => {
    render(<PageHeader title="Small caps" backHref="/explore" />);
    const title = screen.getByRole('heading', { level: 1, name: 'Small caps' });
    expect(title.className).not.toContain('text-figure');
    expect(screen.getByRole('link', { name: 'Back' }).parentElement?.contains(title)).toBe(true);
  });

  it('draws a 48px box, blue on focus in a tint ring, red with an error, the error line still 12px', () => {
    render(<><TextField label="Email" value="" onChange={() => undefined} /><TextField label="PIN" value="12" onChange={() => undefined} error="That email and PIN do not match." /></>);
    const email = screen.getByLabelText('Email');
    expect(email.className).toContain('h-[48px]');
    expect(email.className).toContain('rounded-control');
    expect(email.className).toContain('focus:border-blue');
    expect(email.className).toContain('focus:border-[1.5px]');
    expect(email.className).toContain('focus:ring-4');
    expect(email.className).toContain('focus:ring-blue-tint');
    expect(email.className).toContain('placeholder:text-body');
    const pin = screen.getByLabelText('PIN');
    expect(pin.className).toContain('border-[1.5px]');
    expect(pin.className).toContain('border-negative');
    expect(pin.className).not.toContain('border-line-strong');
    expect(screen.getByRole('alert').className).toContain('text-xs');
  });
});

describe('the Watchlist and Portfolio pieces (K7, K8)', () => {
  it('opens a row with an icon tile and a right-pointing mark that turns down while open', () => {
    const { container } = render(<ul><OpeningRow name="Dividends" icon={Briefcase} group="discover" chevron="right">Example</OpeningRow></ul>);
    const summary = container.querySelector('summary') as HTMLElement;
    expect(summary.querySelector('[aria-hidden].bg-positive-tint')).not.toBeNull();
    expect(summary.querySelector('svg.lucide-chevron-right')?.getAttribute('class')).toContain('group-open/open:rotate-90');
    expect(summary.className).toContain('text-body');
  });

  it('turns a closed row by its own state, never by the open row around it', () => {
    const { container } = render(
      <ul>
        <OpeningRow name="Outer" open>
          <ul>
            <OpeningRow name="Inner" second="a line">x</OpeningRow>
          </ul>
        </OpeningRow>
      </ul>,
    );
    const [outer, inner] = Array.from(container.querySelectorAll('details')) as HTMLDetailsElement[];
    expect(outer!.open).toBe(true);
    expect(inner!.open).toBe(false);
    // Each row is its own named group, and its mark and second line answer to that name only.
    for (const row of [outer!, inner!]) expect(row.className).toContain('group/open');
    const mark = inner!.querySelector('summary svg')!.getAttribute('class') ?? '';
    expect(mark).toContain('group-open/open:rotate-180');
    expect(mark).not.toMatch(/(^|\s)group-open:/);
    expect(inner!.querySelector('summary span.line-clamp-2')!.className).toContain('group-open/open:hidden');
  });

  it('keeps the down mark by default', () => {
    const { container } = render(<ul><OpeningRow name="Lyra's read">Example</OpeningRow></ul>);
    expect(container.querySelector('summary svg.lucide-chevron-down')).not.toBeNull();
  });

  it('shows a value, muted at the right end, in place of the mark', () => {
    const { container } = render(<ul><OpeningRow name="Dividends" icon={Briefcase} value="$0.80 a year">Paid in March</OpeningRow></ul>);
    const summary = container.querySelector('summary') as HTMLElement;
    expect(summary.querySelector('svg[class*="lucide-chevron"]')).toBeNull();
    const value = screen.getByText('$0.80 a year');
    expect(summary.lastElementChild).toBe(value);
    expect(value.className.split(' ')).toEqual(expect.arrayContaining(['text-sub', 'font-normal', 'text-ink-3']));
    expect(container.querySelector('details')?.textContent).toContain('Paid in March');
    cleanup();
    // A holding with no figure yet keeps its mark, so the row still looks like one that opens.
    const { container: without } = render(<ul><OpeningRow name="Dividends" value={undefined}>None yet</OpeningRow></ul>);
    expect(without.querySelector('summary svg.lucide-chevron-down')).not.toBeNull();
  });

  it('draws a compact add-row box: 44px, label for screen readers only, handlers and a list under it', () => {
    const keyed = vi.fn();
    render(
      <TextField
        label="Ticker"
        hideLabel
        compact
        placeholder="Ticker"
        value="NV"
        onChange={() => undefined}
        input={{ role: 'combobox', 'aria-expanded': true, 'aria-controls': 'picks', onKeyDown: keyed }}
        below={<ul id="picks" role="listbox"><li role="option" aria-selected="false">NVDA</li></ul>}
      />,
    );
    const box = screen.getByRole('combobox', { name: 'Ticker' });
    expect(box.className).toContain('h-11');
    expect(box.className).not.toContain('h-[48px]');
    expect(box.className).toContain('font-semibold');
    expect(box.className).toContain('placeholder:font-normal');
    expect(screen.getByText('Ticker', { selector: 'label' }).className).toContain('sr-only');
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(keyed).toHaveBeenCalledOnce();
    expect(box.parentElement?.contains(screen.getByRole('listbox'))).toBe(true);
  });
});

describe('TextField and SelectField', () => {
  it('are found by their labels and report what was entered', () => {
    const typed = vi.fn();
    const picked = vi.fn();
    render(<><TextField label="Starting cash" value="" onChange={typed} hint="In your own currency" /><SelectField label="Currency" value="small" onChange={picked} options={sizes} /></>);
    const input = screen.getByLabelText('Starting cash');
    fireEvent.change(input, { target: { value: '10000' } });
    expect(typed).toHaveBeenCalledWith('10000');
    expect(document.getElementById(input.getAttribute('aria-describedby') ?? '')?.textContent).toBe('In your own currency');
    fireEvent.change(screen.getByLabelText('Currency'), { target: { value: 'large' } });
    expect(picked).toHaveBeenCalledWith('large');
  });
});

describe('Segmented and Chips', () => {
  it('Segmented is a radio group with one choice checked', () => {
    const change = vi.fn();
    render(<Segmented label="Text size" value="medium" onChange={change} options={sizes} />);
    expect(screen.getAllByRole('radio').map((radio) => radio.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false']);
    fireEvent.click(screen.getByRole('radio', { name: 'Large' }));
    expect(change).toHaveBeenCalledWith('large');
  });

  it('Segmented is drawn as the kit: control corners outside, 7px inside, 14px words', () => {
    render(<Segmented label="Text size" value="medium" onChange={vi.fn()} options={sizes} />);
    expect(screen.getByRole('radiogroup', { name: 'Text size' }).className).toContain('rounded-control');
    const on = screen.getByRole('radio', { name: 'Medium' });
    expect(on.className).toContain('rounded-[7px]');
    expect(on.className).toContain('text-sub');
  });

  it('Chips mark the chosen one as pressed', () => {
    const change = vi.fn();
    render(<Chips label="Show" value="small" onChange={change} options={sizes} />);
    expect(screen.getByRole('button', { name: 'Small' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Medium' }));
    expect(change).toHaveBeenCalledWith('medium');
  });
});

describe('OpeningRow', () => {
  it('keeps its lines inside a row that opens', () => {
    const { container } = render(<ul><OpeningRow name="Why the score fell">RSI rose out of the reset band.</OpeningRow></ul>);
    const details = container.querySelector('details');
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')?.textContent).toBe('Why the score fell');
    expect(details?.textContent).toContain('RSI rose');
  });
});

describe('Sheet', () => {
  it('draws nothing while closed', () => {
    render(<Sheet open={false} title="Filters" onClose={() => undefined}>Body</Sheet>);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is a named dialog that Escape and the close button both close', () => {
    const close = vi.fn();
    render(<Sheet open title="Filters" onClose={close}>Body</Sheet>);
    expect(screen.getByRole('dialog', { name: 'Filters' }).textContent).toContain('Body');
    fireEvent.keyDown(document, { key: 'Escape' });
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[1]);
    expect(close).toHaveBeenCalledTimes(2);
  });
});

describe('ConfirmSheet', () => {
  it('says what is lost as an alert and acts only on the named button', () => {
    const confirm = vi.fn();
    const close = vi.fn();
    render(<ConfirmSheet open title="Delete your account?" loss="Your holdings and watchlist are removed for good." confirmLabel="Delete my account" onConfirm={confirm} onClose={close} />);
    expect(screen.getByRole('alert').textContent?.replace(/\s/g, ' ')).toBe('Your holdings and watchlist are removed for good.');
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(confirm).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: 'Delete my account' }));
    expect(confirm).toHaveBeenCalledOnce();
  });

  it('keeps red off both buttons', () => {
    render(<ConfirmSheet open title="Remove NVDA?" loss="Its watch level is removed." confirmLabel="Remove NVDA" onConfirm={() => undefined} onClose={() => undefined} />);
    for (const name of ['Remove NVDA', 'Keep it']) expect(screen.getByRole('button', { name }).className).not.toMatch(/negative|red/);
  });
});

const voices = [
  { value: 'analyst', label: 'Analyst', second: 'Precise and neutral' },
  { value: 'coach', label: 'Coach', second: 'Warm and direct' },
] as const;

describe('ChoiceList, one choice from a short list', () => {
  it('tags the chosen one On, as the Voice sheet draws it, on the browser\'s own radio buttons', () => {
    const change = vi.fn();
    const { container } = render(<ChoiceList label="Voice" choices={[...voices]} value="analyst" onChange={change} />);
    expect(screen.getByRole('group', { name: 'Voice' })).toBeTruthy();
    const analyst = screen.getByRole('radio', { name: 'Analyst', description: 'Precise and neutral' }) as HTMLInputElement;
    expect(analyst.checked).toBe(true);
    expect(container.querySelectorAll('input[type="radio"]')).toHaveLength(2);
    const row = analyst.closest('label')!;
    expect(row.className).toContain('min-h-[52px] px-[16px]');
    expect(row.className).toContain('has-[:focus-visible]:outline-blue-focus');
    expect(row.textContent).toContain('On');
    expect(screen.getByRole('radio', { name: 'Coach' }).closest('label')?.textContent).not.toContain('On');
    expect(row.closest('li')?.className).toBe('border-b border-line last:border-b-0');
    fireEvent.click(screen.getByRole('radio', { name: 'Coach' }));
    expect(change).toHaveBeenCalledWith('coach');
  });

  it('draws a blue check on 44px lines with no rules between, as the radar\'s Sort by', () => {
    render(
      <ChoiceList
        mark="check"
        label="Sort by"
        choices={[{ value: 'score', label: 'Score, highest first' }, { value: 'ticker', label: 'Ticker, A to Z' }]}
        value="score"
        onChange={() => undefined}
      />,
    );
    const first = screen.getByRole('radio', { name: 'Score, highest first' }).closest('label')!;
    expect(first.className).toContain('min-h-11');
    expect(first.querySelector('svg')?.getAttribute('class')).toContain('text-blue-info');
    expect(first.closest('li')?.className ?? '').toBe('');
    expect(screen.getByText('Score, highest first').className).not.toContain('font-semibold');
    expect(screen.getByRole('radio', { name: 'Ticker, A to Z' }).closest('label')?.querySelector('svg')).toBeNull();
  });

  it('picks on a blue-tinted 56px row with a tile, round for one answer and square for several', () => {
    const many = vi.fn();
    const { rerender } = render(
      <ChoiceList mark="pick" label="How experienced are you?" choices={[{ value: 'new', label: 'New to this', icon: GraduationCap }, { value: 'some', label: 'Beginner' }]} value="new" onChange={() => undefined} />,
    );
    const chosen = screen.getByRole('radio', { name: 'New to this' }).closest('label')!;
    expect(chosen.className).toContain('min-h-[56px]');
    expect(chosen.className).toContain('bg-blue-tint');
    expect(chosen.querySelector('span[aria-hidden].grid')?.className).toContain('h-[36px]');
    expect(chosen.querySelector('.rounded-full.bg-blue')).toBeTruthy();
    rerender(
      <ChoiceList multiple mark="pick" label="What do you follow?" choices={[{ value: 'us', label: 'US' }, { value: 'au', label: 'Australia' }]} value={['us']} onChange={many} />,
    );
    const us = screen.getByRole('checkbox', { name: 'US' });
    expect(us.closest('label')?.querySelector('.rounded-\\[7px\\]')).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Australia' }));
    expect(many).toHaveBeenCalledWith(['us', 'au']);
    fireEvent.click(us);
    expect(many).toHaveBeenLastCalledWith([]);
  });
});

describe('StaticChips, settings shown as on chips', () => {
  it('draws the chosen chip look as plain text, with nothing to tap', () => {
    render(<StaticChips label="Move sizes" items={['5%', '10%', '20%']} />);
    const list = screen.getByRole('list', { name: 'Move sizes' });
    expect(list.querySelectorAll('li')).toHaveLength(3);
    // The pressed chip's own look, shared so the two cannot drift apart.
    const chip = screen.getByText('10%');
    expect(chip.className).toContain('min-h-11 items-center rounded-full px-[16px] text-sub');
    expect(chip.className).toContain(kitChipOnClass);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

const answers = [
  { value: 'pause', label: 'Step away for an hour', why: 'A pause breaks the urge.' },
  { value: 'double', label: 'Double the next trade', why: 'Bigger size, less thought.' },
] as const;

describe('LessonAnswers, a lesson question (9)', () => {
  it('shows no why and no Yes before a tap, every answer in its own box', () => {
    render(<LessonAnswers label="What helps most?" answers={[...answers]} right="pause" picked={null} onPick={() => undefined} />);
    expect(screen.getByRole('group', { name: 'What helps most?' })).toBeTruthy();
    expect(screen.queryByText('Yes')).toBeNull();
    expect(screen.queryByText('A pause breaks the urge.')).toBeNull();
    for (const { label } of answers) expect(screen.getByText(label).closest('label')?.className).toContain('min-h-[60px]');
    expect(screen.getByText('Double the next trade').closest('label')?.className).not.toContain('bg-blue-tint');
  });

  it("shows the tapped answer's why and tags the right one Yes, even after a wrong tap", () => {
    const pick = vi.fn();
    const { rerender } = render(<LessonAnswers label="What helps most?" answers={[...answers]} right="pause" picked="double" onPick={pick} />);
    const wrong = screen.getByRole('radio', { name: 'Double the next trade', description: 'Bigger size, less thought.' });
    expect((wrong as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('Bigger size, less thought.').className).toContain('text-small text-ink-2');
    expect(screen.getByText('Yes').closest('label')?.textContent).toContain('Step away for an hour');
    fireEvent.click(screen.getByRole('radio', { name: 'Step away for an hour' }));
    expect(pick).toHaveBeenCalledWith('pause');
    rerender(<LessonAnswers label="What helps most?" answers={[...answers]} right="pause" picked="pause" onPick={pick} />);
    expect(screen.getByText('Step away for an hour').closest('label')?.className).toContain('border-blue bg-blue-tint');
    expect(screen.getByText('Double the next trade').closest('label')?.className).not.toContain('bg-blue-tint');
  });
});

describe('StepHeader, setup (Lyra-walk E)', () => {
  it('draws back, a 6px bar with "1 of 8" under it, and a quiet Skip', () => {
    const back = vi.fn();
    const skip = vi.fn();
    render(<StepHeader step={1} of={8} onBack={back} onSkip={skip} />);
    const bar = screen.getByRole('progressbar', { name: 'Setup' });
    expect(bar.getAttribute('aria-valuetext')).toBe('1 of 8');
    expect(bar.className).toContain('h-[6px] overflow-hidden rounded-full bg-track');
    expect((bar.firstElementChild as HTMLElement).style.width).toBe('12.5%');
    expect(screen.getByText('1 of 8').className).toContain('mt-[4px] text-xs text-ink-3');
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    fireEvent.click(screen.getByRole('button', { name: 'Skip' }));
    expect(back).toHaveBeenCalledOnce();
    expect(skip).toHaveBeenCalledOnce();
  });

  it('says the words it is given in place of a count that would be wrong', () => {
    render(<StepHeader step={8} of={8} says="Last step" />);
    expect(screen.getByRole('progressbar', { name: 'Setup' }).getAttribute('aria-valuetext')).toBe('Last step');
    expect(screen.getByText('Last step')).toBeTruthy();
    expect(screen.queryByText('8 of 8')).toBeNull();
  });

  it('leaves out back and Skip where a step has neither', () => {
    render(<StepHeader step={8} of={8} />);
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('TextArea', () => {
  it('is named by its label, reports what is typed, and is described by its hint until something is wrong', () => {
    const change = vi.fn();
    const box = (error?: string) => <TextArea label="What should change?" value={'Two\nlines'} onChange={change} hint="Up to 4,000 characters." error={error} input={{ maxLength: 4000 }} />;
    const { rerender } = render(box());
    const area = screen.getByRole<HTMLTextAreaElement>('textbox', { name: 'What should change?' });
    expect(area.value).toBe('Two\nlines');
    expect(area.maxLength).toBe(4000);
    expect(document.getElementById(area.getAttribute('aria-describedby')!)?.textContent).toBe('Up to 4,000 characters.');
    fireEvent.change(area, { target: { value: 'Three\nnew\nlines' } });
    expect(change).toHaveBeenCalledWith('Three\nnew\nlines');

    rerender(box('Write something to post it.'));
    expect(area.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe('Write something to post it.');
    expect(area.getAttribute('aria-describedby')).toBe(screen.getByRole('alert').id);
    expect(screen.queryByText('Up to 4,000 characters.')).toBeNull();
  });
});
