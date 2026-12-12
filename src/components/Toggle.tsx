'use client';

interface ToggleProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** Accessible label for the switch. */
  label?: string;
  disabled?: boolean;
}

/**
 * iOS-style on/off switch - the control everyone already understands. Green when
 * on, knob slides. Use anywhere a boolean preference is toggled.
 *
 * Touch floor: the switch DRAWS at 28x46 (28px is the phone control floor) but its tap target is
 * expanded to >=44px in both axes via an invisible ::after overlay, so a thumb on mobile
 * hits it reliably without inflating the visual. Same pattern as the 44px-floor repair.
 */
export function Toggle({ checked, onChange, label, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-[28px] w-[46px] shrink-0 items-center rounded-full transition-colors duration-200 disabled:opacity-50 after:absolute after:-inset-x-[2px] after:-inset-y-[8px] after:content-[''] ${
        checked ? 'bg-positive' : 'bg-[var(--lyra-switch-off)]'
      }`}
    >
      <span
        className={`inline-block h-[24px] w-[24px] transform rounded-full bg-white shadow-[0_2px_4px_rgba(0,0,0,0.35)] transition-transform duration-200 ${
          checked ? 'translate-x-[20px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  );
}
