'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { SwitchRow } from '@/components/ScreenKitForms';
import { BRAND_NAME } from '@/lib/brand';
import { buzz, FEEDBACK_EVENT, playSound, setSoundsOn, setVibrationOn, SOUND_NAMES, soundsOn, vibrationOn, BUZZ, type BuzzName, type SoundName } from '@/lib/craft/feedback';

/**
 * Lyra craft (lyra-ux/PATTERNS.md "Craft"): the small shared pieces that move or sound. The
 * movement itself is CSS in src/styles/lyra-craft.css, where reduced motion is handled once.
 */

export const MARK_STATES = ['still', 'hello', 'thinking', 'nod', 'win', 'sorry'] as const;
export type MarkState = (typeof MARK_STATES)[number];

/**
 * The Lyra mark as the character: the app icon, with six ways of behaving. Still unless told.
 * hello: it arrives. thinking: Lyra is working (it rests after 8 seconds). nod: here is the answer.
 * win: something of yours worked. sorry: something of Lyra's did not. It has no face and no moods.
 * A state plays once when it is set; set it to 'still' and back, or change `playKey`, to play it again.
 */
export function LyraMark({ state = 'still', size = 32, label = BRAND_NAME, playKey }: { state?: MarkState; size?: number; label?: string; playKey?: string | number }) {
  return (
    <span key={`${state}-${playKey ?? ''}`} role="img" aria-label={label} data-state={state} className="lyra-mark" style={{ width: size, height: size }}>
      <svg aria-hidden viewBox="0 0 32 32" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path pathLength={1} d="M12 20 20 12" />
        <path pathLength={1} d="M13.5 12H20v6.5" />
      </svg>
    </span>
  );
}

/**
 * Done, as a mark and not a word. The tick draws itself only when the thing becomes done while
 * this is on screen; one that was already done is simply there.
 */
export function DoneTick({ done, size = 22, label = 'Done', notYetLabel = 'Not done yet' }: { done: boolean; size?: number; label?: string; notYetLabel?: string }) {
  const startedDone = useRef(done);
  if (!done) startedDone.current = false;
  if (!done) {
    return <span role="img" aria-label={notYetLabel} className="inline-block shrink-0 rounded-full border-[1.5px] border-dashed border-line-strong" style={{ width: size, height: size }} />;
  }
  return (
    <svg role="img" aria-label={label} viewBox="0 0 24 24" width={size} height={size} data-fresh={startedDone.current ? undefined : ''} className="lyra-tick shrink-0">
      <circle cx="12" cy="12" r="12" className="fill-positive-tint" />
      <path pathLength={1} d="M7 12.5l3.2 3.2L17 9" fill="none" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" className="stroke-positive" />
    </svg>
  );
}

/** A grey shape the size of what is coming. Give it the height and width of the real thing. */
export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return <span aria-hidden className={`lyra-skeleton block rounded-md bg-well ${className}`} />;
}

/**
 * Shapes while something loads, then the real thing fading in where they were. Nothing moves, so
 * nothing jumps under the reader's eye. The shapes are announced as loading.
 */
export function SkeletonSwap({ ready, shapes, children }: { ready: boolean; shapes: ReactNode; children: ReactNode }) {
  return ready ? (
    <div className="lyra-skeleton-swap">{children}</div>
  ) : (
    <div role="status" aria-label="Loading">
      {shapes}
    </div>
  );
}

/**
 * Mounted once at the top of the app. A tap on anything marked data-lyra-sound or data-lyra-buzz
 * gives that sound or buzz, if the reader has it on. The kit's primary button is marked; a screen
 * never wires this up itself.
 */
export function CraftFeedback() {
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const marked = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-lyra-sound],[data-lyra-buzz]') : null;
      if (!marked) return;
      const sound = marked.dataset.lyraSound;
      const pattern = marked.dataset.lyraBuzz;
      if (sound && (SOUND_NAMES as readonly string[]).includes(sound)) playSound(sound as SoundName);
      if (pattern && pattern in BUZZ) buzz(pattern as BuzzName);
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
  return null;
}

/** The reader's two choices, kept in step with every other place that shows them. */
export function useFeedbackSettings() {
  const [settings, setSettings] = useState({ sounds: false, vibration: true });
  useEffect(() => {
    const sync = () => setSettings({ sounds: soundsOn(), vibration: vibrationOn() });
    sync();
    window.addEventListener(FEEDBACK_EVENT, sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener(FEEDBACK_EVENT, sync);
      window.removeEventListener('storage', sync);
    };
  }, []);
  return settings;
}

/** The two switches for Account, Appearance. Turning sounds on plays one, so the reader hears what they chose. */
export function FeedbackSettings() {
  const { sounds, vibration } = useFeedbackSettings();
  return (
    <ul>
      <SwitchRow
        name="Sounds"
        second="Short sounds when something works"
        checked={sounds}
        onChange={(on) => {
          setSoundsOn(on);
          if (on) playSound('success');
        }}
      />
      <SwitchRow
        name="Vibration"
        second="On phones that can"
        checked={vibration}
        onChange={(on) => {
          setVibrationOn(on);
          if (on) buzz('light');
        }}
      />
    </ul>
  );
}
