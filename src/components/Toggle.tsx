'use client';

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible label for the switch. */
  label?: string;
  disabled?: boolean;
  /** Keep the 28px visual track inside a 44px button on dense settings pages. */
  largeTarget?: boolean;
  /** Track fill when on and off. The screen kit's switch row passes blue and the border grey. */
  onClassName?: string;
  offClassName?: string;
}

/**
 * iOS-style on/off switch - the control everyone already understands. Green when
 * on, knob slides. Use anywhere a boolean preference is toggled.
 *
 * Touch floor: the switch DRAWS at 28x46 (28px is the phone control floor) but its tap target is
 * expanded to >=44px in both axes via an invisible ::after overlay, so a thumb on mobile
 * hits it reliably without inflating the visual. `largeTarget` uses an actual 44px
 * button with the same 28px track for settings pages measured by element bounds.
 */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
  largeTarget = false,
  onClassName = 'bg-positive',
  offClassName = 'bg-[var(--lyra-switch-off)]',
}: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex w-[46px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus ${largeTarget ? 'h-11' : 'h-[28px] after:absolute after:-inset-x-[2px] after:-inset-y-[8px] after:content-[\'\']'} ${
        largeTarget ? '' : checked ? onClassName : offClassName
      }`}
    >
      {largeTarget ? (
        <span className={`relative h-[28px] w-[46px] rounded-full ${checked ? onClassName : offClassName}`}>
          {/* left-0: with no left, the knob took the button's centred text position (23px in) and slid past the track's end. */}
          <span className={`absolute left-0 top-[2px] h-[24px] w-[24px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.35)] transition-transform duration-200 ${checked ? 'translate-x-[20px]' : 'translate-x-[2px]'}`} />
        </span>
      ) : (
        <span className={`inline-block h-[24px] w-[24px] transform rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.35)] transition-transform duration-200 ${checked ? 'translate-x-[20px]' : 'translate-x-[2px]'}`} />
      )}
    </button>
  );
}
