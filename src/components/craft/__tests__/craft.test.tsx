// @vitest-environment jsdom
/** The craft pieces: what plays, when, and that the reader's switches decide. */
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CraftFeedback, DoneTick, FeedbackSettings, LyraMark, SkeletonSwap } from '@/components/craft/Craft';
import { CraftShowcase } from '@/components/craft/CraftShowcase';
import { Action } from '@/components/ScreenKit';
import { resetAudioForTests, soundsOn, vibrationOn } from '@/lib/craft/feedback';

let started = 0;

function param() {
  return { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
}

class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  resume = vi.fn();
  createGain() {
    return { gain: param(), connect: vi.fn() };
  }
  createBiquadFilter() {
    return { type: '', frequency: param(), connect: vi.fn() };
  }
  createOscillator() {
    return { type: '', frequency: param(), connect: vi.fn(), start: () => { started += 1; }, stop: vi.fn() };
  }
}

const vibrate = vi.fn(() => true);

beforeEach(() => {
  started = 0;
  vibrate.mockClear();
  window.localStorage.clear();
  resetAudioForTests();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DoneTick', () => {
  it('is simply there when the thing was already done', () => {
    render(<DoneTick done />);
    expect(screen.getByRole('img', { name: 'Done' }).hasAttribute('data-fresh')).toBe(false);
  });

  it('plays once when the thing becomes done, and not again on a later render', () => {
    const { rerender } = render(<DoneTick done={false} />);
    expect(screen.getByRole('img', { name: 'Not done yet' })).toBeTruthy();
    rerender(<DoneTick done />);
    const tick = screen.getByRole('img', { name: 'Done' });
    expect(tick.hasAttribute('data-fresh')).toBe(true);
    rerender(<DoneTick done />);
    // The same element: a new one would start the drawing again.
    expect(screen.getByRole('img', { name: 'Done' })).toBe(tick);
  });
});

describe('LyraMark', () => {
  it('is still unless told, and named for a screen reader', () => {
    render(<LyraMark />);
    expect(screen.getByRole('img', { name: 'Lyra' }).getAttribute('data-state')).toBe('still');
  });

  it('plays a state once: the same state on a later render does not start it again', () => {
    const { rerender } = render(<LyraMark state="win" />);
    const mark = screen.getByRole('img', { name: 'Lyra' });
    rerender(<LyraMark state="win" />);
    expect(screen.getByRole('img', { name: 'Lyra' })).toBe(mark);
  });

  it('starts again when asked to', () => {
    const { rerender } = render(<LyraMark state="win" playKey={1} />);
    const mark = screen.getByRole('img', { name: 'Lyra' });
    rerender(<LyraMark state="win" playKey={2} />);
    expect(screen.getByRole('img', { name: 'Lyra' })).not.toBe(mark);
  });
});

describe('SkeletonSwap', () => {
  it('says it is loading, then shows the real thing', () => {
    const { rerender } = render(<SkeletonSwap ready={false} shapes={<span />}>Ready now</SkeletonSwap>);
    expect(screen.getByRole('status', { name: 'Loading' })).toBeTruthy();
    expect(screen.queryByText('Ready now')).toBeNull();
    rerender(<SkeletonSwap ready shapes={<span />}>Ready now</SkeletonSwap>);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getByText('Ready now')).toBeTruthy();
  });
});

describe('the main button', () => {
  it('buzzes lightly, and is silent until sounds are turned on', () => {
    render(<><CraftFeedback /><Action>Add a name</Action></>);
    fireEvent.click(screen.getByRole('button', { name: 'Add a name' }));
    expect(vibrate).toHaveBeenCalledWith(10);
    expect(started).toBe(0);
  });

  it('makes its sound once the reader has sounds on', () => {
    window.localStorage.setItem('lyra-sounds', 'on');
    render(<><CraftFeedback /><Action>Add a name</Action></>);
    fireEvent.click(screen.getByRole('button', { name: 'Add a name' }));
    expect(started).toBeGreaterThan(0);
  });

  it('a quiet button does neither', () => {
    window.localStorage.setItem('lyra-sounds', 'on');
    render(<><CraftFeedback /><Action quiet>Not now</Action></>);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(vibrate).not.toHaveBeenCalled();
    expect(started).toBe(0);
  });

  it('does not buzz when vibration is off', () => {
    window.localStorage.setItem('lyra-vibration', 'off');
    render(<><CraftFeedback /><Action>Add a name</Action></>);
    fireEvent.click(screen.getByRole('button', { name: 'Add a name' }));
    expect(vibrate).not.toHaveBeenCalled();
  });
});

describe('FeedbackSettings', () => {
  it('starts with sounds off and vibration on', () => {
    render(<FeedbackSettings />);
    expect(screen.getByRole('switch', { name: 'Sounds' }).getAttribute('aria-checked')).toBe('false');
    expect(screen.getByRole('switch', { name: 'Vibration' }).getAttribute('aria-checked')).toBe('true');
  });

  it('turning sounds on plays one, keeps the choice, and a second copy of the switch follows', () => {
    render(<><FeedbackSettings /><FeedbackSettings /></>);
    const [first, second] = screen.getAllByRole('switch', { name: 'Sounds' });
    fireEvent.click(first);
    expect(soundsOn()).toBe(true);
    expect(started).toBeGreaterThan(0);
    expect(second.getAttribute('aria-checked')).toBe('true');
    fireEvent.click(first);
    expect(soundsOn()).toBe(false);
    expect(second.getAttribute('aria-checked')).toBe('false');
  });

  it('turning vibration off is kept', () => {
    render(<FeedbackSettings />);
    fireEvent.click(screen.getByRole('switch', { name: 'Vibration' }));
    expect(vibrationOn()).toBe(false);
    expect(screen.getByRole('switch', { name: 'Vibration' }).getAttribute('aria-checked')).toBe('false');
  });
});

describe('the visual library section', () => {
  it('previews reduced motion on its own part of the page only', () => {
    render(<CraftShowcase />);
    const section = screen.getByRole('region', { name: 'Motion and sound' });
    expect(section.hasAttribute('data-lyra-motion')).toBe(false);
    fireEvent.click(screen.getByRole('radio', { name: 'Reduced motion' }));
    expect(section.getAttribute('data-lyra-motion')).toBe('reduce');
    expect(document.documentElement.hasAttribute('data-lyra-motion')).toBe(false);
  });

  it('plays each of the mark’s six states when asked', () => {
    render(<CraftShowcase />);
    for (const state of ['hello', 'thinking', 'nod', 'win', 'sorry', 'still']) {
      fireEvent.click(screen.getByRole('button', { name: state }));
      expect(screen.getByRole('img', { name: 'Lyra' }).getAttribute('data-state')).toBe(state);
    }
  });

  it('keeps the sound buttons off until sounds are on', () => {
    render(<CraftShowcase />);
    const win = screen.getByRole('button', { name: /setup finished/i }) as HTMLButtonElement;
    expect(win.disabled).toBe(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Sounds' }));
    expect(win.disabled).toBe(false);
  });
});
