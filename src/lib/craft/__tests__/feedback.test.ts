// @vitest-environment jsdom
/** Sounds are off until chosen, the choice is kept, and off means silent. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buzz, playSound, resetAudioForTests, setSoundsOn, setVibrationOn, SOUND_NAMES, soundsOn, vibrationOn } from '@/lib/craft/feedback';

let started = 0;
let contexts = 0;

function param() {
  return { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() };
}

class FakeAudioContext {
  state = 'running';
  currentTime = 0;
  destination = {};
  constructor() {
    contexts += 1;
  }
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
  contexts = 0;
  vibrate.mockClear();
  window.localStorage.clear();
  resetAudioForTests();
  vi.stubGlobal('AudioContext', FakeAudioContext);
  Object.defineProperty(navigator, 'vibrate', { value: vibrate, configurable: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sounds', () => {
  it('are off until the reader turns them on, and make no audio at all while off', () => {
    expect(soundsOn()).toBe(false);
    for (const name of SOUND_NAMES) expect(playSound(name)).toBe(false);
    expect(contexts).toBe(0);
    expect(started).toBe(0);
  });

  it('play every one of the six once turned on', () => {
    setSoundsOn(true);
    for (const name of SOUND_NAMES) {
      const before = started;
      expect(playSound(name)).toBe(true);
      expect(started).toBeGreaterThan(before);
    }
    expect(contexts).toBe(1);
  });

  it('keep the choice, and go silent again when turned off', () => {
    setSoundsOn(true);
    expect(soundsOn()).toBe(true);
    expect(playSound('success')).toBe(true);
    setSoundsOn(false);
    const before = started;
    expect(soundsOn()).toBe(false);
    expect(playSound('success')).toBe(false);
    expect(started).toBe(before);
  });

  it('stay quiet while the page is not in front', () => {
    setSoundsOn(true);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    expect(playSound('tap')).toBe(false);
    expect(started).toBe(0);
    hidden.mockRestore();
  });

  it('do nothing on a browser with no audio', () => {
    vi.stubGlobal('AudioContext', undefined);
    setSoundsOn(true);
    expect(playSound('tap')).toBe(false);
  });
});

describe('vibration', () => {
  it('is on until turned off, and the choice is kept', () => {
    expect(vibrationOn()).toBe(true);
    expect(buzz('light')).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith(10);
    expect(buzz('success')).toBe(true);
    expect(vibrate).toHaveBeenLastCalledWith([12, 50, 18]);
    setVibrationOn(false);
    vibrate.mockClear();
    expect(vibrationOn()).toBe(false);
    expect(buzz('light')).toBe(false);
    expect(vibrate).not.toHaveBeenCalled();
  });

  it('does nothing on a phone that cannot', () => {
    Object.defineProperty(navigator, 'vibrate', { value: undefined, configurable: true });
    expect(buzz('tick')).toBe(false);
  });
});
