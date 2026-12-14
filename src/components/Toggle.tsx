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
 * The track stays 28px high. The button is at least 44px high on touch screens
 * and on settings rows that request a larger target for all pointers.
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
      className={`relative inline-flex w-[46px] shrink-0 items-center transition-colors duration-200 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-focus ${largeTarget ? 'h-11' : 'h-[28px] [@media(pointer:coarse)]:h-11'}`}
    >
      <span
        aria-hidden="true"
        className={`relative h-[28px] w-full rounded-full transition-colors ${checked ? onClassName : offClassName}`}
      >
        <span className={`absolute left-0 top-[2px] h-[24px] w-[24px] rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.35)] transition-transform duration-200 ${checked ? 'translate-x-[20px]' : 'translate-x-[2px]'}`} />
      </span>
    </button>
  );
}
