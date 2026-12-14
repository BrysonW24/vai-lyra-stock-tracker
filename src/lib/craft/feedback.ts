/**
 * Sound and vibration (lyra-ux/PATTERNS.md "Craft"). Six short sounds, made in the browser from a
 * few plucked notes; there are no audio files. Sounds are OFF until the reader turns them on in
 * Account, Appearance. Vibration is on, for phones that can.
 *
 * The rule for callers: a sound or a buzz marks something the reader did, or a win. Never a loss,
 * never a falling price, never a wrong answer.
 */
export const SOUNDS_KEY = 'lyra-sounds';
export const VIBRATION_KEY = 'lyra-vibration';
/** Fired on window when either setting changes, so every switch showing it stays right. */
export const FEEDBACK_EVENT = 'lyra-feedback-change';

export const SOUND_NAMES = ['tap', 'success', 'bell', 'sent', 'error', 'win'] as const;
export type SoundName = (typeof SOUND_NAMES)[number];

/** Vibration patterns in milliseconds: a light tap, a tick, and a two-beat success. */
export const BUZZ = { light: 10, tick: 6, success: [12, 50, 18] } as const;
export type BuzzName = keyof typeof BUZZ;

function read(key: string): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, on: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // Private mode: the choice lasts for this page only, which is still a choice.
  }
  window.dispatchEvent(new Event(FEEDBACK_EVENT));
}

/** Sounds are off unless the reader chose them. */
export function soundsOn(): boolean {
  return read(SOUNDS_KEY) === 'on';
}

export function setSoundsOn(on: boolean): void {
  write(SOUNDS_KEY, on);
}

/** Vibration is on unless the reader turned it off. */
export function vibrationOn(): boolean {
  return read(VIBRATION_KEY) !== 'off';
}

export function setVibrationOn(on: boolean): void {
  write(VIBRATION_KEY, on);
}

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };
type SessionNavigator = Navigator & { audioSession?: { type: string } };

let context: AudioContext | null = null;
let output: GainNode | null = null;

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!context) {
    const Maker = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
    if (!Maker) return null;
    context = new Maker();
    output = context.createGain();
    output.gain.value = 0.5;
    output.connect(context.destination);
    try {
      // iPhone: follow the silent switch and never stop the reader's music.
      const session = (navigator as SessionNavigator).audioSession;
      if (session) session.type = 'ambient';
    } catch {
      // Not every browser has it.
    }
  }
  if (context.state === 'suspended') void context.resume();
  return context;
}

function tone(ctx: AudioContext, hz: number, at: number, length: number, volume: number, type: OscillatorType = 'triangle', slideTo?: number): void {
  const source = ctx.createOscillator();
  const gain = ctx.createGain();
  const soften = ctx.createBiquadFilter();
  source.type = type;
  source.frequency.setValueAtTime(hz, at);
  if (slideTo) source.frequency.exponentialRampToValueAtTime(slideTo, at + length * 0.85);
  soften.type = 'lowpass';
  soften.frequency.setValueAtTime(Math.min(hz * 6, 9000), at);
  soften.frequency.exponentialRampToValueAtTime(Math.max(hz * 1.4, 300), at + length);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  source.connect(soften);
  soften.connect(gain);
  if (output) gain.connect(output);
  source.start(at);
  source.stop(at + length + 0.03);
}

function pluck(ctx: AudioContext, hz: number, at: number, length: number, volume: number): void {
  tone(ctx, hz, at, length, volume, 'triangle');
  tone(ctx, hz * 2, at, length * 0.5, volume * 0.3, 'sine');
}

// One five-note scale, so any two sounds agree with each other.
const C4 = 261.63;
const E4 = 329.63;
const C5 = 523.25;
const E5 = 659.25;
const G5 = 783.99;
const A5 = 880;
const C6 = 1046.5;

const RECIPE: Record<SoundName, (ctx: AudioContext, at: number) => void> = {
  /** A primary button. */
  tap: (ctx, at) => tone(ctx, G5, at, 0.05, 0.12),
  /** Something saved, added or connected. */
  success: (ctx, at) => {
    pluck(ctx, G5, at, 0.22, 0.2);
    pluck(ctx, C6, at + 0.09, 0.34, 0.2);
  },
  /** An alert turned on. */
  bell: (ctx, at) => {
    for (const [times, volume, length] of [[1, 0.2, 0.9], [2, 0.1, 0.6], [2.76, 0.06, 0.45], [5.4, 0.03, 0.3]]) tone(ctx, A5 * times, at, length, volume, 'sine');
  },
  /** A question sent. */
  sent: (ctx, at) => tone(ctx, C5, at, 0.16, 0.14, 'sine', C6),
  /** Something of the reader's own did not go through. Never a loss. */
  error: (ctx, at) => {
    pluck(ctx, E4, at, 0.16, 0.16);
    pluck(ctx, C4, at + 0.11, 0.26, 0.16);
  },
  /** The two big finishes: setup complete, a channel connected. */
  win: (ctx, at) => {
    [C5, E5, G5, C6].forEach((hz, index) => pluck(ctx, hz, at + index * 0.07, index < 3 ? 0.2 : 0.6, 0.2));
    tone(ctx, C6 * 2, at + 0.21, 0.5, 0.04, 'sine');
  },
};

/** Plays one sound if the reader has sounds on and the page is in front. Says whether it played. */
export function playSound(name: SoundName): boolean {
  if (!soundsOn() || typeof document === 'undefined' || document.hidden) return false;
  const ctx = audio();
  if (!ctx) return false;
  RECIPE[name](ctx, ctx.currentTime + 0.02);
  return true;
}

/** Buzzes once if vibration is on and the phone can. Says whether it buzzed. */
export function buzz(name: BuzzName): boolean {
  if (!vibrationOn() || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return false;
  try {
    const pattern = BUZZ[name];
    return navigator.vibrate(typeof pattern === 'number' ? pattern : [...pattern]);
  } catch {
    return false;
  }
}

/** For tests: forget the audio graph so the next sound builds a new one. */
export function resetAudioForTests(): void {
  context = null;
  output = null;
}
